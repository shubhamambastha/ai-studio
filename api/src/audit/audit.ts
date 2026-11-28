// One row in audit_events. The application role can add rows but never change or delete them.
// `db` is the pool, or a client inside a transaction, so the event commits with the change it records.
export interface AuditEvent {
  actor: string;
  action: string;
  target?: string;
  outcome: string;
}

export function writeAudit(db: { query: (sql: string, values: unknown[]) => Promise<unknown> }, e: AuditEvent) {
  return db.query('insert into audit_events (actor, action, target, outcome) values ($1, $2, $3, $4)', [e.actor, e.action, e.target ?? null, e.outcome]);
}
