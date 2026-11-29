// Run: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groupByStep } from './group.js';

test('calls go under their step, and run-level calls are kept apart', () => {
  const steps = [{ id: 's1' }, { id: 's2' }, { id: 's3' }];
  const models = [{ id: 'm1', stepId: 's1' }, { id: 'm2', stepId: 's1' }, { id: 'm3', stepId: 's2' }, { id: 'm4', stepId: null }];
  const tools = [{ id: 't1', stepId: 's2' }];
  const { executions, unassigned } = groupByStep(steps, models, tools);
  assert.deepEqual(executions.map((e) => [e.id, e.modelCalls.length, e.toolCalls.length]), [['s1', 2, 0], ['s2', 1, 1], ['s3', 0, 0]]);
  assert.deepEqual(unassigned.modelCalls.map((c) => c.id), ['m4']);
  assert.deepEqual(unassigned.toolCalls, []);
});
