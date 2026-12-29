/**
 * Website only: browsers keep a saved copy of the page for a while, so a new
 * version could stay hidden. This asks the site which version is current and
 * reloads into it. The caller says when that is allowed (never during a game).
 * The invitation (/play/) does the same with its own file.
 * The installed apps bundle their files and update themselves.
 */
const entryIn = (html: string) => /assets\/(?:index|play)-[\w-]+\.js/.exec(html)?.[0] ?? null;
const DONE = 'tgos.fresh';

export function keepFresh(allowed: () => boolean): () => void {
  const running = entryIn(Array.from(document.scripts, (s) => s.src).join(' '));
  if (!running || !/^https?:$/.test(location.protocol) || location.hostname === 'appassets.androidplatform.net') return () => {};
  let busy = false;
  let last = 0;
  const check = async () => {
    if (busy || !allowed() || document.hidden || Date.now() - last < 20000) return;
    busy = true;
    last = Date.now();
    try {
      const res = await fetch(`${location.pathname}?fresh=${Date.now()}`, { cache: 'no-store' });
      const current = res.ok ? entryIn(await res.text()) : null;
      // one try per version, so a slow server can never make the page reload in circles
      if (!current || current === running || sessionStorage.getItem(DONE) === current) return;
      await fetch(location.href, { cache: 'reload' }); // replaces the saved copy
      if (!allowed()) return;
      sessionStorage.setItem(DONE, current);
      location.reload();
    } catch {
      /* offline: keep what we have */
    } finally {
      busy = false;
    }
  };
  const soon = () => void check();
  soon();
  const id = setInterval(soon, 120000);
  document.addEventListener('visibilitychange', soon);
  return () => {
    clearInterval(id);
    document.removeEventListener('visibilitychange', soon);
  };
}
