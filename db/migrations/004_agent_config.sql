-- Per-agent model settings and execution permissions (AG-07).
alter table agents
  add column temperature           numeric(3,2) not null default 0.2
                                   check (temperature >= 0 and temperature <= 1),
  add column max_output_tokens     integer not null default 2048
                                   check (max_output_tokens > 0),
  add column output_schema         jsonb,
  add column provider_options      jsonb not null default '{}'::jsonb,
  add column execution_permissions jsonb not null default '{}'::jsonb;

alter table agents
  add constraint agents_provider_check
  check (provider in ('anthropic', 'openai', 'gemini', 'openai_compatible'));
