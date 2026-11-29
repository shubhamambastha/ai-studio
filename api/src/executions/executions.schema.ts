import { z } from 'zod';

const runId = z.uuid({ error: 'runId is required' });

// A run's history is bounded by the run, so these take a run and nothing else.
export const byRunQuery = z.object({ runId });
