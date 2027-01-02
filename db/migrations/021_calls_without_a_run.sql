-- Drafting an agent with AI is a model call that belongs to no run. It is recorded so the sidebar's spend totals include it.
alter table model_calls alter column run_id drop not null;
