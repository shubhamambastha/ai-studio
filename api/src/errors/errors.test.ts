// Run: npm test
import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { z } from 'zod';
import { fieldsFromIssues, toErrorResponse, validationFailed } from './errors.js';

test('validation errors list one message per field, with dotted paths', () => {
  const schema = z.object({ name: z.string(), allowedTools: z.array(z.string()) });
  const bad = schema['~standard'].validate({ allowedTools: ['a', 2] }) as { issues: never[] };
  assert.deepEqual(Object.keys(fieldsFromIssues(bad.issues)).sort(), ['allowedTools.1', 'name']);
  assert.deepEqual(Object.keys(fieldsFromIssues([{ message: 'x' }])), ['body']);

  const { status, body } = toErrorResponse(validationFailed(bad.issues));
  assert.equal(status, 400);
  assert.equal(body.error, 'validation_failed');
  assert.equal(body.code, 'VALIDATION_FAILED');
  assert.ok(body.fields);
});

test('HTTP errors keep their status and get a category and code', () => {
  assert.deepEqual(toErrorResponse(new UnauthorizedException()).body, { error: 'unauthorized', code: 'UNAUTHORIZED', message: 'Unauthorized' });
  assert.equal(toErrorResponse(new NotFoundException()).status, 404);
});

test('unexpected errors never leak their message', () => {
  const { status, body } = toErrorResponse(new Error('password=hunter2 in connection string'), 'cid-1');
  assert.equal(status, 500);
  assert.equal(JSON.stringify(body).includes('hunter2'), false);
  assert.equal(body.correlationId, 'cid-1');
});
