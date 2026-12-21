# MING LED office clock reader

The Render server cannot reach a K1000 on a private office Wi-Fi network by
using its local IP address alone. Run this small Node program on **one office
PC** that can reach the clock and the internet. The program checks Render for
requests every five seconds and connects to the clock only when an admin opens
Attendance or clicks Refresh. The web page can be opened from another device.
The computer must be awake and the reader must be running for new imports.

## First setup

1. Install Node.js 22.13 or newer on the office PC. Use this folder from the
   project or extract `MING-Clock-Reader.zip` to a private folder. The reader
   uses only Node's built-in modules. It needs no npm packages or database login.
2. If this folder has no `.env`, double-click **Start reader.cmd** on Windows or
   run `node reader.mjs` once. It creates `.env` with a new private token and
   exits. Keep the same folder and token for subsequent runs.
3. Edit the reader's `.env` on the office PC. Keep `SERVER_API` set to
   `https://ming-led-server.onrender.com/api`. Set `ZKTECO_DEVICE_IP` to the
   clock's local IPv4 address and `ZKTECO_DEVICE_PORT` to its TCP port, normally
   `4370`. Put the numeric Comm Key in `ZKTECO_COMM_KEY`. Leave this blank if
   the clock has no Comm Key.
4. Copy only the generated `ATTENDANCE_READER_TOKEN` value to an environment
   variable with the same name in the **Render backend service**.
   Set `ATTENDANCE_TIME_ZONE` there to `Asia/Colombo` for Sri Lanka. The clock
   should show the correct local date and time. Deploy the updated backend and
   web client. Keep the token and Comm Key private and out of browser settings.
5. Start **Start reader.cmd** again or run `node reader.mjs` in this folder.
   Leave it running. From the repository you can also run `npm run clock`
   in `server`. Restart the reader after editing its settings.
6. Sign in as an admin and open **Attendance**. Check the sync status and compare
   a few punches with the K1000. **Dates with punches** lists all stored dates,
   newest first. The calendar also lets you check days with no punches.

## How records are handled

Each read imports all dates available in the clock's 40-byte attendance logs.
The reader also requests names and PINs from the 72-byte roster when supported.
Attendance uses the names and IDs from the K1000, preserving leading zeros.
If the clock's user list is unavailable, saved clock names and punches remain
visible. Users without a name appear by device ID. Changes in the web app's
employee directory have no effect on attendance. No fingerprints, card details,
passwords or Comm Key are uploaded.

Identical device IDs and timestamps count once. Refreshing does not clear the
clock or delete old database records when the K1000 rotates its logs. Previously
saved records remain available during an outage. Use Refresh after correcting
an error. Only the last successful import time appears alongside saved data.

## Connection checks

- If the page reports a missing token, check the Render backend variables.
  For HTTP 401, make sure both token values match exactly. To revoke a reader,
  replace the token on Render and keep the new value only on the authorized PC.
- If the PC does not respond, confirm the reader is running and can access
  the server API. Regular polling uses hosting resources while the reader runs.
- For clock errors, check the K1000's IP, TCP port, Comm Key and local network.
  The office PC starts the outbound connections. Keep the clock on the local
  network without opening its port to the public internet.
- This reader handles one K1000 over standalone TCP with a maximum transfer
  of 16 MiB per clock dataset. Other firmware layouts or UDP need a different
  reader.
