-- Retrieval over memories and approved artifacts (ME-06).
-- Embeddings: OpenAI text-embedding-3-small, 1536 dimensions. Changing the model means re-indexing.
alter table memories
  add column embedding       vector(1536),
  add column embedding_model text;

create index memories_embedding_idx on memories using hnsw (embedding vector_cosine_ops);

-- Only chunks of approved artifacts are written here. Vector search is an index, not the source of truth.
create table artifact_chunks (
  id              uuid primary key default gen_random_uuid(),
  artifact_id     uuid not null references artifacts(id) on delete cascade,
  chunk_index     integer not null,
  content         text not null,
  token_count     integer,
  embedding       vector(1536),
  embedding_model text,
  created_at      timestamptz not null default now(),
  unique (artifact_id, chunk_index)
);
create index artifact_chunks_embedding_idx on artifact_chunks using hnsw (embedding vector_cosine_ops);
