-- External side effects: idempotency, approval tracking, and configurable approval (part 6, step 7).
create table external_actions (
  id              uuid primary key default gen_random_uuid(),
  idempotency_key text not null unique,
  workspace_id    uuid references workspaces(id) on delete cascade,
  run_id          uuid references runs(id) on delete set null,
  step_id         uuid references steps(id) on delete set null,
  provider        text not null,
  action_type     text not null,
  status          text not null default 'pending'
                  check (status in ('pending', 'awaiting_approval', 'approved', 'rejected',
                                    'running', 'succeeded', 'failed', 'cancelled')),
  approval_id     uuid references approvals(id) on delete set null,
  request         jsonb not null,
  response        jsonb,
  external_id     text,
  attempts        integer not null default 0,
  last_error      text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index external_actions_status_idx on external_actions (status);

-- Which external actions need approval. A null workspace means the default for every workspace.
create table approval_policies (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid references workspaces(id) on delete cascade,
  action_type       text not null,
  requires_approval boolean not null default true,
  updated_at        timestamptz not null default now()
);
create unique index approval_policies_workspace_idx
  on approval_policies (workspace_id, action_type) where workspace_id is not null;
create unique index approval_policies_default_idx
  on approval_policies (action_type) where workspace_id is null;

insert into approval_policies (workspace_id, action_type, requires_approval) values
  (null, 'clickup.create_tasks', true),
  (null, 'drive.upload',         true),
  (null, 'footage.delete',       true),
  (null, 'publish.social',       true),
  (null, 'notify',               false)
on conflict do nothing;
