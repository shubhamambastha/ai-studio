-- AI Studio initial schema (MVP). Single owner for now; no users table yet.


-- One row per dashboard: YouTube, Instagram, Products.
create table workspaces (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('youtube', 'instagram', 'product')),
  title       text not null,
  settings    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

-- Agent = saved config. Tool permissions are server-side policy, not prompt text.
create table agents (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  name            text not null,
  purpose         text not null,
  system_prompt   text not null,
  provider        text not null,
  model           text not null,
  allowed_tools   text[] not null default '{}',
  memory_scope    text not null default 'workspace',
  enabled         boolean not null default true,
  created_at      timestamptz not null default now()
);

-- Pipeline = ordered list of agent steps, stored as versioned JSON.
create table pipelines (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  name          text not null,
  version       integer not null default 1,
  definition    jsonb not null,
  created_at    timestamptz not null default now()
);

create table runs (
  id           uuid primary key default gen_random_uuid(),
  pipeline_id  uuid not null references pipelines(id),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  status       text not null default 'queued'
               check (status in ('queued', 'running', 'waiting_approval', 'done', 'failed', 'cancelled')),
  input        jsonb not null default '{}'::jsonb,
  thread_id    text,
  error        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index runs_status_idx on runs (status);

create table steps (
  id          uuid primary key default gen_random_uuid(),
  run_id      uuid not null references runs(id) on delete cascade,
  position    integer not null,
  agent_id    uuid references agents(id),
  status      text not null default 'queued'
              check (status in ('queued', 'running', 'waiting_approval', 'done', 'failed', 'skipped')),
  input       jsonb not null default '{}'::jsonb,
  output      jsonb,
  attempts    integer not null default 0,
  started_at  timestamptz,
  finished_at timestamptz,
  unique (run_id, position)
);

-- Approval gate: the run waits on a row, not on a held process.
create table approvals (
  id               uuid primary key default gen_random_uuid(),
  run_id           uuid not null references runs(id) on delete cascade,
  step_id          uuid references steps(id) on delete cascade,
  requested_action text not null,
  preview          jsonb not null default '{}'::jsonb,
  decision         text not null default 'pending'
                   check (decision in ('pending', 'approved', 'rejected')),
  decided_by       text,
  decided_at       timestamptz,
  created_at       timestamptz not null default now()
);
create index approvals_pending_idx on approvals (decision) where decision = 'pending';

create table artifacts (
  id           uuid primary key default gen_random_uuid(),
  run_id       uuid references runs(id) on delete set null,
  step_id      uuid references steps(id) on delete set null,
  kind         text not null,
  uri          text not null,
  checksum     text,
  metadata     jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);

-- Memory: brand profile, feedback, decisions. Scoped to one workspace.
-- Add an embedding column (pgvector) when retrieval needs it.
create table memories (
  id                  uuid primary key default gen_random_uuid(),
  workspace_id        uuid not null references workspaces(id) on delete cascade,
  kind                text not null check (kind in ('brand', 'feedback', 'decision', 'fact')),
  content             text not null,
  source_artifact_id  uuid references artifacts(id) on delete set null,
  confidence          real not null default 1.0,
  created_at          timestamptz not null default now(),
  expires_at          timestamptz
);

-- Third-party credentials are referenced here, never stored as raw tokens.
create table integrations (
  id             uuid primary key default gen_random_uuid(),
  provider       text not null,
  credential_ref text not null,
  scopes         text[] not null default '{}',
  health         text not null default 'unknown',
  created_at     timestamptz not null default now()
);

create table audit_events (
  id              bigserial primary key,
  actor           text not null,
  action          text not null,
  target          text,
  outcome         text not null,
  correlation_id  uuid,
  created_at      timestamptz not null default now()
);
