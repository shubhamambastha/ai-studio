import { z } from 'zod';
import { OUTPUT_SCHEMAS } from '../agents/catalog.js';

// What the owner builds in the app: the start form's fields, and the agents in order. compile.ts turns it into a run's graph.
export const INPUT_KINDS = ['text', 'textarea', 'number', 'list', 'artifact'] as const;

const input = z
  .strictObject({
    label: z.string().trim().min(1, 'Give this field a name').max(60),
    kind: z.enum(INPUT_KINDS),
    required: z.boolean().default(true),
    artifactKind: z.enum([...OUTPUT_SCHEMAS, 'text']).optional(),
  })
  .refine((i) => i.kind !== 'artifact' || i.artifactKind, { path: ['artifactKind'], message: 'Pick what kind of artifact' });

const step = z.strictObject({
  agent: z.string().min(1).max(80), // by name, as every pipeline refers to its agents
  approve: z.boolean().default(false),
});

const body = {
  title: z.string().trim().min(1, 'Name is required').max(80),
  description: z.string().trim().max(500).default(''),
  inputs: z.array(input).min(1, 'Add at least one field').max(10),
  steps: z.array(step).min(1, 'Add at least one step').max(12),
};

export const createPipelineSchema = z.strictObject({ workspaceId: z.uuid(), ...body });
export const updatePipelineSchema = z.strictObject(body); // a pipeline stays in its workspace

export type UpdatePipeline = z.infer<typeof updatePipelineSchema>;
export type CreatePipeline = z.infer<typeof createPipelineSchema>;
export type PipelineStep = z.infer<typeof step>;
