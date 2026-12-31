# FistFree

FistFree is a HOSA Medical Innovation school prototype. It is a soft palm pad plus a web app for simulated, no-needle blood-draw practice. The app is not a medical device. It does not diagnose, guide treatment, measure potassium, or show improved clinical results.

## Project brief

- **Problem:** A tight or pumping fist can raise the potassium level in a blood sample. Guidelines advise keeping the hand open.
- **Idea:** A soft palm pad senses pressure and reminds the student to relax with a light, beep, and buzz. The app times a 60-second practice draw and records each observed squeeze.
- **Works today:** Manual tap counting, optional Bluetooth pad input after flashing the included BLE firmware, a 60-second timer, Group A/B summaries, one optional comfort score, offline use, summary export/import, and a care-team note.
- **Limits:** School simulation only. It does not measure potassium, prevent false results, or decide if a test should be repeated. Clinical benefit and novelty are not proven.

Sources: [EFLM-COLABIOCLI venous blood sampling recommendation](https://doi.org/10.1515/cclm-2018-0602), [BC Renal patient guide](https://www.bcrenal.ca/health-info/managing-my-care/important-info-when-getting-a-blood-test), and a [PubMed-indexed study on repeated fist clenching](https://pubmed.ncbi.nlm.nih.gov/27444804/). The study does not evaluate FistFree.

## Public app and hosted HQ

The GitHub Pages app is the public classroom app:

https://hosa-medical-inovation.github.io/hosa-medical-inovation/

It deploys from `app/` on every push to `main`. No packages need to be installed.

The FistFree HQ at `https://fistfree-hq-1bl7an.freebuff.site/` is a separate team planning site. It is not in this repository and is not updated by this repository's deploy. It still needs these fixes in its own source:

- Point its **App** button to the GitHub Pages app.
- Retire or redirect its older `/app` patient demo. That page has different wording and features.
- Match the survey to this app (one optional comfort score), or state that the three HQ questions are a separate paper tally.
- Use one parts list, one order quantity, and one estimate on every page. Decide if shared tools are in the kit price, and mark all costs as estimates until receipts exist.
- Finish the evidence checks: open each link, replace AI-line placeholders with real names and dates, and add the prompt log. Call the "What is new" claim a "proposed difference" until a patent search is complete.

## Run locally

Use Node.js 20 or newer. No packages need to be installed.

```sh
npm start
```

Open the local address printed in the terminal. The app lives in `app/` and uses plain HTML, CSS, and JavaScript. The local server is for a computer. For phones, serve the contents of `app/` from an HTTPS static host. GitHub Pages does this automatically. The app bundles an open-license heading font (Bricolage Grotesque, SIL Open Font License, file in `app/fonts/`) and caches it for offline use. It is a small 51-glyph subset for the current display text, so new heading characters may fall back to the system font. Body text uses the device's system font.

```sh
npm run check
```

This checks JavaScript syntax and runs the Node test suite. The suite covers the data model, the pad protocol and receiver with a fake Bluetooth device, the app shell, and a simulated offline cache test.

## Pad input (Bluetooth)

The app can receive squeeze events from the FistFree ESP32 pad over Bluetooth Low Energy (Web Bluetooth).

1. Flash `firmware/fistfree_pad/fistfree_pad.ino` to the ESP32 DevKit V1 with the Arduino IDE. The pins and circuit are the same as before. The firmware adds the Bluetooth service and keeps the pad working by itself. It uses the new `<BLE.h>` API on ESP32 Arduino core 4.x and the older `BLEDevice` API on core 3.x and 2.x.
2. Open the app in Chrome or Edge on Android or a computer. Web Bluetooth is not available in Safari, Firefox, or on iPhone.
3. Turn on the pad and wait for its green ready light. Choose **Group B**, then press **Connect pad** and pick **FistFree Pad** in the browser list.
4. Start the draw. Each time the pad light turns red, the app logs one squeeze. If the pad misses one, use **Log squeeze** (manual). Group A is talk only, so pad events are ignored in Group A.
5. Press **Disconnect pad** when finished.

The pad service UUID is `7b8f0001-4a5c-4d6e-9f10-112233445566`. The event characteristic is `7b8f0002-4a5c-4d6e-9f10-112233445566` with read and notify properties. The firmware sends one ASCII notification per red-light episode: `S,<millis>\n`. The app logs the squeeze at the time it arrives during a running Group B draw.

This link has been tested with a fake Bluetooth device in Node and in a browser, not with a physical pad and phone. Test one pad and phone before the classroom test. Check pairing, one log per red episode, disconnect and reconnect, and battery life with Bluetooth on. The Bluetooth firmware has not been compiled or tested on hardware in this environment.

## Classroom flow

1. Choose Group A for talk only or Group B for pad plus app. Use the same 60-second target for each simulated draw.
2. For Group B, optionally connect the pad after its green ready light. Keep the pad near the phone.
3. Tap **Start draw**. The pad logs each red-light squeeze automatically when connected. Without the pad, tap **Log squeeze** once for each observed squeeze. **Undo last** corrects a mistaken tap. If the pad and the manual button log the same squeeze within 0.8 seconds, the app counts it once.
4. Tap **End draw**, or wait for the 60-second timer to finish. Early endings are also saved and counted. The app does not enforce equal durations, so the written protocol must say to use the full 60 seconds.
5. Optionally choose a comfort score from 1 (very uncomfortable) to 5 (very comfortable). Save the anonymous draw or discard it.
6. Review **Squeezes by group** and **Comfort score**. The table shows test and rating counts so missing ratings are visible.
7. After saving, use **Copy note** to copy a short care-team record. It reports only the simulated group, time, squeeze count, and comfort score. It gives no diagnosis, treatment advice, or repeat-test advice.

Sound and buzz are optional phone feedback on a manually logged event. Browser and device support varies. The pad gives its own light, beep, and buzz. Keep phone sound low and follow the classroom supervisor's instructions.

## Four-phone offline check

1. The GitHub Pages workflow publishes the contents of `app/` together on HTTPS. Keep the page, scripts, manifest, icons, fonts, and service worker in the same folder. A plain HTTP LAN address or opening the HTML file directly will not enable offline installation.
2. On each of the four phones, open the HTTPS URL while online. Wait for **Offline ready**. Add it to the home screen if desired, then open the installed icon while still online and wait for **Offline ready** there too.
3. On each phone, enable airplane mode and turn Wi-Fi off. Reopen the same page or home-screen icon. Confirm the status says **Offline mode** and run one simulated draw in each group. Log and undo a squeeze, end the draw, save a rating, and check both charts.
4. Close and reopen the app on each phone. Confirm saved counts remain. Try the sound and buzz toggles where supported. Record any browser limitations and keep a paper backup.
5. Each browser stores its own data. To combine results, export each other phone's summary as a JSON file, transfer the files locally, and import them on one phone. Reimporting a phone's newer summary replaces its previous imported totals. Exports contain only that browser's own totals, excluding imported summaries.

This check still needs to be done on four physical phones and recorded here. The browser may remove local storage or cached files under storage pressure or when site data is cleared. Keep a backup of anonymous summaries. If a phone cannot install the offline shell, check that the host uses HTTPS and that all files are available while online.

## Data, charts, and care-team note

The app has no name or free-text fields. A saved local simulation contains the group, duration, squeeze offsets, and optional comfort rating. Exported files contain group totals and a random browser-generated batch ID used to replace repeated imports. They contain no per-draw event times. No server receives the results from the app. Do not enter or import names, patient details, or clinical data. Use only simulated classroom observations.

The squeeze chart shows total events, which depend on the number and duration of tests. The comfort chart shows the mean of available ratings for each group. No rating is shown when none was provided. These charts describe the simulation and cannot establish clinical effectiveness.

The care-team note is built from the last saved draw in the current page session. It is not added to the stored record, not exported, and not uploaded. It disappears on reload. It has no name or patient details and says clearly that it is a classroom simulation record.

## Medical wording and sources

Use the app disclaimer: **This is not a medical device. It does not measure potassium, diagnose, guide treatment, decide if a test should be repeated, or establish improved results.**

Do not use "Better blood test", "cleaner sample", "more true potassium result", "prevents false results", or "flags the draw for a repeat potassium test". Replace repeat-test advice with "records observed squeezes for the care team to review". Only a lab test measures potassium. Call novelty a "proposed difference" until a patent search is complete.

Sources:

- The [EFLM-COLABIOCLI venous blood sampling recommendation](https://doi.org/10.1515/cclm-2018-0602) advises against clenching or pumping the fist during collection.
- [BC Renal](https://www.bcrenal.ca/health-info/managing-my-care/important-info-when-getting-a-blood-test) explains that repeated pumping or prolonged clenching can temporarily raise potassium measurements.
- A [study indexed by PubMed](https://pubmed.ncbi.nlm.nih.gov/27444804/) reports changes in potassium and other analytes after repeated clenching and maintaining a fist. It does not evaluate FistFree.

## Screenshots

These images show an earlier version of the console, before the project brief, pad input, and care-team note were added. They use invented classroom values only.

- [Empty console](docs/screenshots/console-empty.jpg)
- [Console with simulated results](docs/screenshots/console-simulated.jpg)
- [Results detail](docs/screenshots/results-simulated.jpg)

## Remaining work

- Flash the Bluetooth firmware and complete a physical pad-and-phone test, including disconnect/reconnect and battery life.
- Complete the four-phone airplane-mode offline check and record the date and results.
- Update or retire the separate FistFree HQ and its duplicate `/app` page. Those pages are outside this repository.
- Complete a patent and prior-art search before calling any feature new.
