import {
  SESSION_MS, GROUPS, newSession, logSqueeze, finishSession, summarize,
  emptyGroups, mergeGroups, comfortAverage, readStore, cleanSnapshot, careTeamNote,
  isCrossSourceDuplicate
} from './model.mjs';
import { createPadReceiver } from './pad.mjs';

const $ = id => document.getElementById(id);
const KEY = 'fistfree-classroom-v1';
let store = null;
let session = null;
let started = 0;
let endedAt = 0;
let interval = null;
let mode = 'ready';
let audioContext;
let offlineReady = false;
let pad = null;
let lastNote = '';
let lastLog = null;

function notice(message, error = false) {
  $('notice').textContent = message;
  $('notice').classList.toggle('error', error);
  $('notice').hidden = !message;
}

function makeBatchId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

function persist(next) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
    store = next;
    return true;
  } catch {
    notice('Could not save on this phone. Check available browser storage and try again. Your current draw is still on screen.', true);
    return false;
  }
}

try {
  const raw = localStorage.getItem(KEY);
  store = raw === null
    ? { version: 1, batchId: makeBatchId(), records: [], imports: [] }
    : readStore(JSON.parse(raw));
  // Establish the batch ID before any export, even if there are no tests yet.
  if (raw === null && !persist(store)) store = null;
} catch {
  store = null;
  notice('Saved data could not be read. Existing browser data has been left untouched. Try another browser or restore the original data before saving.', true);
}

function text(id, value) {
  const el = $(id);
  if (el.textContent !== String(value)) el.textContent = value;
}

function renderPad() {
  const state = pad.state;
  const badge = $('pad-badge');
  badge.classList.toggle('connected', state === 'connected');
  text('pad-badge', state === 'connected' ? 'Connected' : state === 'connecting' ? 'Connecting' : state === 'unsupported' ? 'Unavailable' : 'Not connected');
  const connect = $('pad-connect');
  const disconnect = $('pad-disconnect');
  if (state === 'unsupported') {
    text('pad-status', 'Pad input is not available in this browser. Manual taps still work.');
    connect.hidden = true;
    connect.disabled = false;
    text('pad-connect', 'Connect pad');
    disconnect.hidden = true;
    text('pad-help', 'Pad input needs Web Bluetooth: Chrome or Edge on Android or a computer. Manual taps still work on any browser.');
  } else if (state === 'connecting') {
    text('pad-status', 'Looking for a FistFree pad...');
    connect.hidden = false;
    connect.disabled = true;
    text('pad-connect', 'Connecting...');
    disconnect.hidden = true;
    text('pad-help', 'Turn on the pad, wait for its green light, then choose FistFree Pad in the browser list.');
  } else if (state === 'connected') {
    text('pad-status', 'Connected to ' + (pad.deviceName || 'FistFree Pad') + '. Pad squeezes log automatically in Group B.');
    connect.hidden = true;
    connect.disabled = false;
    text('pad-connect', 'Connect pad');
    disconnect.hidden = false;
    text('pad-help', 'The pad logs one squeeze each time its light turns red. Use Log squeeze only if the pad misses one.');
  } else {
    text('pad-status', 'Pad not connected. You can still tap Log squeeze.');
    connect.hidden = false;
    connect.disabled = false;
    text('pad-connect', 'Connect pad');
    disconnect.hidden = true;
    text('pad-help', 'Turn on the pad, wait for its green light, then press Connect pad. Manual taps still work.');
  }
}

function chart(container, values, max, format) {
  container.replaceChildren();
  GROUPS.forEach((g, i) => {
    const row = document.createElement('div');
    row.className = 'chart-row';
    const label = document.createElement('span');
    label.textContent = 'Group ' + g;
    const track = document.createElement('div');
    track.className = 'bar-track';
    track.setAttribute('aria-hidden', 'true');
    const bar = document.createElement('div');
    bar.className = 'bar';
    bar.style.width = (values[i] === null ? 0 : 100 * values[i] / max) + '%';
    track.append(bar);
    const value = document.createElement('span');
    value.className = 'chart-value';
    value.textContent = format(values[i]);
    row.append(label, track, value);
    container.append(row);
  });
}

function renderResults() {
  const groups = store
    ? mergeGroups(summarize(store.records), ...store.imports.map(s => s.groups))
    : emptyGroups();
  const tests = groups.A.tests + groups.B.tests;
  text('total-tests', tests);
  text('total-squeezes', groups.A.squeezes + groups.B.squeezes);
  $('empty').hidden = tests > 0 || !store;
  const squeezes = GROUPS.map(g => groups[g].squeezes);
  chart($('squeeze-chart'), squeezes, Math.max(1, ...squeezes), String);
  chart($('comfort-chart'), GROUPS.map(g => comfortAverage(groups[g])), 5,
    v => v === null ? 'No rating' : v.toFixed(1) + ' / 5');
  $('rows').replaceChildren();
  for (const g of GROUPS) {
    const row = document.createElement('tr');
    const heading = document.createElement('th');
    heading.scope = 'row';
    heading.textContent = 'Group ' + g;
    row.append(heading);
    for (const value of [groups[g].tests, groups[g].squeezes, groups[g].comfortCount]) {
      const cell = document.createElement('td');
      cell.textContent = value;
      row.append(cell);
    }
    $('rows').append(row);
  }
  $('export').disabled = !store || !store.records.length;
  $('import').disabled = !store || mode !== 'ready';
}

function updateClock(ms) {
  const seconds = Math.floor(ms / 1000);
  text('timer', String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0'));
  $('time-fill').style.width = (100 * ms / SESSION_MS) + '%';
}

function renderSession() {
  const running = mode === 'running';
  const review = mode === 'review';
  $('group-field').disabled = mode !== 'ready';
  $('start').hidden = mode !== 'ready';
  $('start').disabled = !store;
  $('log').hidden = !running;
  $('undo').hidden = !running;
  $('undo').disabled = !session?.squeezes.length;
  $('end').hidden = !running;
  $('review').hidden = !review;
  $('export').disabled = !store || !store.records.length;
  $('import').disabled = !store || mode !== 'ready';
  text('phase', running ? 'In progress' : review ? 'Review' : 'Ready');
  text('count', session?.squeezes.length ?? 0);
  const padConnected = pad?.state === 'connected';
  const help = !running ? (review
    ? 'Draw ended. Add an optional comfort rating, then save or discard.'
    : 'Choose a group and start. Use a no-needle simulation only.') : session?.group === 'A' && padConnected
    ? 'Group A is talk only. Pad squeezes are ignored during this draw. The draw ends at 60 seconds or when you tap End draw.'
    : session?.group === 'B' && padConnected
      ? 'Pad connected. Each squeeze logs when the pad light turns red. Use Log squeeze only if the pad misses one. The draw ends at 60 seconds or when you tap End draw.'
      : 'Tap once for each observed squeeze, or connect the pad in Group B. The draw ends at 60 seconds or when you tap End draw.';
  text('session-help', help);
}

function elapsed() {
  return Math.max(0, Math.floor(performance.now() - started));
}

function logObserved(ms, source) {
  if (lastLog && lastLog.session === session && isCrossSourceDuplicate(lastLog, source, ms)) {
    notice('That squeeze is already logged. Only log again for a new squeeze.', true);
    return false;
  }
  session = logSqueeze(session, ms);
  lastLog = { session, source, elapsedMs: ms };
  return true;
}

function endDraw() {
  if (mode !== 'running') return;
  endedAt = Math.min(SESSION_MS, elapsed());
  clearInterval(interval);
  interval = null;
  mode = 'review';
  updateClock(endedAt);
  document.querySelectorAll('[name="comfort"]').forEach(el => { el.checked = false; });
  renderSession();
  $('review').querySelector('input').focus();
}

function tick() {
  if (mode !== 'running') return;
  const ms = elapsed();
  if (ms >= SESSION_MS) endDraw();
  else updateClock(ms);
}

$('start').addEventListener('click', () => {
  if (!store || mode !== 'ready') return;
  const group = document.querySelector('[name="group"]:checked')?.value;
  try {
    session = newSession(group);
  } catch (error) {
    notice(error.message, true);
    return;
  }
  notice('');
  lastLog = null;
  mode = 'running';
  started = performance.now();
  updateClock(0);
  renderSession();
  interval = setInterval(tick, 200);
  $('log').focus();
});

function feedback() {
  if ($('sound').checked && audioContext) {
    try {
      const tone = audioContext.createOscillator();
      const volume = audioContext.createGain();
      tone.frequency.value = 440;
      volume.gain.value = 0.035;
      tone.connect(volume);
      volume.connect(audioContext.destination);
      tone.start();
      tone.stop(audioContext.currentTime + 0.07);
      tone.onended = () => { tone.disconnect(); volume.disconnect(); };
    } catch {
      notice('Sound feedback is unavailable on this phone.', true);
    }
  }
  if ($('buzz').checked && navigator.vibrate) navigator.vibrate(70);
}

$('log').addEventListener('click', () => {
  if (mode !== 'running') return;
  const ms = elapsed();
  if (ms >= SESSION_MS) { endDraw(); return; }
  try {
    if (!logObserved(ms, 'manual')) return;
    notice('');
    renderSession();
    feedback();
  } catch (error) { notice(error.message, true); }
});

$('undo').addEventListener('click', () => {
  if (mode !== 'running' || !session.squeezes.length) return;
  session = { ...session, squeezes: session.squeezes.slice(0, -1) };
  lastLog = null;
  renderSession();
});
$('end').addEventListener('click', endDraw);
document.addEventListener('visibilitychange', tick);

function handlePadSqueeze() {
  if (mode !== 'running' || !session) {
    notice('Pad squeeze received, but no draw is running. Start a draw first.', true);
    return;
  }
  if (session.group !== 'B') {
    notice('Pad squeeze ignored in Group A (talk only). Select Group B for pad input.', true);
    return;
  }
  const ms = elapsed();
  if (ms >= SESSION_MS) { endDraw(); return; }
  try {
    if (!logObserved(ms, 'pad')) return;
    renderSession();
    notice('Pad logged a squeeze.');
  } catch (error) { notice(error.message, true); }
}

$('pad-connect').addEventListener('click', () => {
  notice('');
  pad.connect();
});
$('pad-disconnect').addEventListener('click', () => { pad.disconnect(); });

function returnToReady() {
  session = null;
  lastLog = null;
  mode = 'ready';
  updateClock(0);
  renderSession();
  renderResults();
  $('start').focus();
}

function renderNote() {
  $('note-panel').hidden = !lastNote;
  text('note-text', lastNote);
  $('copy-note').disabled = !lastNote;
}

async function copyNote() {
  if (!lastNote) return;
  try {
    await navigator.clipboard.writeText(lastNote);
    notice('Care-team note copied.');
    return;
  } catch { /* try the selection fallback below */ }
  const area = document.createElement('textarea');
  area.value = lastNote;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  let copied = false;
  try { copied = document.execCommand('copy'); } catch { copied = false; }
  area.remove();
  notice(copied ? 'Care-team note copied.' : 'Could not copy. Select the note text and copy it manually.', !copied);
}

$('save').addEventListener('click', () => {
  if (mode !== 'review' || !store) return;
  const selected = document.querySelector('[name="comfort"]:checked');
  try {
    const record = finishSession(session, endedAt, selected ? Number(selected.value) : null);
    if (!persist({ ...store, records: [...store.records, record] })) return;
    lastNote = careTeamNote(record);
    returnToReady();
    renderNote();
    notice('Anonymous draw saved on this phone. A care-team note is ready below.');
  } catch (error) { notice(error.message, true); }
});
$('copy-note').addEventListener('click', copyNote);
$('discard').addEventListener('click', () => {
  if (mode !== 'review') return;
  returnToReady();
  notice('Draw discarded. No result was saved.');
});

$('sound').addEventListener('change', async () => {
  if (!$('sound').checked) return;
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) throw new Error('unavailable');
    audioContext ||= new Audio();
    if (audioContext.state === 'suspended') await audioContext.resume();
  } catch {
    $('sound').checked = false;
    notice('Sound feedback is unavailable on this phone.', true);
  }
});
if (!navigator.vibrate) {
  $('buzz').disabled = true;
  text('feedback-help', 'Buzz is unavailable on this phone. Sound depends on browser support.');
}

$('export').addEventListener('click', () => {
  if (!store || !store.records.length) return;
  // Export only this browser's own totals. Imported summaries are never re-exported.
  const snapshot = { version: 1, batchId: store.batchId, groups: summarize(store.records) };
  const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'fistfree-summary.json';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  notice('Export prepared with group totals from this phone only.');
});

$('import').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file || !store || mode !== 'ready') return;
  try {
    if (file.size > 65536) throw new Error('Choose a FistFree summary smaller than 64 KB.');
    const snapshot = cleanSnapshot(JSON.parse(await file.text()));
    if (snapshot.batchId === store.batchId) throw new Error('This summary belongs to this browser already.');
    const replacing = store.imports.some(s => s.batchId === snapshot.batchId);
    const imports = [...store.imports.filter(s => s.batchId !== snapshot.batchId), snapshot];
    if (!persist({ ...store, imports })) return;
    renderResults();
    notice(replacing ? 'Earlier summary from this browser was replaced.' : 'Anonymous group summary imported.');
  } catch (error) {
    notice(error instanceof SyntaxError ? 'This file is not a valid JSON summary.' : error.message, true);
  }
});

function connectionStatus() {
  text('connection', offlineReady
    ? (navigator.onLine ? 'Offline ready' : 'Offline mode')
    : (navigator.onLine ? 'Offline setup pending' : 'Offline setup needed'));
}
window.addEventListener('online', connectionStatus);
window.addEventListener('offline', connectionStatus);
connectionStatus();
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(() => {
    offlineReady = true;
    connectionStatus();
  }).catch(() => { connectionStatus(); });
}

pad = createPadReceiver({
  bluetooth: navigator.bluetooth,
  onStatus() { renderPad(); renderSession(); },
  onSqueeze() { handlePadSqueeze(); },
  onNotice(message) { notice(message); }
});
renderPad();
renderSession();
renderResults();
renderNote();
