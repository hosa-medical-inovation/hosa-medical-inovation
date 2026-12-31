export const SESSION_MS = 60_000;
export const LOG_DEDUPE_MS = 800;
export const GROUPS = ['A', 'B'];
const MAX_EVENTS = 500;
const MAX_TESTS = 100_000;

export function newSession(group) {
  if (!GROUPS.includes(group)) throw new Error('Choose a test group first.');
  return { group, squeezes: [] };
}

export function logSqueeze(session, elapsedMs) {
  if (!session || !Number.isFinite(elapsedMs) || elapsedMs < 0 || elapsedMs >= SESSION_MS) {
    throw new Error('A squeeze can only be logged during a session.');
  }
  if (session.squeezes.length >= MAX_EVENTS) throw new Error('The event limit has been reached.');
  const offset = Math.floor(elapsedMs);
  if (offset < (session.squeezes.at(-1) ?? 0)) throw new Error('Event times must be in order.');
  return { ...session, squeezes: [...session.squeezes, offset] };
}

export function finishSession(session, elapsedMs, comfort = null) {
  if (!session || !GROUPS.includes(session.group) || !Number.isFinite(elapsedMs)) {
    throw new Error('No valid session to save.');
  }
  const durationMs = Math.min(SESSION_MS, Math.max(0, Math.floor(elapsedMs)));
  if (session.squeezes.some(t => t > durationMs) || !validComfort(comfort)) {
    throw new Error('Check the session duration and comfort score.');
  }
  return { group: session.group, durationMs, squeezes: [...session.squeezes], comfort };
}

function validComfort(value) {
  return value === null || (Number.isInteger(value) && value >= 1 && value <= 5);
}

export function isCrossSourceDuplicate(last, source, elapsedMs) {
  return Boolean(last && last.source !== source && Math.abs(elapsedMs - last.elapsedMs) < LOG_DEDUPE_MS);
}

export function careTeamNote(record) {
  if (!validRecord(record)) throw new Error('No valid saved session to describe.');
  const seconds = Math.round(record.durationMs / 1000);
  const group = record.group === 'B' ? 'B (pad + app)' : 'A (talk only)';
  const comfort = record.comfort === null ? 'Not rated' : record.comfort + ' of 5';
  return [
    'FistFree classroom simulation record',
    'Group: ' + group,
    'Practice time: ' + seconds + ' seconds',
    'Observed squeezes: ' + record.squeezes.length,
    'Comfort score: ' + comfort,
    'This is a school simulation, not a blood test or medical device. It does not measure potassium or decide if a test should be repeated. A care team can review this record.'
  ].join('\n');
}

export function emptyGroups() {
  return Object.fromEntries(GROUPS.map(g => [g, { tests: 0, squeezes: 0, comfortCount: 0, comfortSum: 0 }]));
}

export function summarize(records) {
  const groups = emptyGroups();
  for (const record of records) {
    if (!validRecord(record)) throw new Error('A saved session could not be read.');
    const group = groups[record.group];
    group.tests++;
    group.squeezes += record.squeezes.length;
    if (record.comfort !== null) {
      group.comfortCount++;
      group.comfortSum += record.comfort;
    }
  }
  return groups;
}

function validRecord(r) {
  return r && GROUPS.includes(r.group) && Number.isInteger(r.durationMs) &&
    r.durationMs >= 0 && r.durationMs <= SESSION_MS && validComfort(r.comfort) &&
    Array.isArray(r.squeezes) && r.squeezes.length <= MAX_EVENTS &&
    r.squeezes.every((t, i, a) => Number.isInteger(t) && t >= 0 && t <= r.durationMs &&
      t < SESSION_MS && (i === 0 || t >= a[i - 1]));
}

export function validSnapshot(s) {
  if (!s || s.version !== 1 || typeof s.batchId !== 'string' ||
      !/^[a-f0-9-]{36}$/i.test(s.batchId) || !s.groups) return false;
  return GROUPS.every(g => {
    const x = s.groups[g];
    if (!x || !['tests', 'squeezes', 'comfortCount', 'comfortSum'].every(k =>
      Number.isSafeInteger(x[k]) && x[k] >= 0)) return false;
    return x.tests <= MAX_TESTS && x.squeezes <= x.tests * MAX_EVENTS &&
      x.comfortCount <= x.tests && x.comfortSum >= x.comfortCount &&
      x.comfortSum <= x.comfortCount * 5;
  });
}

export function cleanSnapshot(s) {
  if (!validSnapshot(s)) throw new Error('Choose a valid FistFree summary file.');
  const groups = emptyGroups();
  for (const g of GROUPS) for (const k of Object.keys(groups[g])) groups[g][k] = s.groups[g][k];
  return { version: 1, batchId: s.batchId.toLowerCase(), groups };
}

export function mergeGroups(...summaries) {
  const total = emptyGroups();
  for (const summary of summaries) {
    for (const g of GROUPS) for (const k of Object.keys(total[g])) total[g][k] += summary[g][k];
  }
  return total;
}

export function comfortAverage(group) {
  return group.comfortCount ? group.comfortSum / group.comfortCount : null;
}

export function readStore(value) {
  if (!value || value.version !== 1 || typeof value.batchId !== 'string' ||
      !/^[a-f0-9-]{36}$/i.test(value.batchId) || !Array.isArray(value.records) ||
      !value.records.every(validRecord) || !Array.isArray(value.imports)) {
    throw new Error('Saved data could not be read. Keep this browser data and try again.');
  }
  const imports = value.imports.map(cleanSnapshot);
  if (new Set(imports.map(s => s.batchId)).size !== imports.length ||
      imports.some(s => s.batchId === value.batchId.toLowerCase())) {
    throw new Error('Saved summaries could not be read.');
  }
  return {
    version: 1, batchId: value.batchId.toLowerCase(),
    records: value.records.map(r => ({ group: r.group, durationMs: r.durationMs, squeezes: [...r.squeezes], comfort: r.comfort })),
    imports
  };
}
