import { readFileSync } from 'node:fs';
import { MemorySaver } from '@langchain/langgraph';
import { expect, it } from 'vitest';
import { Registry } from '../src/llm/index.js';
import { PIPELINES } from '../src/pipelines/index.js';
import { Runner } from '../src/runner.js';
import { agent, ai, FakeApi, FakeModel, WS } from './fakes.js';

const seeded = JSON.parse(readFileSync(new URL('../../api/seed/pipelines/youtube-competitor-ideas.json', import.meta.url), 'utf8'));
const ID = 'dQw4w9WgXcQ';
const url = `https://www.youtube.com/watch?v=${ID}`;
const source = { id: 's1', title: 'Rival video', url, retrievedAt: '2026-12-25T00:00:00Z', kind: 'video' };
const research = { items: [{ channel: 'Rival', url, topic: 'backups', status: 'ok', hook: 'RIVAL HOOK', structure: ['0:00 promise'], keyPoints: ['test restores'] }], gaps: ['restores'], summary: 's', sources: [source] };
const ideas = { ideas: [1, 2, 3, 4, 5].map((n) => ({ title: `Original idea ${n}`, hook: 'h', angle: 'a', rationale: 'r', targetViewer: 't', estimatedMinutes: 10, sourceIds: ['s1'] })), sources: [source] };
const script = { title: 'T', outline: ['a', 'b', 'c'].map((section) => ({ section, purpose: 'p', beats: ['b'] })), script: [{ section: 'a', text: 'x' }], wordCount: 1, estimatedMinutes: 1, claimsToVerify: [] };
const call = (name: string, args: object) => ai('', 10, 10, [{ name, args, id: name, type: 'tool_call' }]);

it('studies the picked videos first, then ideas, a pick, and a script', async () => {
  const def = PIPELINES[seeded.name];
  expect(def.version).toBe(seeded.version);
  const api = new FakeApi({
    workspaceId: WS, pipeline: { name: seeded.name, version: 1 }, input: { videos: [url], targetMinutes: 10 }, budgetUsd: 5, memories: [],
    agents: {
      'Competitor Analyst': agent('Competitor Analyst', { outputSchema: 'research', allowedTools: ['youtube_read', 'video_watch'] }),
      'Idea Researcher': agent('Idea Researcher', { outputSchema: 'ideas' }),
      Scriptwriter: agent('Scriptwriter', { outputSchema: 'script' }),
    },
  });
  api.youtube.videos = [{ id: ID, durationSeconds: 600 }];
  const watched: any[] = [];
  const model = new FakeModel([
    call('youtube_read', { videos: [url] }), call('video_watch', { videoId: ID }), ai('done'), { raw: ai('x'), parsed: research },
    { raw: ai('x'), parsed: ideas }, { raw: ai('x'), parsed: script },
  ]);
  const runner = new Runner(api, new MemorySaver(), PIPELINES, {
    creds: () => ({ apiKey: 'k' }), model: model as never, registry: new Registry(), retry: { initialInterval: 1 }, log: () => {},
    research: {
      youtube: true, fetchHosts: [],
      fetchImpl: async (_u, init) => {
        watched.push(JSON.parse(String(init!.body)));
        return new Response(JSON.stringify({ choices: [{ message: { content: 'WATCH NOTES' } }], usage: { prompt_tokens: 1, completion_tokens: 1, cost: 0.09 } }));
      },
    },
  });

  await runner.start('run-1');
  expect(api.run().status).toBe('waiting_approval');
  expect(api.toolCalls.map((t) => [t.toolName, t.status])).toEqual([['youtube_read', 'ok'], ['video_watch', 'ok']]);
  expect(watched).toHaveLength(1);
  expect(JSON.stringify(model.seen[2])).toContain('WATCH NOTES'); // the analyst sees what was watched
  expect(JSON.stringify(model.seen[4])).toContain('RIVAL HOOK'); // and the ideas start from its report
  expect(api.stepsNamed('competitor_analyst')[0].costUsd).toBeGreaterThan(0.09); // watching counts towards the run

  await runner.resume('run-1', { decision: 'approved', choice: 'Original idea 2' });
  expect(JSON.stringify(model.seen[5])).toContain('Original idea 2');
  await runner.resume('run-1', { decision: 'approved' });
  expect(api.run().status).toBe('done');
  expect(api.artifacts.map((a) => [a.kind, a.approved])).toEqual([['research', false], ['ideas', false], ['script', true]]);
});
