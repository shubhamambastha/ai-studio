// Builds site/data.js from the project markdown. Run: node site/build.mjs
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
const root = join(import.meta.dirname, '..');
const vis = JSON.parse(readFileSync(join(import.meta.dirname, 'visuals.json'), 'utf8'));
const files = [];
(function walk(d) { for (const f of readdirSync(d)) {
  if (f === 'node_modules' || f === 'site' || f.startsWith('.')) continue;
  const p = join(d, f); statSync(p).isDirectory() ? walk(p) : f.endsWith('.md') && files.push(p);
}})(root);
const rel = files.map(f => relative(root, f));
// statuses from docs/README.md tables
const status = {};
for (const m of readFileSync(join(root, 'docs/README.md'), 'utf8').matchAll(/\|\s*\[[^\]]+\]\(([^)]+)\)\s*\|[^|]*\|\s*(Final|Draft|Proposal)\s*\|/g))
  status[join('docs', m[1]).replace(/^docs\/\.\.\//, '')] = m[2];
const group = p => ['README.md','ai-studio-plan.md','docs/FEATURES.md','docs/FLOWS.md','docs/architecture.md','docs/VIDEO-EDITING-EXPERIENCE.md'].includes(p) ? 'Start here'
  : p.startsWith('docs/build') ? 'Build guide' : p.startsWith('docs/pipelines') ? 'Pipelines'
  : p.startsWith('docs/adr') ? 'Decisions' : p.startsWith('docs/v2') ? 'v2' : p.startsWith('docs/templates') ? 'Templates' : 'Reference';
const docs = rel.sort().map(p => ({ path: p, group: group(p), status: status[p] || null, updated: statSync(join(root, p)).mtime.toISOString(), visual: vis[p] || null,
  md: readFileSync(join(root, p), 'utf8') }));
writeFileSync(join(import.meta.dirname, 'data.js'), 'window.DOCS=' + JSON.stringify(docs) + ';');
console.log(docs.length, 'docs;', docs.filter(d => !d.visual).map(d => d.path).join(', ') || 'all have visuals');
