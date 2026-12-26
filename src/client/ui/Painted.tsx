import { avatarDef } from '../../shared/avatars';
import { facePic, FACES, painting, type Face } from './portraits';

/** A painted person coming out of their round badge. `face`: null = the smile of the portrait. */
export function Painted({ who, face }: { who: string; face: Face | null }) {
  return (
    <span className="who" style={{ ['--c' as any]: avatarDef(who)?.color }}>
      <span className="who-badge" />
      <span className="who-pic">
        <img src={painting(who)} alt="" draggable={false} />
        {FACES.map((f) => (
          <img key={f} className={'who-face' + (f === face ? ' is-on' : '')} src={facePic(who, f)} alt="" draggable={false} />
        ))}
      </span>
    </span>
  );
}
