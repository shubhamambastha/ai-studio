import { tool, type StructuredToolInterface } from '@langchain/core/tools';
import { z } from 'zod';
import type { InternalApi } from './api.js';
import { selectMemories } from './memory.js';
import type { MemoryItem } from './types.js';

/** What a tool may touch: this run's workspace and this run's own artifacts, nothing else. */
export interface ToolEnv {
  api: InternalApi;
  workspaceId: string;
  memories: MemoryItem[];
  artifactIds: string[];
}

// Native tools. Each is built from the agent's allowlist (AG-05), so an agent never gets one it was not given.
// web_search, web_fetch, youtube_read and transcript_read arrive with the integrations (docs/integrations.md).
const FACTORIES: Record<string, (e: ToolEnv) => StructuredToolInterface> = {
  memory_read: (e) =>
    tool(
      async ({ query }) => {
        const q = query.toLowerCase();
        const hits = selectMemories(e.memories, e.workspaceId).filter((m) => m.content.toLowerCase().includes(q));
        return JSON.stringify(hits.slice(0, 5).map((m) => ({ kind: m.kind, content: m.content })));
      },
      { name: 'memory_read', description: "Search this workspace's memories for a word or phrase.", schema: z.object({ query: z.string() }) },
    ),
  artifact_read: (e) =>
    tool(
      async ({ id }) => {
        if (!e.artifactIds.includes(id)) throw new Error('Not an artifact of this run');
        return JSON.stringify((await e.api.getArtifact(id)).content);
      },
      { name: 'artifact_read', description: 'Read an artifact produced earlier in this run, by id.', schema: z.object({ id: z.string() }) },
    ),
};

export function makeTools(allowed: string[], env: ToolEnv): { tools: StructuredToolInterface[]; unavailable: string[] } {
  const tools: StructuredToolInterface[] = [];
  const unavailable: string[] = [];
  for (const name of allowed) {
    const make = FACTORIES[name];
    if (make) tools.push(make(env));
    else unavailable.push(name);
  }
  return { tools, unavailable };
}

const SECRET_KEY = /key|token|secret|password|authorization/i;
/** Tool input as stored in tool_calls: secret-looking keys masked, long strings cut. */
export function redactInput(v: unknown): unknown {
  if (typeof v === 'string') return v.length > 500 ? v.slice(0, 500) + '…' : v;
  if (Array.isArray(v)) return v.map(redactInput);
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SECRET_KEY.test(k) ? '[redacted]' : redactInput(x)]));
  }
  return v;
}
