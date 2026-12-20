// Run: npm test
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ModelRegistry } from './registry.js';
import { checkAgent, type Policy } from './rules.js';

const policy: Policy = { hasModel: (p, m) => p === 'anthropic' && m === 'claude-sonnet-5-5', isConfigured: (p) => p === 'anthropic' };
const ok = { provider: 'anthropic' as const, model: 'claude-sonnet-5-5', allowedTools: ['memory_read'], providerOptions: {} };
const ALL = new Set(['provider', 'model', 'allowedTools', 'providerOptions']);

test('a valid agent passes', () => assert.deepEqual(checkAgent(ok, ALL, policy), []));

test('unknown tool is rejected with its own code and a field message', () => {
  const [i, ...rest] = checkAgent({ ...ok, allowedTools: ['memory_read', 'clickup_create'] }, ALL, policy);
  assert.equal(rest.length, 0);
  assert.equal(i.code, 'AGENT_TOOL_NOT_ALLOWED');
  assert.equal(i.field, 'allowedTools');
  assert.equal(i.fieldMessage, 'Unknown tool: clickup_create');
  assert.equal(i.message, "The tool 'clickup_create' is not on the server allowlist.");
});

test('unknown model, unconfigured provider and bad provider options each get a field', () => {
  assert.deepEqual(checkAgent({ ...ok, model: 'gpt-nope' }, ALL, policy).map((i) => i.field), ['model']);
  assert.deepEqual(checkAgent({ ...ok, provider: 'openai', model: 'gpt-5.4' }, ALL, policy).map((i) => i.field).sort(), ['model', 'provider']);
  assert.deepEqual(checkAgent({ ...ok, providerOptions: { topK: 0, secret: 1 } }, ALL, policy).map((i) => i.field), ['providerOptions']);
  assert.deepEqual(checkAgent({ ...ok, provider: 'openai', providerOptions: { topK: 5 } }, new Set(['providerOptions', 'provider']), { hasModel: () => true, isConfigured: () => true }).map((i) => i.field), ['providerOptions']);
});

test('a patch is only checked for what it touches', () => {
  const broken = { ...ok, provider: 'openai' as const, model: 'gpt-5.4', allowedTools: ['gone'] };
  assert.deepEqual(checkAgent(broken, new Set(['enabled']), policy), []); // disabling still works
  assert.deepEqual(checkAgent(broken, new Set(['name']), policy), []);
});

test('the real worker registry lists the seeded models', () => {
  const r = new ModelRegistry();
  assert.equal(r.has('anthropic', 'claude-sonnet-5-5'), true);
  assert.equal(r.has('anthropic', 'claude-sonnet-4-5'), false);
  // Every seed agent's model must be in the registry, or its runs are refused before the first call.
  const dir = new URL('../../seed/agents/', import.meta.url);
  for (const f of readdirSync(dir).filter((f) => !f.startsWith('_'))) {
    const head = readFileSync(new URL(f, dir), 'utf8');
    const [provider, model] = ['provider', 'model'].map((k) => head.match(new RegExp(`^${k}: (.+)$`, 'm'))?.[1]);
    assert.equal(r.has(provider!, model!), true, `${f}: ${provider}/${model}`);
  }
  assert.ok(r.list('openrouter').length > 0);
});
