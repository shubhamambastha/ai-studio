import { Controller, Get } from '@nestjs/common';
import { WorkspacesRepository } from './workspaces.repository.js';

@Controller('workspaces')
export class WorkspacesController {
  constructor(private readonly workspaces: WorkspacesRepository) {}

  @Get()
  list() {
    return this.workspaces.list();
  }
}
