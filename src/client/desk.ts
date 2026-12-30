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

const lying = () => (screen.orientation?.type ? screen.orientation.type.startsWith('landscape') : innerWidth > innerHeight);
/** how wide the phone really is, held as it is now */
const width = () => (lying() ? Math.max : Math.min)(screen.width, screen.height);
/** a phone that shows the page much wider than itself */
function shrunk() {
  const short = Math.min(screen.width, screen.height);
  if (!short || short >= 600 || !(matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1)) return false;
  // held sideways a phone is nearly as wide as that page: a little too wide is enough to tell
  return document.documentElement.clientWidth > width() * 1.03;
}

/** true: the frame shows the page, nothing else is to be drawn here */
export function asPhone(): boolean {
  if (window !== window.top || TV.test(location.search) || !shrunk()) return false;
  window.__deskFrame = true;
  const f = document.createElement('iframe');
  f.title = document.title;
  f.allow = 'autoplay; microphone; camera; clipboard-read; clipboard-write; fullscreen; screen-wake-lock; web-share';
  f.style.cssText = 'position:fixed;left:0;top:0;border:0;transform-origin:0 0';
  // In that mode the browser zooms by itself (a tap in a field, two quick taps, two thumbs on the console) and the console leaves no place to
  // pinch it back (Martin, 2026-12-29: "The zoom locks"). So the frame does not fill the page but the part of it that is seen, whatever the zoom.
  const seen = window.visualViewport;
  let full = 0, was = 0;
  const fit = () => {
    // never wider than the page itself: a frame that stands out makes the browser zoom out, and the frame would grow with it for ever
    const wide = document.documentElement.clientWidth, vw = Math.min(seen?.width ?? wide, wide), vh = (seen?.height ?? innerHeight) * (vw / (seen?.width ?? vw));
    const w = Math.min(width(), wide), k = vw / w;
    // the keyboard only covers the page, as on any phone: it must not squeeze it
    let h = vh / k;
    // while the phone turns, its new width can come before its new height: forget a height that the phone does not have
    const tall = (lying() ? Math.min : Math.max)(screen.width, screen.height);
    if (was !== w || full > tall * 1.1) (was = w), (full = 0);
    if (h > full || h > full * 0.8) full = h;
    else h = full;
    f.style.width = w + 'px';
    f.style.height = h + 'px';
    f.style.transform = `translate(${seen?.offsetLeft ?? 0}px,${seen?.offsetTop ?? 0}px) scale(${k})`;
  };
  fit();
  addEventListener('resize', fit);
  addEventListener('scroll', fit);
  // the phone may say that it was turned after the page has its new size (seen in Chrome: the console stayed as wide as before, cut off)
  screen.orientation?.addEventListener?.('change', fit);
  seen?.addEventListener('resize', fit);
  seen?.addEventListener('scroll', fit);
  document.documentElement.style.cssText = 'overflow:hidden;touch-action:pan-x pan-y;height:100%';
  document.body.style.cssText = 'margin:0;height:100%;overflow:hidden;touch-action:pan-x pan-y';
  document.getElementById('root')!.replaceChildren(f);
  // the same address, asked by the frame itself
  f.src = location.href;
  // a phone that closes the page for a while opens it again at this address: keep the table's code in it
  setInterval(() => {
    fit(); // whatever was missed above: put right within half a second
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
