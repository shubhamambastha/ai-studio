import type { CreateAgent } from './agents.schema.js';
import { PROVIDER_OPTIONS, TOOLS } from './catalog.js';

export interface Issue {
  field: string; // key in the response's `fields`
  fieldMessage: string;
  code: string;
  message: string;
}

export interface Policy {
  hasModel(provider: string, model: string): boolean;
  isConfigured(provider: string): boolean;
}

type Checked = Pick<CreateAgent, 'provider' | 'model' | 'allowedTools' | 'providerOptions'>;

// The agent rules from docs/api.md that depend on server policy. `touched` limits the checks to what a
// PATCH changes, so an agent can still be disabled after its provider key is removed.
export function checkAgent(agent: Checked, touched: ReadonlySet<string>, policy: Policy): Issue[] {
  const issues: Issue[] = [];
  const touches = (...keys: string[]) => keys.some((k) => touched.has(k));

  if (touches('provider') && !policy.isConfigured(agent.provider)) {
    issues.push({
      field: 'provider', code: 'AGENT_PROVIDER_NOT_CONFIGURED',
      fieldMessage: `No API key is configured for ${agent.provider}`,
      message: `The provider '${agent.provider}' has no API key configured.`,
    });
  }
  if (touches('provider', 'model') && !policy.hasModel(agent.provider, agent.model)) {
    issues.push({
      field: 'model', code: 'AGENT_MODEL_NOT_ALLOWED',
      fieldMessage: `Unknown model for ${agent.provider}: ${agent.model}`,
      message: `The model '${agent.model}' is not in the model registry for '${agent.provider}'.`,
    });
  }
  if (touches('allowedTools')) {
    const unknown = [...new Set(agent.allowedTools.filter((t) => !(TOOLS as readonly string[]).includes(t)))];
    if (unknown.length) {
      issues.push({
        field: 'allowedTools', code: 'AGENT_TOOL_NOT_ALLOWED',
        fieldMessage: `Unknown tool: ${unknown.join(', ')}`,
        message: `The tool${unknown.length > 1 ? 's' : ''} ${unknown.map((t) => `'${t}'`).join(', ')} ${unknown.length > 1 ? 'are' : 'is'} not on the server allowlist.`,
      });
    }
  }
  if (touches('provider', 'providerOptions')) {
    const r = PROVIDER_OPTIONS[agent.provider].safeParse(agent.providerOptions);
    if (!r.success) {
      const detail = r.error.issues.map((i) => i.message).join('; ');
      issues.push({
        field: 'providerOptions', code: 'AGENT_PROVIDER_OPTIONS_INVALID',
        fieldMessage: detail,
        message: `The provider options are not allowed for '${agent.provider}'.`,
      });
    }
  }
  return issues;
}
