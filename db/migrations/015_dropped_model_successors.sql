-- 014 left six OpenRouter models that models.json no longer offers without a successor. Move whatever still uses one:
-- the picked model, agents, and the snapshots of past runs (so a run waiting for approval can resume).
-- Same vendor where the list still has one, otherwise the nearest listed model by price. Direct-provider agents are untouched.
create or replace function pg_temp.successor(m text) returns text language sql immutable as $$
  select case m
    when 'anthropic/claude-fable-5.2' then 'anthropic/claude-opus-5.6'
    when 'openai/gpt-6.3-astra' then 'openai/gpt-6.2-sol'
    when 'openai/gpt-6-luna' then 'deepseek/deepseek-v4.1-flash-1214' -- cheap tier; GPT-6.2 Sol costs 20 times as much
    when 'google/gemini-4-hydrogen' then 'google/gemini-4-neon'
    when 'google/gemini-3.8-flash' then 'z-ai/glm-5.3'
    when 'x-ai/grok-4.7' then 'openai/gpt-6.2-sol'
    else m end
$$;

update app_settings set model = pg_temp.successor(model), updated_at = now() where model <> pg_temp.successor(model);
update agents set model = pg_temp.successor(model) where provider = 'openrouter' and model <> pg_temp.successor(model);
update runs set agent_snapshot = (
  select jsonb_object_agg(k, case when v->>'provider' = 'openrouter'
    then v || jsonb_build_object('model', pg_temp.successor(v->>'model')) else v end)
  from jsonb_each(agent_snapshot) as e(k, v))
where agent_snapshot is not null and agent_snapshot::text like '%openrouter%';
