import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PAD_SERVICE_UUID, PAD_EVENT_UUID, parsePadMessage, createPadReceiver
} from '../app/pad.mjs';

function emitter() {
  const listeners = new Map();
  return {
    addEventListener(name, fn) {
      if (!listeners.has(name)) listeners.set(name, []);
      listeners.get(name).push(fn);
    },
    removeEventListener(name, fn) {
      listeners.set(name, (listeners.get(name) || []).filter(x => x !== fn));
    },
    emit(name, event) {
      for (const fn of [...(listeners.get(name) || [])]) fn(event);
    }
  };
}

function fakePad({ cancel = false, failNotifications = false } = {}) {
  const calls = { services: [], characteristics: [], options: null };
  const characteristic = {
    ...emitter(),
    async startNotifications() {
      if (failNotifications) throw new Error('notifications unavailable');
    },
    send(text) {
      characteristic.emit('characteristicvaluechanged', {
        target: { value: new TextEncoder().encode(text) }
      });
    }
  };
  const device = {
    name: 'FistFree Pad',
    ...emitter(),
    gatt: {
      connected: false,
      async connect() {
        this.connected = true;
        return {
          async getPrimaryService(uuid) {
            calls.services.push(uuid);
            return {
              async getCharacteristic(id) {
                calls.characteristics.push(id);
                return characteristic;
              }
            };
          }
        };
      },
      disconnect() {
        this.connected = false;
        device.emit('gattserverdisconnected', {});
      }
    }
  };
  const bluetooth = {
    async requestDevice(options) {
      calls.options = options;
      if (cancel) {
        const error = new Error('User cancelled');
        error.name = 'NotFoundError';
        throw error;
      }
      return device;
    }
  };
  return { bluetooth, device, characteristic, calls };
}

test('pad messages accept only one squeeze event with a bounded time value', () => {
  assert.deepEqual(parsePadMessage('S,1234\n'), { type: 'squeeze', padMs: 1234 });
  assert.deepEqual(parsePadMessage(' S,0 '), { type: 'squeeze', padMs: 0 });
  for (const bad of ['', 'READY', 'S,', 'S,-1', 'S,12x', 'S,1,2', 'S,99999999999', null, 12]) {
    assert.equal(parsePadMessage(bad), null, String(bad));
  }
});

test('receiver reports unsupported browsers and does not try to connect', async () => {
  const notices = [];
  const receiver = createPadReceiver({ bluetooth: undefined, onNotice: m => notices.push(m) });
  assert.equal(receiver.supported, false);
  assert.equal(receiver.state, 'unsupported');
  assert.equal(await receiver.connect(), false);
  assert.match(notices[0], /not available in this browser/i);
});

test('receiver connects to the pad service, decodes squeeze events, and handles disconnects', async () => {
  const pad = fakePad();
  const events = [];
  const notices = [];
  const statuses = [];
  const receiver = createPadReceiver({
    bluetooth: pad.bluetooth,
    onSqueeze: e => events.push(e),
    onNotice: m => notices.push(m),
    onStatus: s => statuses.push(s)
  });

  assert.equal(await receiver.connect(), true);
  assert.equal(receiver.state, 'connected');
  assert.equal(receiver.deviceName, 'FistFree Pad');
  assert.deepEqual(pad.calls.options.filters, [{ services: [PAD_SERVICE_UUID] }]);
  assert.ok(pad.calls.options.optionalServices.includes(PAD_SERVICE_UUID));
  assert.deepEqual(pad.calls.services, [PAD_SERVICE_UUID]);
  assert.deepEqual(pad.calls.characteristics, [PAD_EVENT_UUID]);
  assert.equal(statuses.at(-1).state, 'connected');

  pad.characteristic.send('S,1234\n');
  pad.characteristic.send('S,2345');
  pad.characteristic.send('not a squeeze');
  assert.deepEqual(events, [
    { type: 'squeeze', padMs: 1234 },
    { type: 'squeeze', padMs: 2345 }
  ]);

  pad.device.emit('gattserverdisconnected', {});
  assert.equal(receiver.state, 'disconnected');
  assert.equal(receiver.deviceName, '');
  assert.match(notices.at(-1), /disconnected/i);
  pad.characteristic.send('S,3456\n');
  assert.equal(events.length, 2);
});

test('receiver disconnects cleanly and handles a cancelled chooser', async () => {
  const pad = fakePad();
  const notices = [];
  const receiver = createPadReceiver({ bluetooth: pad.bluetooth, onNotice: m => notices.push(m) });
  await receiver.connect();
  await receiver.disconnect();
  assert.equal(receiver.state, 'disconnected');
  assert.equal(pad.device.gatt.connected, false);
  assert.match(notices.at(-1), /disconnected/i);
  assert.equal(await receiver.disconnect(), undefined);

  const cancelled = fakePad({ cancel: true });
  const cancelNotices = [];
  const second = createPadReceiver({ bluetooth: cancelled.bluetooth, onNotice: m => cancelNotices.push(m) });
  assert.equal(await second.connect(), false);
  assert.equal(second.state, 'disconnected');
  assert.match(cancelNotices.at(-1), /No pad was selected, or Bluetooth is unavailable/i);
});

test('receiver removes its listener when notifications fail to start', async () => {
  const pad = fakePad({ failNotifications: true });
  const events = [];
  const notices = [];
  const receiver = createPadReceiver({
    bluetooth: pad.bluetooth,
    onSqueeze: e => events.push(e),
    onNotice: m => notices.push(m)
  });
  assert.equal(await receiver.connect(), false);
  assert.equal(receiver.state, 'disconnected');
  assert.match(notices.at(-1), /Could not connect/i);
  pad.characteristic.send('S,500\n');
  assert.equal(events.length, 0);
});
