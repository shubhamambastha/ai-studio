-- What the worker needs the API to store (part 2, step 8; contract in docs/build/04-langgraph-worker.md).

-- A step's name is its pipeline node, for example idea_researcher. Gates and other non-agent steps have no agent.
alter table steps add column name text;

-- Structured artifacts keep their content here. Media artifacts keep a uri instead, so uri is optional
-- and one of the two must be set. `approved` is what `persistFinal` marks; memory is written only from approved artifacts.
alter table artifacts
  add column workspace_id uuid references workspaces(id) on delete cascade,
  add column content      jsonb,
  add column approved     boolean not null default false,
  add column approved_at  timestamptz;
alter table artifacts alter column uri drop not null;
alter table artifacts add constraint artifacts_body_check check (uri is not null or content is not null);
create index artifacts_workspace_idx on artifacts (workspace_id, kind);

-- The worker opens a gate with a key, so opening it again after a restart returns the same approval.
alter table approvals add column key text unique;

-- Agent settings as they were when the run started. Edits apply to new runs only (AG-03).
alter table runs add column agent_snapshot jsonb;
