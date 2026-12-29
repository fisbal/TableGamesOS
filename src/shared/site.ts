/** Where this page stands on the website. The controller (/remote/) is the same page one folder down, with its own name and icon (vite.config.ts). */
export const PUBLIC_URL = 'https://fisbal.github.io/TableGamesOS/';

/** This page is the controller: it opens on the player's TVs, and always plays with the console. */
export const REMOTE = typeof location !== 'undefined' && /\/remote\/(index\.html)?$/.test(location.pathname);

/** The address of a file of the site, whichever page asks for it. */
export const siteUrl = (path = '') => new URL((REMOTE ? '../' : './') + path, document.baseURI).toString();

/** The website, also from inside the installed apps: the Android app serves its files from appassets.androidplatform.net, the desktop app from file:. */
export const webUrl = (path = '') => (/^https?:$/.test(location.protocol) && !/androidplatform\.net$/.test(location.hostname) ? siteUrl(path).replace(/[?#].*$/, '') : PUBLIC_URL + path);
