import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AgentsRepository } from '../agents/agents.repository.js';
import { validationFailed } from '../errors/errors.js';
import { agentIssues, compile, slug } from './compile.js';
import { PipelinesRepository } from './pipelines.repository.js';
import type { CreatePipeline, UpdatePipeline } from './pipelines.schema.js';

@Injectable()
export class PipelinesService {
  constructor(
    private readonly pipelines: PipelinesRepository,
    private readonly agents: AgentsRepository,
  ) {}

  async create({ workspaceId, ...body }: CreatePipeline) {
    if (!(await this.agents.workspaceExists(workspaceId))) throw validationFailed([{ path: ['workspaceId'], message: 'No such workspace' }]);
    const definition = await this.definition(workspaceId, body);
    const name = `custom.${slug(body.title) || randomUUID().slice(0, 8)}`;
    const created = await this.pipelines.create(workspaceId, name, definition);
    if (!created) throw new ConflictException({ code: 'PIPELINE_NAME_TAKEN', message: 'A pipeline with this name already exists in this workspace.' });
    return created;
  }

  /** Saves a new version. Runs keep pointing at the version they started with. */
  async update(id: string, body: UpdatePipeline) {
    const current = await this.pipelines.get(id);
    if (!current) throw new NotFoundException('Pipeline not found');
    if (!current.steps) throw new ConflictException({ code: 'PIPELINE_BUILT_IN', message: 'A built-in pipeline can’t be edited.' });
    const saved = await this.pipelines.addVersion(current, await this.definition(current.workspaceId, body));
    if (!saved) throw new ConflictException({ code: 'PIPELINE_CHANGED', message: 'This pipeline was changed since you opened it. Open it again to edit the latest version.' });
    return saved;
  }

  private async definition(workspaceId: string, body: UpdatePipeline) {
    const compiled = compile(body);
    const issues = [...(compiled.ok ? [] : compiled.issues), ...agentIssues(body.steps, await this.agents.snapshot(workspaceId))];
    if (!compiled.ok || issues.length) throw validationFailed(issues, 'PIPELINE_INVALID', 'The pipeline is not valid.');
    // The compiled items are saved, not rebuilt per run, so a paused run always resumes on the graph it started with.
    return { ...body, inputSchema: compiled.inputSchema, items: compiled.items };
  }
}
