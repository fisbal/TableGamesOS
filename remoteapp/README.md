# Table Remote

The phone controller as a small Android app (Martin, 2026-12-29: the browser's icon followed the browser's "Desktop site" and zoom; "It needs to work as the one you did
internal"). It opens `/remote/` of the website, full screen, in a window of its own. The page comes from the website, so the app hardly ever changes. No library.

- Published by `build.yml` as `fisbal.github.io/TableGamesOS/remote.apk`, outside the hub's factory: it never rebuilds the other apps.
- What the app adds: the Wi-Fi stays awake, the screen too, vibration, the microphone at a table (asked once), "Paste" (`TableRemoteApp.paste()`, `src/client/remote/native.ts`).
- Test on emulated phones: `.github/workflows/remoteapp-test.yml`, `scripts/check-remoteapp.mjs`. Only the debug build accepts another address (`--es url`).
- iPhones keep the icon made by Safari.

The camera (permission asked the first time "Scan the TV" is tapped) only reads the TV's QR code, on the phone itself; no picture is kept or sent.
