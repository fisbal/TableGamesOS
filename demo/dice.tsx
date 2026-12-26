/** Every kind of dice side by side: plain, picked, hit, missed, rolling and tiny. Open /demo/dice.html on the dev server. */
import { createRoot } from 'react-dom/client';
import '../src/client/styles.css';
import { TIERS } from '../src/shared/dice';
import { Die, TierDie } from '../src/client/ui/Die';

const rolling = location.search.includes('roll');
createRoot(document.getElementById('root')!).render(
  <div style={{ background: '#0f3a2d', padding: 24, display: 'grid', gap: 34, ['--s' as any]: '74px' }}>
    {TIERS.map((name, tier) => (
      <div key={name} style={{ display: 'flex', gap: 30, alignItems: 'center' }}>
        {[1, 2, 3, 4, 5, 6].map((v, i) => (
          <Die key={v} className="die-lg" value={v} tier={tier} index={i} seed={tier * 6 + i} rolling={rolling} />
        ))}
        <Die className="die-lg" value={6} tier={tier} seed={3} state="picked" onClick={() => {}} />
        <Die className="die-lg" value={5} tier={tier} seed={4} state="hit" />
        <Die className="die-lg" value={2} tier={tier} seed={5} state="dim" />
        <TierDie tier={tier} label={name} />
      </div>
    ))}
  </div>,
);
