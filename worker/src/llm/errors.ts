import { LlmError, type ErrorClass } from './types.js';

/** Provider SDK errors carry an HTTP status; network and abort errors carry a name or code. */
export function classify(e: unknown): ErrorClass {
  if (e instanceof LlmError) return e.errorClass;
  const err = e as { status?: number; statusCode?: number; response?: { status?: number }; name?: string; code?: string; message?: string };
  const status = err?.status ?? err?.statusCode ?? err?.response?.status;
  if (/timeout|abort/i.test(err?.name ?? '') || err?.code === 'ETIMEDOUT') return 'timeout';
  if (status === 429) return 'rate_limit';
  if (status === 529 || status === 503) return 'overloaded';
  if (status === 401 || status === 403) return 'auth';
  if (status && [400, 404, 413, 422].includes(status)) return 'invalid_request';
  if (status && status >= 500) return 'server_error';
  const msg = err?.message ?? '';
  if (/overloaded/i.test(msg)) return 'overloaded';
  if (/rate.?limit/i.test(msg)) return 'rate_limit';
  if (/length limit was reached/i.test(msg)) return 'invalid_output'; // the OpenAI SDK's parse, cut off at max tokens
  return 'other';
}

// Auth and invalid-request errors never retry. Timeouts don't either: the caller chose the limit.
export const RETRYABLE = new Set<ErrorClass>(['rate_limit', 'overloaded', 'server_error']);

export const MAX_ATTEMPTS = 3;

/** Exponential backoff with full jitter: random in [0, 500ms * 2^(attempt-1)]. */
export function backoffMs(attempt: number, rand: () => number = Math.random): number {
  return Math.floor(rand() * 500 * 2 ** (attempt - 1));
}
