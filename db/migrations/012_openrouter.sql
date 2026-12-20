-- Model calls move from OmniRoute (openai_compatible) to OpenRouter. OpenRouter writes versions with a dot
-- (anthropic/claude-opus-5.5) and names Google 'google/', so agents and the snapshots of past runs are rewritten,
-- which lets a paused run resume. Also adds the one model the owner picks for every agent (null: each agent's own).
create function pg_temp.to_openrouter(m text) returns text language sql immutable as $$
  select regexp_replace(regexp_replace(m, '^gemini/', 'google/'), '-(\d+)-(\d+)$', '-\1.\2')
$$;

alter table agents drop constraint agents_provider_check;
update agents set provider = 'openrouter', model = pg_temp.to_openrouter(model) where provider = 'openai_compatible';
alter table agents add constraint agents_provider_check
  check (provider in ('anthropic', 'openai', 'gemini', 'openrouter'));

update runs set agent_snapshot = (
  select jsonb_object_agg(k, case when v->>'provider' = 'openai_compatible'
    then v || jsonb_build_object('provider', 'openrouter', 'model', pg_temp.to_openrouter(v->>'model')) else v end)
  from jsonb_each(agent_snapshot) as e(k, v))
where agent_snapshot is not null and agent_snapshot::text like '%openai_compatible%';

create table app_settings (
  id         boolean primary key default true check (id), -- one row
  model      text, -- an openrouter model id from models.json, or null
  updated_at timestamptz not null default now()
);
insert into app_settings default values;
