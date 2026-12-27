import { useEffect, useRef, useState } from 'react';
import type { Exit } from '../../three/exit/exit';

import { music, preloadMusic, type Playing } from '../../sound/sound';

const load = () => import('../../three/exit/exit');
/** Reads the scene during the first turns, so that it is there when somebody goes out. */
export const preloadExit = () => (preloadMusic('leave'), void load().catch(() => {}));

/**
 * Somebody is out: their painted person takes the last hit, cannot believe it, and leaves the table under a
 * little rain cloud. Drawn over the table; taps go through it, so nobody has to wait.
 */
export function ExitScene({ color, avatar, face, title, note, onDone }: { color: string; avatar?: string; face: number; title: string; note: string; onDone(): void }) {
  const host = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  const [plain, setPlain] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (plain) {
      const id = setTimeout(() => done.current(), 2600);
      return () => clearTimeout(id);
    }
    let off = false;
    let scene: Exit | null = null;
    let song: Playing | null = null;
    // never keeps the caption on screen if 3D is slow or missing
    const late = setTimeout(() => !scene && !off && setPlain(true), 2500);
    load()
      .then((m) => (off ? null : m.Exit.create(host.current!, { color, avatar, face, onDone: () => !off && done.current() })))
      .then((s) => {
        if (off) s?.dispose();
        else {
          scene = s;
          song = music('leave');
        }
      })
      .catch(() => !off && setPlain(true));
    return () => {
      off = true;
      clearTimeout(late);
      scene?.dispose();
      song?.stop(0.6);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plain]);
  return (
    <div className={'tr-exit' + (plain ? ' is-plain' : '')} data-testid="tr-exit" role="status">
      <div className="tr-exit-stage" ref={host} aria-hidden />
      <div className="tr-exit-cap">
        <b>{title}</b>
        <span>{note}</span>
      </div>
    </div>
  );
}
