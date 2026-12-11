import test from 'node:test';
import assert from 'node:assert/strict';
import { valueAt, simulate } from '../scripts/drift.mjs';

const issue = {
  key: 'X-1',
  fields: { created: '2026-01-01T00:00:00Z', assignee: { name: 'carol' }, resolutiondate: '2026-03-01T00:00:00Z' },
  changelog: { histories: [
    { created: '2026-01-02T00:00:00Z', items: [{ field: 'assignee', from: null, to: 'alice' }] },
    { created: '2026-02-01T00:00:00Z', items: [{ field: 'assignee', from: 'alice', to: 'carol' }] },
    { created: '2026-03-01T00:00:00Z', items: [{ field: 'resolution', from: null, to: '1' }] },
  ] },
};

test('valueAt walks the changelog back from the current value', () => {
  const h = issue.changelog.histories;
  assert.equal(valueAt('carol', h, 'assignee', new Date('2026-01-01T12:00:00Z')), null);
  assert.equal(valueAt('carol', h, 'assignee', new Date('2026-01-15T00:00:00Z')), 'alice');
  assert.equal(valueAt('carol', h, 'assignee', new Date('2026-02-15T00:00:00Z')), 'carol');
});

test('a reminder that spans the handover would reach the old assignee if the name were frozen', () => {
  const r = simulate(issue, new Date('2026-01-25T09:00:00Z'), 7);
  assert.deepEqual([r.atSet, r.atDue, r.fixedNameWrong, r.doneBeforeDue], ['alice', 'carol', true, false]);
});

test('same owner at both ends is not counted; resolved before due is', () => {
  const r = simulate(issue, new Date('2026-02-25T09:00:00Z'), 7);
  assert.deepEqual([r.fixedNameWrong, r.doneBeforeDue], [false, true]);
});

test('no simulated reminder on an unassigned, not yet created or already resolved issue', () => {
  assert.equal(simulate(issue, new Date('2026-01-01T12:00:00Z'), 7), null);
  assert.equal(simulate(issue, new Date('2025-12-01T00:00:00Z'), 7), null);
  assert.equal(simulate(issue, new Date('2026-03-05T00:00:00Z'), 7), null);
});
