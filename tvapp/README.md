# Table Games TV

Our TV app (Martin, 2026-12-29), for Fire TV Stick (Fire OS), Google TV, Chromecast with Google TV and Android TV. It opens the page `?tvbox=1` of the
website, full screen: the TV shows its number, a phone sends it a table (`src/net/tvbox.ts`, `src/client/tv/Box.tsx`).

The page comes from the website, never from the app, so TV and phones always speak the same version and this app hardly ever changes.
No library, about 100 KB: a person types its address with a remote control, `fisbal.github.io/TableGamesOS/tv.apk` (put there by `build.yml`).

- Build: `cd tvapp && gradle assembleRelease` (`-PmbStoreFile=` the family key kept in the hub, `factory/android/keys`).
- Test on an emulated TV: `.github/workflows/tvapp-test.yml`, `scripts/check-tvapp.mjs`. Only the debug build accepts another address (`--es url`).
- Pictures (banner, icon): `node scripts/tvapp-art.mjs`.
- Not for Vega OS (Fire TV Stick 4K Select, HD of 2026 and later): those sticks only install from Amazon's store.
