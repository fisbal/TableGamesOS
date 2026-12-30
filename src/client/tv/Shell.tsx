import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import './tv.css';

/** Widths the table may be drawn at, whatever the TV's own size: the smallest one where everything fits is used. */
const WIDTHS = [910, 1000, 1100, 1200, 1320, 1440, 1600, 1760, 1920, 2240]; // below 900 the boards take their phone layout

/**
 * The whole TV. The table is drawn in a frame of a known width, stretched to fill the screen: a TV says it is anything from
 * 640 to 3840 wide, and everything must be readable from the sofa. The frame asks for more room when a table does not fit.
 */
/** `box`: inside our TV app, which goes back to its number when the table closes; it has no mouse and no buttons. */
export function TvShell({ table, box }: { table: string; box?: { number: string; away(on: boolean): void; closed(): void; news(now: { game: string; n: number; playing: boolean }): void } }) {
  const { t } = useI18n();
  const frame = useRef<HTMLIFrameElement>(null);
  const [step, setStep] = useState(1);
  const [size, setSize] = useState({ w: innerWidth, h: innerHeight });
  const [mouse, setMouse] = useState(true);
  const done = useRef(box);
  done.current = box;
  useEffect(() => {
    const fit = () => setSize({ w: innerWidth, h: innerHeight });
    const told = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      if (e.data?.tv === 'grow') setStep((s) => { const want = WIDTHS[s]! * (Number(e.data.by) || 1), i = WIDTHS.findIndex((x, n) => n > s && x >= want); return i < 0 ? WIDTHS.length - 1 : i; });
      if (e.data?.tv === 'now') done.current?.news({ game: String(e.data.game), n: Number(e.data.n) || 0, playing: !!e.data.playing });
      if (e.data?.tv === 'away') done.current?.away(!!e.data.on);
      if (e.data?.tv === 'closed') done.current?.closed();
      if (e.data?.tv === 'fresh') setStep(Math.max(0, WIDTHS.findIndex((x) => x >= (Number(e.data.min) || 0)))); // Loto's big board of numbers needs a wide layout
    };
    addEventListener('resize', fit);
    addEventListener('message', told);
    // a computer that shows the table must not fall asleep
    let lock: { release(): Promise<void> } | undefined;
    const awake = () => void (navigator as any).wakeLock?.request('screen').then((l: typeof lock) => (lock = l), () => {});
    const back = () => !document.hidden && awake();
    awake();
    document.addEventListener('visibilitychange', back);
    return () => {
      removeEventListener('resize', fit);
      removeEventListener('message', told);
      document.removeEventListener('visibilitychange', back);
      void lock?.release().catch(() => {});
    };
  }, []);
  // the buttons go away with the mouse
  useEffect(() => {
    let id = setTimeout(() => setMouse(false), 6000);
    const moved = () => {
      setMouse(true);
      clearTimeout(id);
      id = setTimeout(() => setMouse(false), 4000);
    };
    addEventListener('tv-moved', moved);
    return () => (clearTimeout(id), removeEventListener('tv-moved', moved));
  }, []);
  const wide = Math.max(size.w / size.h, 1.2); // a tall window gets bars rather than a crushed table
  const w = WIDTHS[step]!, h = Math.round(w / wide);
  const k = Math.min(size.w / w, size.h / h);
  const app = table === 'app';
  return (
    <div className="tv-shell">
      <iframe
        ref={frame}
        title="Table Games OS"
        src={`${location.pathname}?tvframe=${encodeURIComponent(table)}${box ? '&box=' + box.number : ''}`}
        style={{ width: w, height: h, transform: `translate(-50%, -50%) scale(${k})` }}
        allow="autoplay"
      />
      {!app && !box && mouse && (
        <div className="tv-tools">
          {document.fullscreenEnabled && (
            <button className="btn btn-gold" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})} data-testid="tv-full">
              ⛶ {t('tv.full')}
            </button>
          )}
          <a className="btn btn-ghost" href={location.pathname}>
            {t('tv.back')}
          </a>
        </div>
      )}
    </div>
  );
}
