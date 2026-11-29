import { Module } from '@nestjs/common';
import { ExternalActionsService } from './external-actions.service.js';
import { N8nService } from './n8n.service.js';

// Used by the approval flow and the worker's external-action queue (parts 2 and 4).
@Module({ providers: [ExternalActionsService, N8nService], exports: [N8nService, ExternalActionsService] })
export class N8nModule {}
