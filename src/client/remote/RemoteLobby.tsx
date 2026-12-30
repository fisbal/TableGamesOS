/** The controller at a table between two games: who is there, the game, and Start. All the options stay one step away (Menu, "See the whole table here"). */
import type { RoomSnapshot } from '../../shared/types';
import { MAX_PLAYERS } from '../../shared/types';
import type { RoomLink } from '../../net/peer';
import { GAMES } from '../../games/registry';
import { clientGame } from '../games/registry';
import { useI18n } from '../i18n';
import { SoundButton } from '../sound/SoundButton';
import { Avatar } from '../ui/Avatar';
import { LangSwitch } from '../ui/LangSwitch';
import { LevelBars } from '../ui/Level';
import { keepOptions } from '../ui/mine';
import { Shelf, ShelfIcon } from '../ui/Shelf';
import { Console } from './Console';

export function RemoteLobby({ snap, link, onLeave, shelf, setShelf }: { snap: RoomSnapshot; link: RoomLink; onLeave(): void; shelf: boolean; setShelf(open: boolean): void }) {
  const { t } = useI18n();
  const game = GAMES[snap.gameId], cg = clientGame(snap.gameId)!;
  const max = game.solo ? MAX_PLAYERS : Math.min(MAX_PLAYERS, game.maxPlayers), n = snap.players.length;
  const isHost = !!snap.players.find((p) => p.id === snap.you)?.isHost;
  const host = snap.players.find((p) => p.isHost)?.name ?? '';
  const bots = snap.players.filter((p) => p.bot), missing = game.minPlayers - n;
  const level = game.options.find((o) => o.key === 'level');
  const now = snap.options.level ?? level?.default;
  const harder = () => {
    const at = level!.choices.findIndex((c) => c.value === now);
    const options = { level: level!.choices[(at + 1) % level!.choices.length]!.value };
    keepOptions(snap.gameId, options);
    link.send({ t: 'options', options });
  };
  const addBot = () => link.send({ t: 'addBot' });
  // the shelf of games is a console of its own: never two at a time
  if (shelf) return <Shelf snap={snap} send={link.send} onClose={() => setShelf(false)} onLeave={onLeave} />;
  return (
    <Console
        page="lobby"
        chat
        send={link.send}
        title={snap.code}
        head={isHost ? t('remote.ready') : t('room.waitHost', { name: host })}
        menu={
          <>
            <span className="pad-menu-row">
              <SoundButton />
              <LangSwitch />
            </span>
            <button className="btn btn-ghost" data-shut onClick={onLeave} data-testid="back">
              {t('pad.leave')}
            </button>
          </>
        }
      >
        <div className="rc-table" style={{ ['--accent' as any]: cg.accent }}>
          <span className="rc-cover">
            <cg.Cover />
          </span>
          <span className="rc-what">
            <h1>{t(`${snap.gameId}.name`)}</h1>
            <span className="rc-code">
              {t('room.code')} <b data-testid="room-code">{snap.code}</b>
            </span>
            {(isHost || snap.wishes) && (
              <button className="btn btn-ghost" onClick={() => setShelf(true)} data-testid="shelf-open">
                <ShelfIcon /> {t(isHost ? 'remote.choose' : 'shelf.wish')}
              </button>
            )}
          </span>
        </div>
        <ul className="rc-seats" data-testid="seats">
          {snap.players.map((p) => (
            <li key={p.id} className={p.connected ? '' : 'is-away'}>
              <Avatar name={p.name} color={p.color} size={46} />
              <small>{p.name.replace(/^🤖\s*/, '')}</small>
            </li>
          ))}
        </ul>
        {isHost && (
          <div className="rc-acts">
            {game.bot && n < max && missing <= 0 && (
              <button className="btn btn-ghost" onClick={addBot} data-testid="add-bot">
                + 🤖
              </button>
            )}
            {bots.length > 0 && (
              <button className="btn btn-ghost" onClick={() => link.send({ t: 'kick', playerId: bots.at(-1)!.id })} aria-label={t('room.kick')} data-testid="less-bot">
                − 🤖
              </button>
            )}
            {level && (bots.length > 0 || game.solo) && (
              <button className="btn btn-ghost" onClick={harder} aria-label={t('level.robots')} data-testid="level-next">
                <LevelBars value={now!} of={level.choices.length} />
              </button>
            )}
            {missing > 0 && game.bot ? (
              <button className="btn btn-gold btn-big" onClick={addBot} data-pad-first="" data-testid="need-bot">
                🤖 {t('room.addBot')}
              </button>
            ) : missing > 0 ? (
              <p className="muted">{t(missing === 1 ? 'room.missingOne' : 'room.missingMany', { n: missing })}</p>
            ) : (
              <button className="btn btn-gold btn-big" onClick={() => link.send({ t: 'start' })} data-pad-first="" data-testid="start">
                {t('room.start')}
              </button>
            )}
          </div>
        )}
        <button className="rc-leave" onClick={onLeave} data-testid="lobby-leave">
          {t('pad.leave')}
        </button>
      </Console>
  );
}
