/**
 * A phone whose browser is set to "Desktop site" lays the page out for a computer, 980 pixels wide, and shows it very small (Martin's phone,
 * 2026-12-29). The browser then takes no notice of the page's own size, so the page draws itself again in a frame as wide as the phone and
 * stretches that over the screen: every rule for phones counts again, and nobody has to look for a setting.
 */
const TV = /[?&]tv/;
declare global {
  interface Window { __deskFrame?: boolean }
}
/** this page is that frame */
export const inFrame = (() => {
  try {
    return window !== window.top && !!window.top!.__deskFrame;
  } catch {
    return false;
  }
})();
/** the page that the browser itself shows */
export const topWindow: Window = inFrame ? window.top! : window;

/** How wide the phone really is, or 0: not a phone, or shown as it should be. */
function phoneWidth() {
  const short = Math.min(screen.width, screen.height), long = Math.max(screen.width, screen.height);
  if (!short || short >= 600 || !(matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1)) return 0;
  const w = innerWidth > innerHeight ? long : short;
  return innerWidth > w * 1.2 ? w : 0;
}

/** true: the frame shows the page, nothing else is to be drawn here */
export function asPhone(): boolean {
  if (window !== window.top || TV.test(location.search) || !phoneWidth()) return false;
  window.__deskFrame = true;
  const f = document.createElement('iframe');
  f.title = document.title;
  f.allow = 'autoplay; microphone; clipboard-read; clipboard-write; fullscreen; screen-wake-lock; web-share';
  f.style.cssText = 'position:fixed;left:0;top:0;border:0;transform-origin:0 0';
  const fit = () => {
    const w = phoneWidth() || innerWidth, k = innerWidth / w;
    f.style.width = w + 'px';
    f.style.height = innerHeight / k + 'px';
    f.style.transform = `scale(${k})`;
  };
  fit();
  addEventListener('resize', fit);
  document.documentElement.style.overflow = 'hidden';
  document.getElementById('root')!.replaceChildren(f);
  // the same address, asked by the frame itself
  f.src = location.href;
  // a phone that closes the page for a while opens it again at this address: keep the table's code in it
  setInterval(() => {
    try {
      const at = f.contentWindow!.location.href;
      if (at.startsWith(location.origin) && at !== location.href) history.replaceState(history.state, '', at);
      if (f.contentDocument!.title && document.title !== f.contentDocument!.title) document.title = f.contentDocument!.title;
    } catch {
      /* another site: not ours to follow */
    }
  }, 500);
  return true;
}
