-- Memory edits and tombstones (part 2, step 11).

-- Who last edited a memory item, and when. Null until the first edit.
alter table memories
  add column updated_at timestamptz,
  add column edited_by  text;

-- Extra facts about an event. A deleted memory leaves a tombstone here (what and where, never its text),
-- so deleting really removes the content from the system while the audit log still shows that it happened.
alter table audit_events add column detail jsonb;
