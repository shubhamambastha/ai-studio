import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { config } from '../config.js';
import { AgentsRepository } from './agents.repository.js';
import type { CreateAgent, UpdateAgent } from './agents.schema.js';
import { ModelRegistry } from './registry.js';
import { checkAgent, type Issue, type Policy } from './rules.js';

// One failure keeps its specific code and message. Several fall back to the general code.
function fail(issues: Issue[]): never {
  const codes = new Set(issues.map((i) => i.code));
  throw new BadRequestException({
    code: codes.size === 1 ? [...codes][0] : 'VALIDATION_FAILED',
    message: issues.length === 1 ? issues[0].message : 'The agent configuration is not valid.',
    fields: Object.fromEntries(issues.map((i) => [i.field, i.fieldMessage])),
  });
}

@Injectable()
export class AgentsService {
  private readonly registry = new ModelRegistry(); // read at startup: a missing models.json stops the API
  private readonly policy: Policy = {
    hasModel: (p, m) => this.registry.has(p, m),
    isConfigured: (p) => config.configuredProviders.has(p),
  };

  constructor(private readonly agents: AgentsRepository) {}

  async create(body: CreateAgent) {
    if (!(await this.agents.workspaceExists(body.workspaceId))) {
      fail([{ field: 'workspaceId', code: 'WORKSPACE_NOT_FOUND', fieldMessage: 'No such workspace', message: 'The workspace does not exist.' }]);
    }
    const issues = checkAgent(body, new Set(Object.keys(body)), this.policy);
    if (issues.length) fail(issues);
    await this.assertNameFree(body.workspaceId, body.name);
    return this.agents.insert(body);
  }

  async update(id: string, patch: UpdateAgent) {
    const current = await this.agents.get(id);
    if (!current) throw new NotFoundException('Agent not found');
    const issues = checkAgent({ ...current, ...patch }, new Set(Object.keys(patch)), this.policy);
    if (issues.length) fail(issues);
    if (patch.name !== undefined) await this.assertNameFree(current.workspaceId, patch.name, id);
    return this.agents.update(id, patch);
  }

  private async assertNameFree(workspaceId: string, name: string, exceptId?: string) {
    if (await this.agents.nameTaken(workspaceId, name, exceptId)) {
      throw new ConflictException({ code: 'AGENT_NAME_TAKEN', message: `An agent named '${name}' already exists in this workspace.` });
    }
  }
}
