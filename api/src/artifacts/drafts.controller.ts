import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { UuidPipe } from '../errors/uuid.pipe.js';
import { ArtifactsRepository } from './artifacts.repository.js';
import { markDraftSchema, type MarkDraft } from './drafts.js';

@Controller('drafts')
export class DraftsController {
  constructor(private readonly artifacts: ArtifactsRepository) {}

  @Get()
  list() {
    return this.artifacts.drafts();
  }

  /** The app never publishes. This records that the owner did, or takes that back. */
  @Patch(':artifactId')
  mark(@Param('artifactId', UuidPipe) id: string, @Body({ schema: markDraftSchema }) body: MarkDraft) {
    return this.artifacts.markDraft(id, body);
  }
}
