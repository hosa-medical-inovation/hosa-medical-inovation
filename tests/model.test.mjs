import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SESSION_MS, newSession, logSqueeze, finishSession, summarize, emptyGroups,
  mergeGroups, comfortAverage, validSnapshot, cleanSnapshot, readStore, careTeamNote,
  isCrossSourceDuplicate
} from '../app/model.mjs';

const id = '12345678-1234-4234-8234-123456789abc';
const snapshot = () => ({ version: 1, batchId: id, groups: emptyGroups() });

test('sessions require a group and log ordered events during the time limit', () => {
  assert.throws(() => newSession('other'));
  let s = newSession('A');
  s = logSqueeze(s, 100.9);
  s = logSqueeze(s, 200);
  assert.deepEqual(s.squeezes, [100, 200]);
  for (const time of [-1, NaN, 150, SESSION_MS]) assert.throws(() => logSqueeze(s, time));
});

test('finish keeps anonymous events and optional comfort, with a capped duration', () => {
  const s = logSqueeze(newSession('B'), 400);
  assert.deepEqual(finishSession(s, 70_000, 4), {
    group: 'B', durationMs: SESSION_MS, squeezes: [400], comfort: 4
  });
  assert.equal(finishSession(s, 500).comfort, null);
  assert.throws(() => finishSession(s, 399, 3));
  for (const score of [0, 6, 1.5, '3']) assert.throws(() => finishSession(s, 500, score));
});

test('quick pad and manual events for the same squeeze are marked as one', () => {
  const last = { source: 'pad', elapsedMs: 1000 };
  assert.equal(isCrossSourceDuplicate(last, 'manual', 1500), true);
  assert.equal(isCrossSourceDuplicate(last, 'manual', 1799), true);
  assert.equal(isCrossSourceDuplicate(last, 'manual', 1800), false);
  assert.equal(isCrossSourceDuplicate(last, 'pad', 1100), false);
  assert.equal(isCrossSourceDuplicate(null, 'manual', 1000), false);
});

test('care-team note reports only simulation observations and avoids treatment advice', () => {
  const record = finishSession(logSqueeze(newSession('B'), 400), 42_600, 4);
  const note = careTeamNote(record);
  assert.match(note, /FistFree classroom simulation record/);
  assert.match(note, /Group: B \(pad \+ app\)/);
  assert.match(note, /Practice time: 43 seconds/);
  assert.match(note, /Observed squeezes: 1/);
  assert.match(note, /Comfort score: 4 of 5/);
  assert.match(note, /not a blood test or medical device/);
  assert.match(note, /does not measure potassium/);
  assert.match(note, /A care team can review this record/);
  assert.doesNotMatch(note, /Better blood test|Ask your care team|potassium test should be repeated|repeat the test/i);
  assert.match(careTeamNote(finishSession(newSession('A'), 1000)), /Comfort score: Not rated/);
  assert.throws(() => careTeamNote({ group: 'B' }));
});

test('summaries count tests, events and ratings separately by group', () => {
  const records = [
    finishSession(logSqueeze(newSession('A'), 20), 100, 2),
    finishSession(newSession('A'), 100, null),
    finishSession(logSqueeze(newSession('B'), 50), 100, 4)
  ];
  const groups = summarize(records);
  assert.deepEqual(groups.A, { tests: 2, squeezes: 1, comfortCount: 1, comfortSum: 2 });
  assert.equal(comfortAverage(groups.B), 4);
  assert.equal(comfortAverage(emptyGroups().A), null);
  assert.equal(mergeGroups(groups, groups).A.tests, 4);
});

test('summary files accept only consistent bounded numeric totals', () => {
  const s = snapshot();
  s.groups.A = { tests: 2, squeezes: 3, comfortCount: 1, comfortSum: 5 };
  assert.equal(validSnapshot(s), true);
  assert.deepEqual(cleanSnapshot({ ...s, extra: 'ignored' }), s);
  for (const patch of [
    { tests: -1 }, { squeezes: 1001 }, { comfortCount: 3 },
    { comfortSum: 6 }, { tests: '2' }, { comfortSum: NaN }
  ]) {
    const bad = { ...s, groups: { ...s.groups, A: { ...s.groups.A, ...patch } } };
    assert.equal(validSnapshot(bad), false);
    assert.throws(() => cleanSnapshot(bad));
  }
});

test('stored data is validated and duplicate or self imports are rejected', () => {
  const store = { version: 1, batchId: id, records: [], imports: [] };
  assert.deepEqual(readStore(store), store);
  assert.throws(() => readStore({ ...store, records: [{ group: 'A' }] }));
  assert.throws(() => readStore({ ...store, imports: [snapshot()] }));
  const other = { ...snapshot(), batchId: 'aaaaaaaa-1234-4234-8234-123456789abc' };
  assert.throws(() => readStore({ ...store, imports: [other, other] }));
  assert.deepEqual(readStore({ ...store, imports: [other] }).imports, [other]);
});
