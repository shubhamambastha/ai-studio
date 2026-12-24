// Runs each research tool once against the real world. Costs about $0.02 (one search, one short video).
//   npm run smoke:research        (needs OPENROUTER_API_KEY. YouTube reads are in the API: api/src/youtube)
import { loadCredentials, type ModelCallRecord } from '../src/llm/index.js';
import { safeFetch } from '../src/research/fetch.js';
import { openrouterSearch } from '../src/research/search.js';
import { videoWatcher } from '../src/research/watch.js';

let failed = false;
const ok = (name: string, detail: string) => console.log(`ok   ${name}: ${detail}`);
const bad = (name: string, detail: string) => ((failed = true), console.log(`FAIL ${name}: ${detail}`));

// web_search: one real search through OpenRouter. The recorded cost is OpenRouter's own, search included.
try {
  const sunk: ModelCallRecord[] = [];
  const r = await openrouterSearch({ creds: loadCredentials('openrouter'), sink: (x) => void sunk.push(x), remainingUsd: () => 1 })('restic backup latest release');
  const cost = sunk.reduce((n, x) => n + x.costUsd, 0);
  if (r.results.length && r.answer) ok('web_search', `${r.results.length} results, ${r.citations.length} citations, recorded cost $${cost.toFixed(4)} (includes the search)`);
  else bad('web_search', 'no results');
  console.log(`     first: ${r.results[0]?.title} <${r.results[0]?.url}>`);
} catch (e) {
  bad('web_search', (e as Error).message);
}

// web_fetch: one real page on the list, and the refusals that must hold.
const hosts = ['example.com'];
try {
  const p = await safeFetch('https://example.com/', { hosts });
  if (p.title === 'Example Domain' && p.text.includes('documentation examples')) ok('web_fetch', `${p.status} "${p.title}" ${p.text.length} chars`);
  else bad('web_fetch', p.text.slice(0, 80));
} catch (e) {
  bad('web_fetch', (e as Error).message);
}
const refused: [string, string[]][] = [
  ['https://www.iana.org/', hosts], // a real site that is not on the list
  ['https://127.0.0.1/', ['127.0.0.1']], // loopback, even when listed
  ['https://169.254.169.254/latest/meta-data/', ['169.254.169.254']], // cloud metadata
  ['http://example.com/', hosts], // not https
];
for (const [url, list] of refused) {
  await safeFetch(url, { hosts: list }).then(
    () => bad('refusal', `${url} was fetched`),
    (e) => ok('refused', `${url} -> ${(e as Error).message}`),
  );
}

// video_watch: the first video on YouTube, 19 seconds long.
try {
  const sunk: ModelCallRecord[] = [];
  const r = await videoWatcher({ creds: loadCredentials('openrouter'), sink: (x) => void sunk.push(x), remainingUsd: () => 1, durationSeconds: async () => 19 })('jNQXAC9IVRw');
  if (/elephant/i.test(r.notes)) ok('video_watch', `${r.notes.length} chars, ${sunk[0].inputTokens} input tokens, recorded cost $${sunk[0].costUsd.toFixed(4)}`);
  else bad('video_watch', `no elephants in: ${r.notes.slice(0, 200)}`);
} catch (e) {
  bad('video_watch', (e as Error).message);
}

process.exit(failed ? 1 : 0);
