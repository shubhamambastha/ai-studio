import { ArgumentsHost, BadRequestException, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';

// Every error leaves the API as { error, code, message, fields? } (docs/api.md).
// `error` is the category for the HTTP status, `code` is specific and defaults to the category.
const CATEGORY: Record<number, string> = {
  400: 'validation_failed', 401: 'unauthorized', 403: 'forbidden', 404: 'not_found', 409: 'conflict',
  422: 'unprocessable', 429: 'too_many_requests', 503: 'service_unavailable',
};

type Issue = { message: string; path?: readonly (PropertyKey | { key: PropertyKey })[] };

// One message per field. Nested paths are dotted: "allowedTools.1". A problem with the body itself is keyed "body".
export function fieldsFromIssues(issues: readonly Issue[]) {
  const fields: Record<string, string> = {};
  for (const { message, path = [] } of issues) {
    const key = path.map((s) => String(typeof s === 'object' ? s.key : s)).join('.') || 'body';
    fields[key] ??= message;
  }
  return fields;
}

// Use as the validation pipe's exceptionFactory. Services use it too, for rules the schema can't see.
export const validationFailed = (issues: readonly Issue[], code = 'VALIDATION_FAILED', message = 'The request is not valid.') =>
  new BadRequestException({ code, message, fields: fieldsFromIssues(issues) });

export function toErrorResponse(err: unknown, correlationId: string = randomUUID()): { status: number; body: Record<string, unknown> } {
  let status = 500;
  let detail: { code?: unknown; message?: unknown; fields?: unknown } | undefined;

  if (err instanceof HttpException) {
    status = err.getStatus();
    const res = err.getResponse();
    detail = typeof res === 'object' ? res : { message: res };
  } else if (typeof (err as { status?: unknown })?.status === 'number' && (err as { expose?: boolean }).expose) {
    // Errors from the body parser, for example malformed JSON.
    status = (err as { status: number }).status;
    detail = { message: (err as Error).message };
  }

  const pg = (err as { code?: unknown })?.code;
  if (!detail && pg === '23503') {
    // A foreign key points at a row that doesn't exist, for example a bad stepId from a client.
    status = 400;
    detail = { code: 'REFERENCE_NOT_FOUND', message: 'A referenced record does not exist.' };
  } else if (!detail && pg === '22P02') {
    status = 400;
    detail = { message: 'A value has the wrong format.' };
  }

  if (!detail) {
    return { status, body: { error: 'internal_error', code: 'INTERNAL_ERROR', message: 'Unexpected error.', correlationId } };
  }
  const error = CATEGORY[status] ?? (status >= 500 ? 'internal_error' : 'error');
  const message = Array.isArray(detail.message) ? detail.message.join('; ') : String(detail.message ?? error);
  return {
    status,
    body: {
      error,
      code: detail.code ?? error.toUpperCase(),
      message,
      ...(detail.fields ? { fields: detail.fields } : {}),
      ...(status >= 500 ? { correlationId } : {}),
    },
  };
}

@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly log = new Logger('Errors');

  catch(err: unknown, host: ArgumentsHost) {
    const { status, body } = toErrorResponse(err);
    // Log the stack and the correlation ID, never the request body: it may hold secrets.
    if (status >= 500) this.log.error(`${body.correlationId} ${err instanceof Error ? err.stack : String(err)}`);
    host.switchToHttp().getResponse<Response>().status(status).json(body);
  }
}
