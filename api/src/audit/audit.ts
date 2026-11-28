// One row in audit_events. The application role can add rows but never change or delete them.
// `db` is the pool, or a client inside a transaction, so the event commits with the change it records.
export interface AuditEvent {
  actor: string;
  action: string;
  target?: string;
  outcome: string;
  /** Facts about the event. Never put secrets or the text of something the owner can delete here. */
  detail?: Record<string, unknown>;
}

export function writeAudit(db: { query: (sql: string, values: unknown[]) => Promise<unknown> }, e: AuditEvent) {
  return db.query('insert into audit_events (actor, action, target, outcome, detail) values ($1, $2, $3, $4, $5::jsonb)', [
    e.actor, e.action, e.target ?? null, e.outcome, e.detail ? JSON.stringify(e.detail) : null,
  ]);
}
