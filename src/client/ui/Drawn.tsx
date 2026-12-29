import { Fragment, useMemo } from 'react';
import { artOf, pieces } from './icons';

/** A text in which our own drawings stand for the signs that a device may not have (ui/icons.ts). */
export function Drawn({ children }: { children: string }) {
  const all = useMemo(() => pieces(children), [children]);
  return (
    <>
      {all.map((x, i) => (typeof x === 'string' ? <Fragment key={i}>{x}</Fragment> : <img key={i} className="art" src={x.src} alt="" draggable={false} />))}
    </>
  );
}
/** One sign alone. */
export const Art = ({ sign }: { sign: string }) => <img className="art" src={artOf(sign)} alt="" draggable={false} />;
