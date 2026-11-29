-- Integrations screen and Google Drive (part 8): one row per provider, its health and why, and one asset row per Drive file version.
create unique index integrations_provider_idx on integrations (provider);
alter table integrations
  add column health_reason     text,
  add column health_changed_at timestamptz not null default now(),
  add column notified_at       timestamptz; -- when the owner was told about needs_reauth. Cleared when the health is healthy again

-- Intake asks twice after a lost reply and must get the same row: key = source, Drive file ID, SHA-256.
create unique index assets_source_ref_sha256_idx on assets (source, source_ref, sha256)
  where source_ref is not null and sha256 is not null;
