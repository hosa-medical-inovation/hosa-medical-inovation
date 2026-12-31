// Bluetooth Low Energy link to the FistFree ESP32 pad.
// The pad sends one ASCII notification per red-light squeeze episode: "S,<millis>\n".
export const PAD_SERVICE_UUID = '7b8f0001-4a5c-4d6e-9f10-112233445566';
export const PAD_EVENT_UUID = '7b8f0002-4a5c-4d6e-9f10-112233445566';

const SQUEEZE_PATTERN = /^S,(\d{1,10})$/;

export function parsePadMessage(text) {
  if (typeof text !== 'string') return null;
  const match = SQUEEZE_PATTERN.exec(text.trim());
  if (!match) return null;
  const padMs = Number(match[1]);
  if (!Number.isSafeInteger(padMs)) return null;
  return { type: 'squeeze', padMs };
}

export function createPadReceiver({
  bluetooth = globalThis.navigator?.bluetooth,
  onStatus = () => {},
  onSqueeze = () => {},
  onNotice = () => {},
  decoder = new TextDecoder()
} = {}) {
  const supported = Boolean(bluetooth && typeof bluetooth.requestDevice === 'function');
  let state = supported ? 'disconnected' : 'unsupported';
  let device = null;
  let characteristic = null;
  let deviceName = '';

  function emitStatus() {
    onStatus({ state, deviceName, supported });
  }

  function onValue(event) {
    const value = event?.target?.value;
    if (!value) return;
    let message = null;
    try {
      message = parsePadMessage(decoder.decode(value));
    } catch {
      return;
    }
    if (message) onSqueeze(message);
  }

  function onDisconnected() {
    if (state === 'connected') clearConnection(true);
  }

  function detachConnection() {
    if (device) device.removeEventListener('gattserverdisconnected', onDisconnected);
    if (characteristic) characteristic.removeEventListener('characteristicvaluechanged', onValue);
    device = null;
    characteristic = null;
    deviceName = '';
    state = 'disconnected';
  }

  function clearConnection(announce) {
    detachConnection();
    emitStatus();
    if (announce) onNotice('Pad disconnected. Reconnect it or use manual taps.');
  }

  async function connect() {
    if (!supported) {
      onNotice('Pad input is not available in this browser. Manual taps still work.');
      return false;
    }
    if (state !== 'disconnected') return false;
    state = 'connecting';
    emitStatus();
    let nextDevice = null;
    let nextCharacteristic = null;
    try {
      nextDevice = await bluetooth.requestDevice({
        filters: [{ services: [PAD_SERVICE_UUID] }],
        optionalServices: [PAD_SERVICE_UUID]
      });
      const server = await nextDevice.gatt.connect();
      const service = await server.getPrimaryService(PAD_SERVICE_UUID);
      nextCharacteristic = await service.getCharacteristic(PAD_EVENT_UUID);
      nextCharacteristic.addEventListener('characteristicvaluechanged', onValue);
      await nextCharacteristic.startNotifications();
      device = nextDevice;
      characteristic = nextCharacteristic;
      deviceName = nextDevice.name || 'FistFree Pad';
      state = 'connected';
      device.addEventListener('gattserverdisconnected', onDisconnected);
      emitStatus();
      return true;
    } catch (error) {
      if (nextCharacteristic) nextCharacteristic.removeEventListener('characteristicvaluechanged', onValue);
      detachConnection();
      if (nextDevice?.gatt?.connected) {
        try { nextDevice.gatt.disconnect(); } catch { /* already gone */ }
      }
      emitStatus();
      onNotice(error?.name === 'NotFoundError'
        ? 'No pad was selected, or Bluetooth is unavailable on this device. Manual taps still work.'
        : 'Could not connect to the pad. Keep it near this phone and try again, or use manual taps.');
      return false;
    }
  }

  async function disconnect() {
    if (state !== 'connected' || !device) return;
    const current = device;
    clearConnection(false);
    try { current.gatt.disconnect(); } catch { /* already gone */ }
    onNotice('Pad disconnected. Manual taps still work.');
  }

  return {
    get supported() { return supported; },
    get state() { return state; },
    get deviceName() { return deviceName; },
    connect,
    disconnect
  };
}
