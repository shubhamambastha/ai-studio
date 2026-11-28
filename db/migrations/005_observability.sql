-- Application-owned observability (OB-01 to OB-05). No LangSmith.
alter table steps
  add column provider text,
  add column model    text,
  add column error    text;

create table model_calls (
  id            uuid primary key default gen_random_uuid(),
  run_id        uuid not null references runs(id) on delete cascade,
  step_id       uuid references steps(id) on delete cascade,
  provider      text not null,
  model         text not null,
  input_tokens  integer not null default 0,
  output_tokens integer not null default 0,
  cost_usd      numeric(10,4) not null default 0,
  latency_ms    integer,
  status        text not null check (status in ('ok', 'error')),
  error_class   text,
  attempt       integer not null default 1,
  prompt_hash   text,
  prompt_chars  integer,
  created_at    timestamptz not null default now()
);

create table tool_calls (
  id              uuid primary key default gen_random_uuid(),
  run_id          uuid not null references runs(id) on delete cascade,
  step_id         uuid references steps(id) on delete cascade,
  tool_name       text not null,
  input_redacted  jsonb,
  output_summary  text,
  status          text not null check (status in ('ok', 'error')),
  error           text,
  duration_ms     integer,
  created_at      timestamptz not null default now()
);

create index model_calls_run_idx  on model_calls (run_id);
create index model_calls_step_idx on model_calls (step_id);
create index tool_calls_run_idx   on tool_calls (run_id);
create index tool_calls_step_idx  on tool_calls (step_id);
