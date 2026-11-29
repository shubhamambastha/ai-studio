-- Roles and privileges. Applied after every migration run. Idempotent.
-- The owner role (aistudio) runs migrations and owns every object. Apps never use it.

-- API role: read and write product data, no DDL.
grant usage on schema public to aistudio_app;
grant select, insert, update, delete on all tables in schema public to aistudio_app;
grant usage, select on all sequences in schema public to aistudio_app;
alter default privileges in schema public grant select, insert, update, delete on tables to aistudio_app;

-- Append-only records: the API can read and add, but never change or remove them.
revoke update, delete, truncate on audit_events, model_calls, tool_calls from aistudio_app;
grant select, insert on audit_events, model_calls, tool_calls to aistudio_app;

-- Worker role: owns only the LangGraph checkpoint schema. It writes product records through the API.
create schema if not exists langgraph authorization aistudio;
grant usage, create on schema langgraph to aistudio_worker;
revoke all on schema public from aistudio_worker;

-- PostgresSaver.setup() runs CREATE SCHEMA IF NOT EXISTS langgraph, and Postgres checks the database-level
-- CREATE privilege before it checks whether the schema exists. Without this the worker cannot start (part 4, step 1).
-- It still has no access to `public`, which verify.sql checks.
do $$ begin execute format('grant create on database %I to aistudio_worker', current_database()); end $$;
