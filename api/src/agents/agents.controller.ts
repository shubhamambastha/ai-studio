import { Body, Controller, Get, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common';
import { UuidPipe } from '../errors/uuid.pipe.js';
import { AgentsRepository } from './agents.repository.js';
import { createAgentSchema, listAgentsQuery, updateAgentSchema, type CreateAgent, type UpdateAgent } from './agents.schema.js';
import { AgentsService } from './agents.service.js';

@Controller('agents')
export class AgentsController {
  constructor(
    private readonly agents: AgentsRepository,
    private readonly service: AgentsService,
  ) {}

  @Get()
  list(@Query({ schema: listAgentsQuery }) query: { workspaceId?: string }) {
    return this.agents.list(query);
  }

  @Post()
  create(@Body({ schema: createAgentSchema }) body: CreateAgent) {
    return this.service.create(body);
  }

  @Get(':id')
  async get(@Param('id', UuidPipe) id: string) {
    const agent = await this.agents.get(id);
    if (!agent) throw new NotFoundException('Agent not found');
    return agent;
  }

  @Patch(':id')
  update(@Param('id', UuidPipe) id: string, @Body({ schema: updateAgentSchema }) body: UpdateAgent) {
    return this.service.update(id, body);
  }
}
