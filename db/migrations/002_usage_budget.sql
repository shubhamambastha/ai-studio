-- Token, cost, and budget tracking (NF-03, OB-03).
alter table steps
  add column input_tokens integer not null default 0,
  add column output_tokens integer not null default 0,
  add column cost_usd numeric(10,4) not null default 0;

alter table runs
  add column budget_usd numeric(10,4),
  add column spent_usd numeric(10,4) not null default 0,
  add column cancel_requested boolean not null default false;
