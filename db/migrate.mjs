// Applies numbered SQL migrations in order, then grants.sql. Safe to run repeatedly.
// Required env: DATABASE_URL (owner role), DB_APP_PASSWORD, DB_WORKER_PASSWORD, N8N_DB_PASSWORD.
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(here, 'migrations');
const LOCK_KEY = 424242;

const { DATABASE_URL, DB_APP_PASSWORD, DB_WORKER_PASSWORD, N8N_DB_PASSWORD } = process.env;
if (!DATABASE_URL) fail('DATABASE_URL is required');
if (!DB_APP_PASSWORD || !DB_WORKER_PASSWORD || !N8N_DB_PASSWORD) {
  fail('DB_APP_PASSWORD, DB_WORKER_PASSWORD and N8N_DB_PASSWORD are required');
}

function fail(message) {
  console.error(`migrate: ${message}`);
  process.exit(1);
}

// Escape a value for use as a SQL string literal. Role names below are constants, not user input.
const literal = (value) => `'${String(value).replace(/'/g, "''")}'`;

async function ensureRoles(client) {
  for (const [name, password] of [
    ['aistudio_app', DB_APP_PASSWORD],
    ['aistudio_worker', DB_WORKER_PASSWORD],
    ['n8n', N8N_DB_PASSWORD], // owns its own database, created below. No access to aistudio tables.
  ]) {
    const { rowCount } = await client.query('select 1 from pg_roles where rolname = $1', [name]);
    if (rowCount === 0) await client.query(`create role ${name} login`);
    await client.query(`alter role ${name} with login password ${literal(password)}`);
  }
}

// n8n keeps its workflows, credentials and executions in a separate database (part 6, step 1).
// CREATE DATABASE cannot run inside a transaction, so this runs outside the migration loop.
async function ensureN8nDatabase(client) {
  const { rowCount } = await client.query("select 1 from pg_database where datname = 'n8n'");
  if (rowCount === 0) await client.query('create database n8n owner n8n');
}

const client = new pg.Client({ connectionString: DATABASE_URL });
await client.connect();

try {
  await client.query('select pg_advisory_lock($1)', [LOCK_KEY]);
  await ensureRoles(client);
  await ensureN8nDatabase(client);
  await client.query(`
    create table if not exists schema_migrations (
      name       text primary key,
      applied_at timestamptz not null default now()
    )`);

  const applied = new Set((await client.query('select name from schema_migrations')).rows.map((r) => r.name));
  const files = (await readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort();

  for (const file of files) {
    if (applied.has(file)) continue;
    console.log(`applying ${file}`);
    const sql = await readFile(join(migrationsDir, file), 'utf8');
    await client.query('begin');
    try {
      await client.query(sql);
      await client.query('insert into schema_migrations (name) values ($1)', [file]);
      await client.query('commit');
    } catch (err) {
      await client.query('rollback');
      throw new Error(`${file} failed: ${err.message}`);
    }
  }

  await client.query(await readFile(join(here, 'grants.sql'), 'utf8'));
  console.log(`done: ${files.length} migration files checked, grants applied`);
} catch (err) {
  console.error(`migrate: ${err.message}`);
  process.exitCode = 1;
} finally {
  await client.query('select pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => {});
  await client.end();
}
