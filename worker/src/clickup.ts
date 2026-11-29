import { ticket_batch, user_stories } from './schemas.js';
import { FatalError } from './types.js';

/** What the API's ClickUp action takes (api/src/n8n/n8n.service.ts, `ClickUpTask`). Epics come first, so their children can name them. */
export interface ClickUpTask {
  ref: string;
  name: string;
  description?: string;
  parentRef?: string;
  points?: number | null;
  tags?: string[];
}

export interface TaskResult { ref: string; ok: boolean; id?: string; url?: string; error?: string }

/** The answer of POST /internal/clickup/tasks. `needs_approval` means nothing was sent and no approval has been given yet. */
export type ClickUpOutcome =
  | { status: 'needs_approval' }
  | { status: 'done' | 'partial'; listId: string; results: TaskResult[]; error?: string };

/**
 * The approved ticket plan as ClickUp tasks: each epic that has tickets becomes a parent task, and each ticket a child of its
 * epic. ClickUp dependencies are not set (the n8n workflow doesn't), so the description says what a ticket depends on.
 */
export function ticketsToTasks(batchRaw: unknown, storiesRaw: unknown): ClickUpTask[] {
  const batch = ticket_batch.safeParse(batchRaw);
  const stories = user_stories.safeParse(storiesRaw);
  if (!batch.success) throw new FatalError(`The ticket plan is not valid: ${batch.error.message}`);
  if (!stories.success) throw new FatalError(`The user stories are not valid: ${stories.error.message}`);

  const epics = new Map(stories.data.epics.map((e) => [e.id, e]));
  const unknown = batch.data.tickets.find((t) => !epics.has(t.epicId));
  if (unknown) throw new FatalError(`Ticket ${unknown.id} names epic ${unknown.epicId}, which is not in the user stories`);

  const used = [...new Set(batch.data.tickets.map((t) => t.epicId))];
  const parents: ClickUpTask[] = used.map((id) => ({ ref: id, name: `${id} ${epics.get(id)!.title}`, description: epics.get(id)!.goal, tags: ['epic'] }));
  const children: ClickUpTask[] = batch.data.tickets.map((t) => ({
    ref: t.id,
    name: `${t.id} ${t.title}`,
    description: [t.description, '', '---', `Stories: ${t.storyIds.join(', ') || 'none'}`, `Depends on: ${t.dependsOn.join(', ') || 'nothing'}`].join('\n'),
    parentRef: t.epicId,
    points: t.estimatePoints,
    tags: [...new Set([...(t.type === 'task' ? [] : [t.type]), ...(t.labels ?? [])])],
  }));
  return [...parents, ...children];
}
