// FistFree pad - ESP32 DevKit V1 with Bluetooth Low Energy output
//
// Wiring stays the same as the classroom build:
//   FSR402: 3V3 -> FSR -> GPIO34 -> 10k -> GND
//   RGB LED (common cathode): GPIO25=R, GPIO26=G, GPIO27=B, each via 220 ohm
//   Buzzer module: VCC=3V3 (through the quiet switch), GND=GND, I/O=GPIO4
//   Coin motor: 3V3 -> motor + ; motor - -> collector ; emitter -> GND
//               GPIO18 -> 1k -> base ; 1N4148 diode across the motor (band to 3V3)
//   Power: 4xAA pack (6V) through switch -> VIN and GND
//
// Bluetooth Low Energy (for the FistFree web app):
//   Device name: FistFree Pad
//   Service UUID:         7b8f0001-4a5c-4d6e-9f10-112233445566
//   Event characteristic: 7b8f0002-4a5c-4d6e-9f10-112233445566 (read + notify)
//   One notification is sent when the pad first turns red: "S,<millis>\n".
//   The app logs the squeeze at the time it arrives during a running Group B draw.
//
// The pad still works by itself if no phone is connected. This sketch uses the
// new <BLE.h> API on ESP32 Arduino core 4.x and the older BLEDevice API on
// core 3.x and 2.x. It has not yet been compiled here or tested on hardware.
// Test one pad and phone before the classroom test.

#if defined(__has_include)
#  if __has_include(<BLE.h>)
#    define FISTFREE_BLE_V4 1
#  endif
#endif

#ifdef FISTFREE_BLE_V4
#  include <BLE.h>
#else
#  include <BLEDevice.h>
#  include <BLEServer.h>
#  include <BLEUtils.h>
#  include <BLE2902.h>
#endif

const char* SERVICE_UUID = "7b8f0001-4a5c-4d6e-9f10-112233445566";
const char* EVENT_UUID   = "7b8f0002-4a5c-4d6e-9f10-112233445566";

const int FSR_PIN = 34;
const int R_PIN = 25, G_PIN = 26, B_PIN = 27, BUZZ_PIN = 4, MOTOR_PIN = 18;

long rest = 0;
int threshold = 0;
bool tight = false;
unsigned long tightSince = 0, relaxedSince = 0, lastSignal = 0;

volatile bool bleConnected = false;

#ifdef FISTFREE_BLE_V4
BLECharacteristic eventCharacteristic;
bool bleReady = false;

void startBluetooth() {
  if (!BLE.begin("FistFree Pad")) {
    Serial.println("BLE init failed; pad will work without Bluetooth.");
    return;
  }
  BLEServer server = BLE.createServer();
  if (!server) {
    Serial.println("BLE server failed; pad will work without Bluetooth.");
    return;
  }
  server.onConnect([](BLEServer&, const BLEConnInfo&) {
    bleConnected = true;
  });
  server.onDisconnect([](BLEServer& server, const BLEConnInfo&, uint8_t) {
    bleConnected = false;
    server.startAdvertising();
  });
  BLEService service = server.createService(BLEUUID(SERVICE_UUID));
  if (!service) {
    Serial.println("BLE service failed; pad will work without Bluetooth.");
    return;
  }
  eventCharacteristic = service.createCharacteristic(
    BLEUUID(EVENT_UUID),
    BLEProperty::Read | BLEProperty::Notify,
    BLEPermission::ReadOpen
  );
  if (!eventCharacteristic) {
    Serial.println("BLE characteristic failed; pad will work without Bluetooth.");
    return;
  }
  if (!server.start()) {
    Serial.println("BLE start failed; pad will work without Bluetooth.");
    return;
  }
  BLEAdvertising advertising = BLE.getAdvertising();
  advertising.addServiceUUID(BLEUUID(SERVICE_UUID));
  if (!advertising.start()) {
    Serial.println("BLE advertising failed; pad will work without Bluetooth.");
    return;
  }
  bleReady = true;
}

void sendBluetoothEvent(const String& message) {
  if (!bleConnected || !bleReady || !eventCharacteristic) return;
  eventCharacteristic.setValue(
    reinterpret_cast<uint8_t*>(const_cast<char*>(message.c_str())),
    message.length()
  );
  eventCharacteristic.notify();
}
#else
BLEServer* bleServer = nullptr;
BLECharacteristic* eventCharacteristic = nullptr;

class PadServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer* server) {
    (void)server;
    bleConnected = true;
  }
  void onDisconnect(BLEServer* server) {
    (void)server;
    bleConnected = false;
    BLEDevice::startAdvertising();
  }
};

void startBluetooth() {
  BLEDevice::init("FistFree Pad");
  bleServer = BLEDevice::createServer();
  bleServer->setCallbacks(new PadServerCallbacks());
  BLEService* service = bleServer->createService(SERVICE_UUID);
  eventCharacteristic = service->createCharacteristic(
    EVENT_UUID,
    BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY
  );
  eventCharacteristic->addDescriptor(new BLE2902());
  service->start();
  BLEAdvertising* advertising = BLEDevice::getAdvertising();
  advertising->addServiceUUID(SERVICE_UUID);
  advertising->setScanResponse(true);
  BLEDevice::startAdvertising();
}

void sendBluetoothEvent(const String& message) {
  if (!bleConnected || eventCharacteristic == nullptr) return;
  eventCharacteristic->setValue(
    reinterpret_cast<uint8_t*>(const_cast<char*>(message.c_str())),
    message.length()
  );
  eventCharacteristic->notify();
}
#endif

void reportSqueeze(unsigned long now) {
  // Also print on USB serial so the event can be seen in the Serial Monitor.
  Serial.print("S,");
  Serial.println(now);
  sendBluetoothEvent("S," + String(now) + "\n");
}

void setRGB(bool r, bool g, bool b) {
  digitalWrite(R_PIN, r ? HIGH : LOW);
  digitalWrite(G_PIN, g ? HIGH : LOW);
  digitalWrite(B_PIN, b ? HIGH : LOW);
}
void setGreen() { setRGB(false, true, false); }
void setRed()   { setRGB(true, false, false); }
void setBlue()  { setRGB(false, false, true); }

int readPad() {
  long sum = 0;
  for (int i = 0; i < 8; i++) { sum += analogRead(FSR_PIN); delay(2); }
  return (int)(sum / 8);
}

void beep(int ms) {
  digitalWrite(BUZZ_PIN, HIGH);
  delay(ms);
  digitalWrite(BUZZ_PIN, LOW);
}
void buzz(int ms) {
  digitalWrite(MOTOR_PIN, HIGH);
  delay(ms);
  digitalWrite(MOTOR_PIN, LOW);
}

void setup() {
  pinMode(R_PIN, OUTPUT); pinMode(G_PIN, OUTPUT); pinMode(B_PIN, OUTPUT);
  pinMode(BUZZ_PIN, OUTPUT); digitalWrite(BUZZ_PIN, LOW);
  pinMode(MOTOR_PIN, OUTPUT); digitalWrite(MOTOR_PIN, LOW);
  Serial.begin(115200);
  // 1) Blue = calibrating. Keep the hand relaxed on the pad for 2 seconds.
  setBlue();
  long sum = 0; int n = 0; unsigned long t0 = millis();
  while (millis() - t0 < 2000) { sum += readPad(); n++; delay(10); }
  rest = sum / n;
  threshold = rest + 500;   // raise this if the red light comes on too often
  Serial.print("rest="); Serial.print(rest);
  Serial.print(" threshold="); Serial.println(threshold);
  // 2) Start Bluetooth, then green + one short beep and buzz = ready.
  startBluetooth();
  setGreen();
  beep(80);
  buzz(150);
}

void loop() {
  int v = readPad();
  unsigned long now = millis();

  if (v > threshold) {
    if (tightSince == 0) tightSince = now;
    if (!tight && now - tightSince > 300) {
      tight = true; relaxedSince = 0; setRed(); lastSignal = 0;
      reportSqueeze(now);
    }
    if (tight && now - lastSignal > 1200) {
      beep(80);
      buzz(250);
      lastSignal = now;
    }
  } else {
    tightSince = 0;
    if (tight) {
      if (relaxedSince == 0) relaxedSince = now;
      if (now - relaxedSince > 800) { tight = false; relaxedSince = 0; setGreen(); }
    }
  }
  delay(10);
}
