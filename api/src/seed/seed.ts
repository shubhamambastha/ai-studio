// Creates the three workspaces, the predefined agents and the pipeline records. Safe to run repeatedly:
// anything that already exists is left alone, so the owner's edits survive a re-seed.
// Run: node dist/seed/seed.js (needs DATABASE_URL).
import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

const WORKSPACES = { youtube: 'YouTube', instagram: 'Instagram', product: 'Product Studio' } as const;
const AGENTS_DIR = new URL('../../seed/agents/', import.meta.url);
const PIPELINES_DIR = new URL('../../seed/pipelines/', import.meta.url);
const REQUIRED = ['workspace', 'name', 'purpose', 'status', 'provider', 'model', 'temperature', 'maxOutputTokens', 'allowedTools', 'outputSchema'];

// Front matter is `key: value` lines. Values are JSON where they parse (numbers, arrays), else text.
function parse(file: string, text: string) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error(`${file}: missing front matter`);
  const meta: Record<string, unknown> = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(': ');
    const raw = line.slice(i + 2);
    try { meta[line.slice(0, i)] = JSON.parse(raw); } catch { meta[line.slice(0, i)] = raw; }
  }
  for (const key of REQUIRED) if (meta[key] === undefined) throw new Error(`${file}: missing "${key}"`);
  if (!(meta.workspace as string in WORKSPACES)) throw new Error(`${file}: unknown workspace "${meta.workspace}"`);
  if (!['mvp', 'next'].includes(meta.status as string)) throw new Error(`${file}: status must be mvp or next`);
  return { meta, prompt: m[2].trim() };
}

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is required');

const rules = (await readFile(new URL('_rules.md', AGENTS_DIR), 'utf8')).trim();
const files = (await readdir(AGENTS_DIR)).filter((f) => f.endsWith('.md') && !f.startsWith('_')).sort();
const agents = await Promise.all(files.map(async (f) => parse(f, await readFile(new URL(f, AGENTS_DIR), 'utf8'))));

const pipelines = await Promise.all(
  (await readdir(PIPELINES_DIR)).filter((f) => f.endsWith('.json')).sort().map(async (f) => {
    const p = JSON.parse(await readFile(new URL(f, PIPELINES_DIR), 'utf8'));
    for (const key of ['workspace', 'name', 'title', 'version', 'description', 'inputSchema']) if (p[key] === undefined) throw new Error(`${f}: missing "${key}"`);
    if (!(p.workspace in WORKSPACES)) throw new Error(`${f}: unknown workspace "${p.workspace}"`);
    return p;
  }),
);

const client = new pg.Client({ connectionString });
await client.connect();
try {
  await client.query('begin');
  const ids: Record<string, string> = {};
  let newWorkspaces = 0;
  for (const [kind, title] of Object.entries(WORKSPACES)) {
    const { rowCount } = await client.query(
      'insert into workspaces (kind, title) select $1::text, $2::text where not exists (select 1 from workspaces where kind = $1::text)',
      [kind, title],
    );
    newWorkspaces += rowCount ?? 0;
    ids[kind] = (await client.query('select id from workspaces where kind = $1 order by created_at limit 1', [kind])).rows[0].id;
  }
  let newAgents = 0;
  for (const { meta: a, prompt } of agents) {
    const { rowCount } = await client.query(
      `insert into agents (workspace_id, name, purpose, system_prompt, provider, model, temperature,
                           max_output_tokens, allowed_tools, enabled, output_schema, execution_permissions)
       select $1::uuid, $2::text, $3, $4, $5, $6, $7, $8, $9::text[], $10, $11::jsonb, $12::jsonb
       where not exists (select 1 from agents where workspace_id = $1::uuid and name = $2::text)`,
      [
        ids[a.workspace as string], a.name, a.purpose, `${prompt}\n\n${rules}`, a.provider, a.model,
        a.temperature, a.maxOutputTokens, a.allowedTools,
        a.enabled ?? a.status === 'mvp', // Next-stage agents are seeded disabled, until a pipeline uses them
        JSON.stringify(a.outputSchema),
        JSON.stringify({ externalWrites: false, network: false }),
      ],
    );
    newAgents += rowCount ?? 0;
  }
  // A pipeline's version is part of its identity: a new version is a new row, and old runs keep pointing at theirs.
  let newPipelines = 0;
  for (const p of pipelines) {
    const { rowCount } = await client.query(
      `insert into pipelines (workspace_id, name, version, definition)
       select $1::uuid, $2::text, $3::int, $4::jsonb
       where not exists (select 1 from pipelines where workspace_id = $1::uuid and name = $2::text and version = $3::int)`,
      [ids[p.workspace], p.name, p.version, JSON.stringify({ title: p.title, description: p.description, inputSchema: p.inputSchema })],
    );
    newPipelines += rowCount ?? 0;
  }
  await client.query('commit');
  console.log(`seed: created ${newWorkspaces} workspaces, ${newAgents} agents, ${newPipelines} pipelines (defined: ${agents.length} agents, ${pipelines.length} pipelines)`);
} catch (err) {
  await client.query('rollback');
  throw err;
} finally {
  await client.end();
}
