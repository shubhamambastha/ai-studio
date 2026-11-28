import { readFileSync } from 'node:fs';

// The model registry is worker/config/models.json, the same file the worker prices calls from.
// In Docker it is mounted read-only at MODELS_PATH.
const DEFAULT_PATH = new URL('../../../worker/config/models.json', import.meta.url);

export class ModelRegistry {
  private readonly pairs: Set<string>;

  constructor(path: URL | string = process.env.MODELS_PATH || DEFAULT_PATH) {
    const { models } = JSON.parse(readFileSync(path, 'utf8')) as { models: { provider: string; model: string }[] };
    this.pairs = new Set(models.map((m) => `${m.provider}/${m.model}`));
  }

  has(provider: string, model: string) {
    return this.pairs.has(`${provider}/${model}`);
  }
}
