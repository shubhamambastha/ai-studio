-- models.json now offers a shorter list. Move whatever uses a replaced OpenRouter model to its successor: the picked
-- model, agents, and the snapshots of past runs (so a run waiting for approval can resume). Direct-provider agents are untouched.
create function pg_temp.successor(m text) returns text language sql immutable as $$
  select case m
    when 'anthropic/claude-opus-5.5' then 'anthropic/claude-opus-5.6'
    when 'anthropic/claude-sonnet-5.5' then 'anthropic/claude-sonnet-5.6'
    when 'anthropic/claude-haiku-5.5' then 'deepseek/deepseek-v4.1-flash-1214'
    when 'deepseek/deepseek-v4.1-flash' then 'deepseek/deepseek-v4.1-flash-1214'
    else m end
$$;

update app_settings set model = pg_temp.successor(model), updated_at = now() where model <> pg_temp.successor(model);
update agents set model = pg_temp.successor(model) where provider = 'openrouter' and model <> pg_temp.successor(model);
update runs set agent_snapshot = (
  select jsonb_object_agg(k, case when v->>'provider' = 'openrouter'
    then v || jsonb_build_object('model', pg_temp.successor(v->>'model')) else v end)
  from jsonb_each(agent_snapshot) as e(k, v))
where agent_snapshot is not null and agent_snapshot::text like '%openrouter%';
