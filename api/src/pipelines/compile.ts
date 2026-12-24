import type { UpdatePipeline, PipelineStep } from './pipelines.schema.js';

type Issue = { message: string; path: (string | number)[] };

// Mirrors `Item` in worker/src/pipeline.ts: the subset an owner-built pipeline uses.
export type Item =
  | { type: 'load'; key: string; kind: string; from: string }
  | { type: 'agent'; key: string; agent: string; inputs: string[] }
  | { type: 'gate'; key: string; reviews: string; reworkTo: string }
  | { type: 'persistFinal'; key: string; artifact: string };

export const slug = (s: string) => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);

// The start form has its own `budget` field, and a name every object already has (`constructor`) can't be a key.
const fieldKey = (label: string, i: number) => {
  const s = slug(label) || `field_${i + 1}`;
  return s === 'budget' || s in {} ? `${s}_input` : s;
};

const JSON_TYPE = {
  text: { type: 'string', minLength: 1, maxLength: 500 },
  textarea: { type: 'string', minLength: 1, maxLength: 10_000 },
  number: { type: 'number' },
  list: { type: 'array', maxItems: 20, items: { type: 'string', maxLength: 500 } },
  artifact: { type: 'string', format: 'uuid', description: 'Only approved artifacts can be used.' },
} as const;

/**
 * The start form's JSON Schema and the worker's items. Every agent reads the start fields and all earlier outputs.
 * The last step always has a gate, whatever `approve` says: `persistFinal` marks its output approved, and only the owner may do that.
 */
export function compile(p: Pick<UpdatePipeline, 'inputs' | 'steps'>): { ok: true; inputSchema: object; items: Item[] } | { ok: false; issues: Issue[] } {
  const issues: Issue[] = [];
  const properties: Record<string, object> = {};
  const required: string[] = [];
  const items: Item[] = [];
  const reads = ['input'];

  p.inputs.forEach((f, i) => {
    const key = fieldKey(f.label, i);
    if (Object.hasOwn(properties, key)) return void issues.push({ path: ['inputs', i, 'label'], message: 'Another field has this name' });
    const artifact = f.kind === 'artifact';
    properties[key] = { ...JSON_TYPE[f.kind], title: f.label, ...(artifact ? { 'x-artifactKind': f.artifactKind } : {}) };
    if (f.required || artifact) required.push(key); // the worker loads the artifact before the first step, so it must be there
    if (artifact) {
      items.push({ type: 'load', key: `load_${key}`, kind: f.artifactKind!, from: key });
      reads.push(`load_${key}`);
    }
  });
  if (issues.length) return { ok: false, issues };

  p.steps.forEach((s, i) => {
    const key = `step_${i + 1}_${slug(s.agent) || 'agent'}`; // numbered, so an agent can be used twice
    items.push({ type: 'agent', key, agent: s.agent, inputs: [...reads] });
    if (s.approve || i === p.steps.length - 1) items.push({ type: 'gate', key: `gate_${key}`, reviews: key, reworkTo: key });
    reads.push(key);
  });
  items.push({ type: 'persistFinal', key: 'persist_final', artifact: reads.at(-1)! });
  return { ok: true, inputSchema: { type: 'object', additionalProperties: false, required, properties }, items };
}

// In OUTPUT_SCHEMAS, but not yet in worker/src/schemas.ts: an agent that returns one fails when it runs.
const NOT_BUILT = ['shot_list', 'fact_check', 'cut_plan'];

/** Steps whose agent can't run. Checked on save, and again on start because an agent can be renamed or disabled in between. */
export function agentIssues(steps: PipelineStep[], agents: Record<string, { outputSchema?: string }>): Issue[] {
  return steps.flatMap((s, i) => {
    const agent = Object.hasOwn(agents, s.agent) ? agents[s.agent] : undefined;
    const message = !agent ? `The agent "${s.agent}" is not in this workspace, or is disabled.`
      : agent.outputSchema && NOT_BUILT.includes(agent.outputSchema) ? `The agent "${s.agent}" returns ${agent.outputSchema}, which runs can't produce yet.` : '';
    return message ? [{ path: ['steps', i, 'agent'], message }] : [];
  });
}
