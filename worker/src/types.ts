import type { ProviderId } from './llm/index.js';
import type { Item } from './pipeline.js';

/** One agent as the API hands it over. Everything the graph builder needs, no code per agent. */
export interface AgentConfig {
  id: string;
  name: string;
  systemPrompt: string;
  provider: ProviderId;
  model: string;
  temperature: number;
  maxOutputTokens: number;
  timeoutMs?: number; // not a column yet: the worker defaults it
  outputSchema?: string; // a name in schemas.ts, or absent for free text
  providerOptions?: Record<string, unknown>;
  allowedTools: string[];
  maxTurns?: number;
}

export type MemoryKind = 'brand' | 'fact' | 'feedback' | 'decision';
export interface MemoryItem {
  id: string;
  workspaceId: string;
  kind: MemoryKind;
  content: string;
}

/** GET /internal/runs/:id/context */
export interface RunContext {
  runId: string;
  workspaceId: string;
  pipeline: { name: string; version: number; items?: Item[] }; // `items` for a pipeline built in the app, absent for a built-in one
  input: unknown;
  budgetUsd: number;
  agents: Record<string, AgentConfig>; // keyed by agent name, as the pipeline refers to them
  memories: MemoryItem[];
}

/** GET /internal/runs/:id/flags: the live truth, read between nodes. */
export interface RunFlags {
  cancelRequested: boolean;
  spentUsd: number; // the API's sum of model_calls
}

export type RunStatus = 'queued' | 'running' | 'waiting_approval' | 'done' | 'failed' | 'cancelled';
export type StepStatus = 'queued' | 'running' | 'waiting_approval' | 'done' | 'failed' | 'skipped';

/** The decision a resume job carries. `choice` is the picked option at a "pick one" gate. */
export interface Decision {
  decision: 'approved' | 'rejected';
  note?: string;
  choice?: string;
}

export type EventType =
  | 'run.status_changed'
  | 'step.started'
  | 'step.finished'
  | 'model.turn'
  | 'tool.called'
  | 'approval.opened'
  | 'approval.decided'
  | 'artifact.created'
  | 'budget.warning'
  | 'run.failed';

/** The run was cancelled. Never retried, never a failure. */
export class CancelledError extends Error {
  constructor() {
    super('Run cancelled');
    this.name = 'CancelledError';
  }
}

/** Retrying cannot help (a bad config, a turn limit). The step fails at once. */
export class FatalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FatalError';
  }
}
