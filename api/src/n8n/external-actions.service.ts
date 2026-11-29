import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Pool } from 'pg';
import { writeAudit } from '../audit/audit.js';
import { InjectPool } from '../db/db.module.js';

export interface ActionRef {
  key: string; // idempotency key: the same key never produces the effect twice
  provider: string;
  actionType: string; // matches approval_policies.action_type
  workspaceId?: string;
  runId?: string;
  stepId?: string;
  /** An approval the owner already gave for this action. Needed when the policy asks for approval. */
  approvalId?: string;
}

export interface SendOutcome {
  response: unknown;
  complete: boolean; // false: some of it failed, a later call with the same key retries the rest
  error?: string;
}

// The record behind every call to the outside world (table external_actions, part 6 step 7).
// One row per idempotency key. A row that has succeeded is never sent again.
@Injectable()
export class ExternalActionsService {
  constructor(@InjectPool() private readonly pool: Pool) {}

  // An action type with no policy row needs approval. The safe default.
  async requiresApproval(actionType: string, workspaceId?: string): Promise<boolean> {
    const { rows } = await this.pool.query(
      `select requires_approval from approval_policies
       where action_type = $1 and (workspace_id = $2::uuid or workspace_id is null)
       order by workspace_id nulls last limit 1`,
      [actionType, workspaceId ?? null],
    );
    return rows[0]?.requires_approval ?? true;
  }

  async workspaceOf(runId: string): Promise<string> {
    const { rows } = await this.pool.query('select workspace_id from runs where id = $1', [runId]);
    if (!rows[0]) throw new NotFoundException('Run not found');
    return rows[0].workspace_id;
  }

  // True while a call with this key still needs an approval: the policy asks for one, and the key has no row that got past it.
  async needsApproval(actionType: string, key: string, workspaceId?: string): Promise<boolean> {
    if (!(await this.requiresApproval(actionType, workspaceId))) return false;
    const { rows } = await this.pool.query('select status from external_actions where idempotency_key = $1', [key]);
    return !(rows[0] && ['approved', 'running', 'succeeded', 'failed'].includes(rows[0].status));
  }

  // ponytail: an approval is tied to the run and the action type, and the key ties the send to the batch. That is enough while the batch
  // is fixed before the approval opens. If a batch can change after approval, store the batch hash on the approval and compare it here.
  private async assertApproved(a: ActionRef) {
    const { rows } = await this.pool.query(
      `select 1 from approvals where id = $1 and run_id = $2 and requested_action = $3 and decision = 'approved'`,
      [a.approvalId, a.runId ?? null, a.actionType],
    );
    if (!rows[0]) throw new ForbiddenException(`approval ${a.approvalId} does not approve ${a.actionType} for this run`);
  }

  // Runs `send` unless the key already succeeded, in which case it returns the stored response.
  // `send` receives the response stored by an earlier, partly failed attempt.
  // ponytail: a crash between "running" and the outcome leaves the row running, and it is refused
  // from then on, because the call may have gone through. Clear it by hand after checking the target.
  async run(a: ActionRef, request: object, send: (previous: unknown) => Promise<SendOutcome>) {
    const needs = await this.requiresApproval(a.actionType, a.workspaceId);
    if (needs && a.approvalId) await this.assertApproved(a);
    const approved = needs && !!a.approvalId;
    const status = approved ? 'approved' : needs ? 'awaiting_approval' : 'pending';
    const json = JSON.stringify(request);
    await this.pool.query(
      `insert into external_actions (idempotency_key, workspace_id, run_id, step_id, provider, action_type, status, request, approval_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       on conflict (idempotency_key) do nothing`,
      [a.key, a.workspaceId ?? null, a.runId ?? null, a.stepId ?? null, a.provider, a.actionType, status, json, approved ? a.approvalId : null],
    );
    // A row made earlier without an approval (waiting) moves on once the owner has approved.
    if (approved) {
      await this.pool.query(
        `update external_actions set status = 'approved', approval_id = $2, updated_at = now() where idempotency_key = $1 and status = 'awaiting_approval'`,
        [a.key, a.approvalId],
      );
    }
    const { rows: [row] } = await this.pool.query(
      'select id, status, response, request = $2::jsonb as same from external_actions where idempotency_key = $1',
      [a.key, json],
    );
    // A reused key with different content would report success for work that was never done.
    if (!row.same) throw new ConflictException(`idempotency key ${a.key} was already used for a different request`);
    if (row.status === 'succeeded') return { response: row.response, complete: true };

    const { rows: [claimed] } = await this.pool.query(
      `update external_actions set status = 'running', attempts = attempts + 1, updated_at = now()
       where id = $1 and status in ('pending', 'approved', 'failed') returning response`,
      [row.id],
    );
    if (!claimed) throw new ConflictException(`external action ${a.key} is ${row.status}`);

    let out: SendOutcome;
    try {
      out = await send(claimed.response);
      await this.pool.query(
        `update external_actions set status = $2, response = $3, last_error = $4, updated_at = now() where id = $1`,
        [row.id, out.complete ? 'succeeded' : 'failed', JSON.stringify(out.response), out.error ?? null],
      );
    } catch (err) {
      await this.pool.query(
        `update external_actions set status = 'failed', last_error = $2, updated_at = now() where id = $1`,
        [row.id, String((err as Error).message).slice(0, 500)],
      );
      await this.audit(row.id, a, 'failed');
      throw err;
    }
    await this.audit(row.id, a, out.complete ? 'succeeded' : 'failed');
    return out;
  }

  // Every attempt that reached the outside world is in the audit log (docs/security.md). The event holds what
  // and where, never the request or the error text. A failed audit write is logged: it must not turn a call
  // that went through into an error, or hide the real error of one that did not.
  private async audit(id: string, a: ActionRef, outcome: string) {
    try {
      await writeAudit(this.pool, {
        actor: 'system', action: 'external_action.sent', target: id, outcome,
        detail: { provider: a.provider, actionType: a.actionType, key: a.key, workspaceId: a.workspaceId ?? null, runId: a.runId ?? null },
      });
    } catch (err) {
      new Logger('Audit').error(`external_action ${id} (${outcome}): ${(err as Error).message}`);
    }
  }
}
