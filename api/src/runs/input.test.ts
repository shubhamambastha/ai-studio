// Run: npm test
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { artifactFields, parseRunInput, toUnits } from './input.js';

const dir = new URL('../../seed/pipelines/', import.meta.url);
const schema = (name: string) => JSON.parse(readFileSync(new URL(name, dir), 'utf8')).inputSchema;

test('seeded pipeline input schemas load and check input', () => {
  assert.ok(readdirSync(dir).length >= 2);
  const yt = schema('youtube-ideas-to-script.json');

  const ok = parseRunInput(yt, { topic: 'Home server backups' });
  assert.equal(ok.ok && ok.value.targetMinutes, 10); // the schema's default is filled in
  const full = parseRunInput(yt, { topic: 'Home server backups', targetMinutes: 8, competitors: ['https://www.youtube.com/@example'] });
  assert.equal(full.ok, true);

  const bad = parseRunInput(yt, { topic: 'ab', targetMinutes: 99, extra: 1, competitors: ['not a url'] });
  assert.equal(bad.ok, false);
  if (!bad.ok) {
    const paths = bad.issues.map((i) => (i.path as string[]).join('.'));
    assert.ok(paths.includes('input.topic'), paths.join());
    assert.ok(paths.includes('input.targetMinutes'), paths.join());
    assert.ok(paths.some((p) => p.startsWith('input.competitors')), paths.join());
  }

  const prod = schema('product-idea-to-tickets.json');
  assert.equal(parseRunInput(prod, { idea: 'A tool that turns notes into tickets', targetUsers: 'Solo founders' }).ok, true);
  assert.equal(parseRunInput(prod, { idea: 'short' , targetUsers: 'x' }).ok, false);
});

test('the Instagram pipeline takes one script artifact, by id', () => {
  const ig = schema('instagram-script-to-drafts.json');
  assert.deepEqual(artifactFields(ig), [{ name: 'scriptArtifactId', kind: 'script' }]);
  assert.deepEqual(artifactFields(schema('youtube-ideas-to-script.json')), []);
  assert.equal(parseRunInput(ig, { scriptArtifactId: '7d0c2a7e-1f3b-4c5d-9e8f-0a1b2c3d4e5f' }).ok, true);
  assert.equal(parseRunInput(ig, { scriptArtifactId: 'nope' }).ok, false);
  assert.equal(parseRunInput(ig, {}).ok, false);
});

test('budget amounts compare in ten-thousandths of a dollar', () => {
  assert.equal(toUnits('2.00'), 20_000);
  assert.equal(toUnits('0.0001'), 1);
  assert.equal(toUnits('10') > toUnits('9.9999'), true);
  assert.equal(toUnits('0.1') + toUnits('0.2'), toUnits('0.3'));
});
