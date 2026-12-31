# FistFree

FistFree is a HOSA Medical Innovation school prototype. This repository contains the classroom app and project documentation. The app is for simulated, no-needle exercises only. It is not a medical device and does not diagnose, recommend treatment, or demonstrate improved clinical results.

## Run locally

Use Node.js 20 or newer. No packages need to be installed.

```sh
npm start
```

Open the local address printed in the terminal. The app lives in `app/` and uses plain HTML, CSS, and JavaScript. The development server is for a computer running the app locally. For phones, serve the contents of `app/` from an HTTPS static host. The hosted FistFree HQ phone page is a separate deployment and is not updated by this repository.

```sh
npm run check
```

This checks JavaScript syntax and runs the Node test suite, including a simulated offline cache test.

## Classroom flow

1. Choose Group A for talk only or Group B for pad plus app. Use the same 60-second target for each simulated draw.
2. Tap **Start draw**. Tap **Log squeeze** once for each observed squeeze. **Undo last** corrects a mistaken tap.
3. Tap **End draw**, or wait for the 60-second timer to finish. Early endings are also saved and counted. The app does not enforce equal durations.
4. Optionally choose a comfort score from 1 (very uncomfortable) to 5 (very comfortable). Save the anonymous draw or discard it.
5. Review **Squeezes by group** and **Comfort score**. The table shows test and rating counts so missing ratings are visible.

Sound and buzz are optional phone feedback on a logged event. Browser and device support varies. The app uses manual taps and has no sensor connection. Keep sound low and follow the classroom supervisor's instructions.

## Four-phone offline check

1. Publish the contents of `app/` together on an HTTPS static host. The page, scripts, manifest, icons, and service worker must share the same folder. A plain HTTP LAN address or opening the HTML file directly will not enable offline installation.
2. On each of the four phones, open the HTTPS URL while online. Wait for **Offline ready**. Add it to the home screen if desired, then open the installed icon while still online and wait for **Offline ready** there too.
3. On each phone, enable airplane mode and turn Wi-Fi off. Reopen the same page or home-screen icon. Confirm the status says **Offline mode** and run one simulated draw in each group. Log and undo a squeeze, end the draw, save a rating, and check both charts.
4. Close and reopen the app on each phone. Confirm saved counts remain. Try the sound and buzz toggles where supported. Record any browser limitations and keep a paper backup.
5. Each browser stores its own data. To combine results, export each other phone's summary as a JSON file, transfer the files locally, and import them on one phone. Reimporting a phone's newer summary replaces its previous imported totals. Exports contain only that browser's own totals, excluding imported summaries.

The browser may remove local storage or cached files under storage pressure or when site data is cleared. Keep a backup of anonymous summaries. If a phone cannot install the offline shell, check that the host uses HTTPS and that all files are available while online.

## Data and charts

The app has no name or free-text fields. A saved local simulation contains the group, duration, squeeze offsets, and optional comfort rating. Exported files contain group totals and a random browser-generated batch ID used to replace repeated imports. They contain no per-draw event times. No server receives the results from the app. Do not enter or import names, patient details, or clinical data. Use only simulated classroom observations.

The squeeze chart shows total events, which depend on the number and duration of tests. The comfort chart shows the mean of available ratings for each group. No rating is shown when none was provided. These charts describe the simulation and cannot establish clinical effectiveness.

## Medical wording and sources

- The [EFLM-COLABIOCLI venous blood sampling recommendation](https://doi.org/10.1515/cclm-2018-0602) advises against clenching or pumping the fist during collection.
- [BC Renal](https://www.bcrenal.ca/health-info/managing-my-care/important-info-when-getting-a-blood-test) explains that repeated pumping or prolonged clenching can temporarily raise potassium measurements.
- A [study indexed by PubMed](https://pubmed.ncbi.nlm.nih.gov/27444804/) reports changes in potassium and other analytes after repeated clenching and maintaining a fist. It does not evaluate FistFree.

The hosted HQ phrase “Better blood test” and any claim that FistFree prevents false results, improves outcomes, or indicates a repeat test need evidence and should be removed or labeled unverified. The classroom app makes no such claims. Novelty and clinical performance remain unverified.

## Screenshots

Screenshots use invented classroom values only.

- [Empty console](docs/screenshots/console-empty.jpg)
- [Console with simulated results](docs/screenshots/console-simulated.jpg)
- [Results detail](docs/screenshots/results-simulated.jpg)

## Remaining work

- Deploy the static app over HTTPS and perform the four physical-phone airplane-mode check.
- Confirm device feedback support on each phone. There is no connection to the pad hardware.
- Update the separate hosted HQ app and its wording if its source becomes available.
