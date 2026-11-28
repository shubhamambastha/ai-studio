// Which runs and steps the owner can still act on (docs/api.md: 409 for a finished run, 422 for a step that can't be retried).
export const ACTIVE = ['queued', 'running', 'waiting_approval'] as const;

export const canCancel = (runStatus: string) => (ACTIVE as readonly string[]).includes(runStatus);

/**
 * Only the step a failed run stopped at can be retried. The worker restarts from the checkpoint just before it,
 * so an earlier step has nothing to retry, and a step that already ran again is no longer failed.
 */
export function whyNotRetryable(run: { status: string }, step: { status: string; position: number }, lastPosition: number) {
  if (run.status !== 'failed') return `The run is ${run.status}. Only a failed run can retry a step.`;
  if (step.status !== 'failed') return `The step is ${step.status}. Only a failed step can be retried.`;
  if (step.position !== lastPosition) return 'Only the step the run stopped at can be retried.';
  return null;
}
