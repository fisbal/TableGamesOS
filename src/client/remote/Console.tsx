/** The controller is a console from its first screen to the last (Martin, 2026-12-29: "I thought it will show it like this"): everything stands on its little screen. */
import { useRef, type ReactNode } from 'react';
import type { ClientMsg } from '../../shared/types';
import { Pad } from '../pad/Pad';
import './remote.css';

const nobody = () => {};
export function Console({ title, head, menu, chat, send = nobody, page, children }: { title: string; head: string; menu?: ReactNode; chat?: boolean; send?(m: ClientMsg): void; page: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  return (
    <div className="game rem" data-testid="console">
      <div className="rem-lcd" ref={root}>
        {/* a new page starts at the top, with its own first thing pointed at */}
        <div className={'rc rc-' + page} key={page}>
          {children}
        </div>
      </div>
      <Pad key={page} root={root} send={send} active beat={0} waiting="" open={false} title={title} head={head} menu={menu} chat={chat} fixed={!chat} />
    </div>
  );
}
