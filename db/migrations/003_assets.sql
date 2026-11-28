-- Where footage and renders live. Binary media stays outside Postgres.
create table assets (
  id              uuid primary key default gen_random_uuid(),
  storage_uri     text not null,
  mime_type       text,
  size_bytes      bigint,
  sha256          text,
  source          text not null check (source in ('drive', 'nas', 'render')),
  source_ref      text,
  rights_note     text,
  retention_state text not null default 'active',
  created_at      timestamptz not null default now()
);
create index assets_sha256_idx on assets (sha256);
