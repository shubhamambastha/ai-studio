-- What the owner said when deciding (part 2, step 9). `choice` is the option picked at a "pick one" gate.
alter table approvals
  add column note   text,
  add column choice text;
