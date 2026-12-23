// The real worker process (HTTP client, Postgres checkpointer, BullMQ consumer, recovery) with a scripted model,
// so a whole run can be driven through the real API without a provider key. Used by e2e-driver.mjs.
//   needs DATABASE_URL (aistudio_worker), REDIS_URL, API_URL, INTERNAL_SERVICE_TOKEN
import { AIMessage, type BaseMessage } from '@langchain/core/messages';
import { HttpApi } from '../src/api.js';
import { openCheckpointer } from '../src/checkpointer.js';
import { assertNoLangsmith, Registry } from '../src/llm/index.js';
import { PIPELINES } from '../src/pipelines/index.js';
import { startConsumer } from '../src/queue.js';
import { Runner } from '../src/runner.js';
import { ideas, instagram_drafts, market_research, prd, research, script, stack_options, ticket_batch, user_stories } from '../src/schemas.js';

assertNoLangsmith();
const need = (k: string) => process.env[k] || (() => { throw new Error(`${k} is required`); })();

const idea = (n: number) => ({ title: `Idea number ${n} for the channel`, hook: 'A hook.', angle: 'An angle.', rationale: 'Because.', targetViewer: 'Home lab fans', estimatedMinutes: 8 });
const FIXTURES = [
  { schema: ideas, value: { ideas: [1, 2, 3, 4, 5].map(idea) } },
  { schema: research, value: { items: [], gaps: ['A gap'], summary: 'Nothing unavailable.', sources: [] } },
  {
    schema: script,
    value: {
      title: 'The script',
      outline: ['Hook', 'Body', 'Close'].map((section) => ({ section, purpose: 'Purpose', beats: ['One beat'] })),
      script: ['Hook', 'Body', 'Close'].map((section) => ({ section, text: `Spoken words for ${section}.` })),
      wordCount: 9,
      estimatedMinutes: 0.1,
      claimsToVerify: [],
    },
  },
  { schema: market_research, value: { competitors: [1, 2, 3].map((n) => ({ name: `Rival ${n}`, url: `https://rival${n}.example.com`, positioning: 'Positioning', strengths: ['Fast'], weaknesses: ['Pricey'] })), gaps: ['A gap'], risks: [{ risk: 'Crowded', likelihood: 'medium', impact: 'low' }], sources: [] } },
  {
    schema: stack_options,
    value: {
      options: ['A', 'B'].map((id) => ({ id, name: `Stack ${id}`, components: { frontend: 'Next.js', backend: 'NestJS', database: 'Postgres', hosting: 'VM', other: 'Redis' }, pros: ['Known', 'Cheap'], cons: ['Manual ops', 'One box'], fitNotes: 'Fits.' })),
      recommendedId: 'A',
      reasoning: 'Simple.',
    },
  },
  {
    schema: prd,
    value: {
      overview: 'Overview.', goals: ['Goal one', 'Goal two'], nonGoals: ['Mobile app'], users: [{ persona: 'Owner', need: 'Backups' }],
      requirements: [1, 2, 3, 4, 5].map((n) => ({ id: `REQ-00${n}`, statement: `The system does thing ${n}.`, priority: 'must', acceptance: ['It works'] })),
      risks: [{ risk: 'Scope', likelihood: 'low', impact: 'medium' }], openQuestions: [],
    },
  },
  { schema: user_stories, value: { epics: [{ id: 'EPIC-01', title: 'Backups', goal: 'Back up.', stories: [{ id: 'US-001', asA: 'owner', iWant: 'a nightly backup', soThat: 'I can restore', acceptance: ['A file appears', 'It restores'], requirementIds: ['REQ-001'], estimatePoints: 3 }] }] } },
  {
    schema: instagram_drafts,
    value: {
      captions: [1, 2, 3].map((n) => ({ text: `Caption ${n}`, style: 'story' })),
      hooks: [1, 2, 3, 4, 5].map((n) => ({ text: `Hook ${n}`, style: 'question' })),
      cta: 'Save this.',
      publishChecklist: ['Check the link in bio'],
    },
  },
  { schema: ticket_batch, value: { tickets: [{ id: 'T-001', epicId: 'EPIC-01', title: 'Nightly backup job', type: 'task', description: 'Do it.', storyIds: ['US-001'], dependsOn: [], estimatePoints: 3 }] } },
];
const usage = { input_tokens: 1000, output_tokens: 500, total_tokens: 1500 };

/** Answers with whichever fixture the asked-for schema accepts, so the order of agents does not matter. */
const delay = () => new Promise((r) => setTimeout(r, Number(process.env.E2E_DELAY_MS ?? 0))); // slows each call so a test can kill the process mid-step
const model = {
  async invoke(_m: BaseMessage[]) {
    await delay();
    return new AIMessage({ content: 'Working on it.', usage_metadata: usage });
  },
  bindTools() {
    return this;
  },
  withStructuredOutput(schema: { safeParse(v: unknown): { success: boolean } }) {
    return {
      async invoke(_m: BaseMessage[]) {
        await delay();
        const f = FIXTURES.find((x) => schema.safeParse(x.value).success);
        if (!f) throw new Error('e2e model has no fixture for this schema');
        return { raw: new AIMessage({ content: 'Done.', usage_metadata: usage }), parsed: f.value };
      },
    };
  },
};

const checkpointer = await openCheckpointer(need('DATABASE_URL'));
const api = new HttpApi(need('API_URL'), need('INTERNAL_SERVICE_TOKEN'));
const runner = new Runner(api, checkpointer, PIPELINES, {
  creds: () => ({ apiKey: 'e2e-not-a-key' }),
  model: model as never,
  registry: new Registry(),
  retry: { initialInterval: 200 },
});
startConsumer(need('REDIS_URL'), runner, 2);
const recovered = await runner.recover();
console.log(`e2e worker ready, recovered ${recovered.length}`);
