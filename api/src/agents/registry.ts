import { readFileSync } from 'node:fs';

// The model registry is worker/config/models.json, the same file the worker prices calls from.
// In Docker it is mounted read-only at MODELS_PATH.
const DEFAULT_PATH = new URL('../../../worker/config/models.json', import.meta.url);

export interface ModelEntry { provider: string; model: string; inputPerMTok: number; outputPerMTok: number; contextTokens: number | null }

export class ModelRegistry {
  private readonly models: ModelEntry[];

  constructor(path: URL | string = process.env.MODELS_PATH || DEFAULT_PATH) {
    this.models = (JSON.parse(readFileSync(path, 'utf8')) as { models: ModelEntry[] }).models;
  }

  has(provider: string, model: string) {
    return this.models.some((m) => m.provider === provider && m.model === model);
  }

  list(provider: string) {
    return this.models.filter((m) => m.provider === provider);
  }
}
