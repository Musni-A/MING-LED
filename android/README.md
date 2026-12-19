# MING LED mobile apps

## Full app for Android

Install `android/build/MING-LED.apk` on Android 8 or later with an up-to-date
Android System WebView. It has its own package, `lk.mingled.mobile`, so it can
coexist with the original MING Attendance utility. Sign in with the same account
you use on the website. Each installation has its own server session.

The APK contains a build of the React client and connects directly to
`https://ming-led-server.onrender.com/api`. Menu items and bottom tabs follow
the signed-in role. The Android file picker handles profile photos, and Save As
handles finished goods CSV exports. The app needs an internet connection to
sign in and read or change business data.

To import K1000 punches, sign in as an admin, open **Attendance**, select the
date and tap **Read from clock**. Connect to the clock's Wi-Fi, enter the clock
IP, TCP port and, if configured, its Comm Key. Tap **Read punches**, review the
date and destination, then tap **Upload**. The app gets a one-time code from the
server and refreshes attendance on success. Back cancels the preview.

## Installable web app for iPhone

Deploy the contents of `android/build/MING-LED-web.zip` to an HTTPS site.
Use the public website origin for the server's `CLIENT_URL` so password reset
emails open the right site.

- On `https://ming-led.onrender.com`, the client calls
  `https://ming-led-server.onrender.com/api` directly. The static site's
  fallback serves the app's HTML for local `/api` requests.
- On Vercel or Netlify, keep the `/api/*` forwarding rule in `vercel.json` or
  `netlify.toml` before the fallback to `index.html`. On other hosts using the
  ZIP, forward `/api/*` to `https://ming-led-server.onrender.com/api/*`,
  preserving request bodies and session cookies.

After deployment, request `/api/me` on the backend for Render or on the website
for a proxied deployment. Without a session, expect a JSON response with status
401. Opening `/inventory` directly should load the application. In iPhone Safari,
open the deployed site, tap **Share**, choose **Add to Home Screen**, enable
**Open as Web App** if shown and tap **Add**.
[Apple's installation guide](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios)
shows the steps. The service worker provides a reconnect page. It does not store
business data for offline use. iPhone users can view attendance and generate a
code for the Android reader. Direct clock access requires Android.

## Build both packages

Install the client dependencies with `npm ci` in `client`. With the JDK and
Android SDK configured as described below, run this from the project root.

```sh
node android/build.mjs --mobile
```

The build verifies the APK signature, checks that each React asset is packaged
at a path Android can load, and checks API and native action routing. The APK
uses a local debug key for testing. Use a managed release key for distribution.
Rebuild and reinstall the APK to pick up new web screens. The iPhone build
updates when the new website is deployed and reopened.

## Standalone MING Attendance for Android

Use `android/build/MING-Attendance.apk` for local testing on Android 8 or later.
This is a manually started sync for one date at a time. The phone needs Wi-Fi
access to the clock and network access to the MING LED API.

1. Run the updated web client and server. Install the APK on the phone.
2. Sign in to the website as an admin. Open **Attendance**, choose the
   date and tap **Create sync code**. The code works once for ten minutes.
   Keep the code private. The server may still show its clock connection
   error until the first phone upload.
3. In **MING Attendance**, enter the K1000's local IP and TCP port, typically
   `4370`. If the clock requires a **Comm Key**, enter the numeric value
   provided by your administrator in **Clock Comm Key**. Otherwise leave it blank.
   Enter the exact **Server API** address shown on the web page, including
   `/api`. Verify the destination before sending any records.
4. Paste the website's code into **One-time sync code**, tap **Read punches**, check the date, count and destination,
   then tap **Upload**. Return to the website and tap **Refresh**.
5. To include later punches for that day, generate another code and repeat.
   Identical device IDs and timestamps are counted only once. Set each
   employee's ZKTeco ID in the employee directory, including leading zeros.

## Connection and data handling

Use HTTPS for the server. For local testing with synthetic records, run
`npm run s-dev` in `server` and `npm run dev--host` in `client`. Open Vite's
network URL on the phone and use that same address with `/api` appended.
Local HTTP on private IPv4 addresses is unencrypted. A phone's `localhost`
points to the phone itself. Keep the clock on the private network.

Version 1.1 supports numeric Comm Key authentication for the standalone ZKTeco
TCP protocol with 40-byte attendance records. The app responds once if the
clock requests authentication. It clears the key field when a read starts.
The key is never saved in preferences or sent to the MING LED API. If the
clock rejects the key, confirm it with your administrator. Keep authentication
enabled. UDP and other log layouts remain unsupported.

The [pyzk implementation](https://github.com/fananimi/pyzk/blob/master/zk/base.py)
was used as an interoperability reference. Firmware compatibility still needs
to be checked on the physical clock.

The app reads the clock's attendance log, keeps only the selected day's IDs
and times in memory for upload, and never clears records on the clock. The
phone remembers the connection addresses and port, not the sync code or punches.
The server combines the new punches with existing ones. A day imported from
Android uses the saved records on subsequent refreshes. Employees without a
linked device ID cannot be counted as absent from phone data alone.

## Rebuild the standalone reader

With Node.js, a JDK, Android SDK Platform 36 and Build Tools 36.0.0 installed,
set `JAVA_HOME` and `ANDROID_HOME` and run `node android/build.mjs` from the
repository root. Alternatively, set `ANDROID_JAR` to the platform's
`android.jar` and `ANDROID_BUILD_TOOLS` to the Build Tools directory.
The script creates and verifies a locally debug-signed APK. The build directory
and local signing key are ignored by Git. Use a managed release signing key for
production distribution.

To run the simulated clock tests from the project root using a JDK, run

```sh
javac -d android/build/tests android/app/src/main/java/lk/mingled/attendance/ClockReader.java android/test/ClockReaderTest.java
java -cp android/build/tests lk.mingled.attendance.ClockReaderTest
```
