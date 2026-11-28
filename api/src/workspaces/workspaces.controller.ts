import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { AgentsRepository } from '../agents/agents.repository.js';
import { UuidPipe } from '../errors/uuid.pipe.js';
import { PipelinesRepository } from '../pipelines/pipelines.repository.js';
import { WorkspacesRepository } from './workspaces.repository.js';

@Controller('workspaces')
export class WorkspacesController {
  constructor(
    private readonly workspaces: WorkspacesRepository,
    private readonly pipelines: PipelinesRepository,
    private readonly agents: AgentsRepository,
  ) {}

  @Get()
  list() {
    return this.workspaces.list();
  }

  @Get(':id')
  async get(@Param('id', UuidPipe) id: string) {
    const workspace = await this.workspaces.get(id);
    if (!workspace) throw new NotFoundException('Workspace not found');
    const [pipelines, agents] = await Promise.all([this.pipelines.list(id), this.agents.list({ workspaceId: id, enabledOnly: true })]);
    return { ...workspace, pipelines, agents };
  }
}
