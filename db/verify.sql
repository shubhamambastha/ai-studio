-- Part 1 checks (steps 3 and 5 to 10). Run as the owner after migrations. Rolls back, leaves no data.
--   docker compose exec -T db psql -U aistudio -d aistudio -v ON_ERROR_STOP=1 -f - < db/verify.sql
begin;

-- Step 3: roles. Each statement must be refused.
set local role aistudio_app;
do $$ begin
  begin drop table runs;                      raise exception 'app could DROP runs';          exception when insufficient_privilege then null; end;
  begin update audit_events set actor = 'x';  raise exception 'app could UPDATE audit_events'; exception when insufficient_privilege then null; end;
  begin delete from model_calls;              raise exception 'app could DELETE model_calls'; exception when insufficient_privilege then null; end;
  begin delete from tool_calls;               raise exception 'app could DELETE tool_calls';  exception when insufficient_privilege then null; end;
  perform 1 from runs limit 1;                -- but it can read and write product data
end $$;
reset role;

set local role aistudio_worker;
do $$ begin
  begin perform 1 from public.runs;          raise exception 'worker could read public.runs'; exception when insufficient_privilege then null; end;
  create table langgraph.verify_tmp (i int); -- but it owns the langgraph schema
  drop table langgraph.verify_tmp;
end $$;
reset role;

-- Steps 5 to 10: rows read back, constraints bite.
do $$
declare ws uuid; ag uuid; pl uuid; rn uuid; st uuid; ar uuid;
begin
  insert into workspaces (kind, title) values ('youtube', 'verify') returning id into ws;
  insert into agents (workspace_id, name, purpose, system_prompt, provider, model)
    values (ws, 'a', 'p', 's', 'anthropic', 'm') returning id into ag;
  assert (select temperature = 0.2 and max_output_tokens = 2048 and execution_permissions = '{}' from agents where id = ag), 'agent defaults';
  begin update agents set provider = 'nope' where id = ag;       raise exception 'bad provider accepted'; exception when check_violation then null; end;
  begin update agents set temperature = 1.5 where id = ag;       raise exception 'temperature 1.5 accepted'; exception when check_violation then null; end;

  insert into pipelines (workspace_id, name, definition) values (ws, 'p', '{}') returning id into pl;
  insert into runs (pipeline_id, workspace_id) values (pl, ws) returning id into rn;
  assert (select cancel_requested = false and spent_usd = 0 from runs where id = rn), 'run defaults';   -- step 5
  insert into steps (run_id, position, input_tokens, output_tokens, cost_usd) values (rn, 0, 10, 20, 0.0123) returning id into st;
  assert (select cost_usd = 0.0123 and input_tokens = 10 from steps where id = st), 'step usage';

  insert into assets (storage_uri, size_bytes, sha256, source) values ('nas://x', 1, 'abc', 'nas');    -- step 6
  assert (select sha256 = 'abc' from assets where storage_uri = 'nas://x'), 'asset checksum';

  insert into model_calls (run_id, step_id, provider, model, status) values (rn, st, 'anthropic', 'm', 'ok');   -- step 8
  insert into tool_calls (run_id, step_id, tool_name, status) values (rn, st, 't', 'ok');
  assert (select count(*) = 4 from pg_indexes where indexname in ('model_calls_run_idx','model_calls_step_idx','tool_calls_run_idx','tool_calls_step_idx')), 'obs indexes';

  assert (select count(*) = 4 from approval_policies where workspace_id is null and requires_approval), 'seeded policies';  -- step 9
  begin insert into approval_policies (action_type) values ('drive.upload'); raise exception 'duplicate default accepted'; exception when unique_violation then null; end;

  assert (select atttypmod = 1536 from pg_attribute where attrelid = 'memories'::regclass and attname = 'embedding'), 'memories dim';  -- step 10
  assert (select atttypmod = 1536 from pg_attribute where attrelid = 'artifact_chunks'::regclass and attname = 'embedding'), 'chunks dim';
  insert into artifacts (kind, uri) values ('k', 'u') returning id into ar;
  insert into artifact_chunks (artifact_id, chunk_index, content, embedding)
    select ar, i, 'c' || i, (array_fill(0::real, array[i - 1]) || 1::real || array_fill(0::real, array[1536 - i]))::vector from generate_series(1, 3) i;
  assert (select content = 'c1' from artifact_chunks
          order by embedding <=> (1::real || array_fill(0::real, array[1535]))::vector limit 1), 'nearest neighbour';
end $$;

rollback;
\echo part 1 checks passed
