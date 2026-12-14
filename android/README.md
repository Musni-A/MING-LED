# MING Attendance for Android

Use `android/build/MING-Attendance.apk` for local testing on Android 8 or later.
This is a manually started sync for one date at a time. The phone needs Wi-Fi
access to the clock and network access to the MING LED API.

1. Run the updated web client and server. Install the APK on the phone.
2. Sign in to the website as an admin. Open **Attendance**, choose the
   date and tap **Create sync code**. The code works once for ten minutes.
   Keep the code private. The server may still show its clock connection
   error until the first phone upload.
3. In **MING Attendance**, enter the K1000's local IP and TCP port, typically
   `4370`. Enter the exact **Server API** address shown on the web page,
   including `/api`. Verify the destination before sending any records.
4. Paste the code, tap **Read punches**, check the date, count and destination,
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

The reader supports the ZKTeco TCP attendance format with 40-byte records
used by this project. It does not support communication-key authentication,
UDP or other log layouts. Check the device's settings with your administrator
if it refuses the connection. Do not disable device authentication.

The app reads the clock's attendance log, keeps only the selected day's IDs
and times in memory for upload, and never clears records on the clock. The
phone remembers the connection addresses and port, not the sync code or punches.
The server combines the new punches with existing ones. A day imported from
Android uses the saved records on subsequent refreshes. Employees without a
linked device ID cannot be counted as absent from phone data alone.

## Rebuild

With Node.js, a JDK, Android SDK Platform 36 and Build Tools 36.0.0 installed,
set `JAVA_HOME` and `ANDROID_HOME` and run `node android/build.mjs` from the
repository root. Alternatively, set `ANDROID_JAR` to the platform's
`android.jar` and `ANDROID_BUILD_TOOLS` to the Build Tools directory.
The script creates and verifies a locally debug-signed APK. The build directory
and local signing key are ignored by Git. Use a managed release signing key for
production distribution.
