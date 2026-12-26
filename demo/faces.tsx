/** Preview page: the same people in two styles, realistic and animated film. Build: PAGE=faces npx vite build -c demo/vite.config.ts */
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import * as THREE from 'three';
import '@fontsource/cinzel/latin-700.css';
import '@fontsource-variable/figtree/wght.css';
import '../src/client/styles.css';
import '../src/client/solo.css';
import './demo.css';
import './faces.css';
import { I18nProvider, useI18n } from '../src/client/i18n';
import { BragShow, SpeechButton, type BragItem } from '../src/client/ui/Brag';
import { LangSwitch } from '../src/client/ui/LangSwitch';
import { avatarDef } from '../src/shared/avatars';
import { Android } from '../src/client/three/avatars/android';
import type { Mood } from '../src/client/three/avatars/face';
import { litScene, tuned } from '../src/client/three/avatars/scene';
import { loadRobot } from '../src/client/three/podium/robot';
import { Human } from '../src/client/three/humans/human';
import { PEOPLE, SKINS, withSkin, type Style } from '../src/client/three/humans/people';

const IDS = Object.keys(PEOPLE), STYLES: Style[] = ['real', 'toon'];
const human = (id: string, style: Style, skin?: string) => Human.make(withSkin(PEOPLE[id]!, skin), avatarDef(id)!.she, style);

/** One portrait that breathes, blinks, looks around and can be turned with a finger. */
function Portrait({ id, style, skin, mood, label }: { id: string; skin?: string; style: Style; mood: Mood; label: string }) {
  const host = useRef<HTMLDivElement>(null);
  const now = useRef<Mood>(mood);
  now.current = mood;
  const [ready, setReady] = useState(false), [failed, setFailed] = useState(false);
  useEffect(() => {
    let off = false, raf = 0, stop = () => {};
    setReady(false);
    Promise.all([loadRobot(), human(id, style, skin)]).then(([gltf, face]) => {
      if (off) return;
      const el = host.current!, r = tuned(new THREE.WebGLRenderer({ antialias: true, alpha: true }));
      r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
      el.appendChild(r.domElement);
      const { scene } = litScene(r, 2048, true), who = new Android(gltf, avatarDef(id)!, face);
      scene.add(who.root);
      const cam = new THREE.PerspectiveCamera(22, 1, 0.05, 30);
      const fit = () => {
        const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight);
        r.setSize(w, h);
        cam.aspect = w / h;
        const d = (style === 'toon' ? 1.75 : 1.5) * Math.max(1, 0.7 / cam.aspect);
        cam.position.set(0, 1.76, d);
        cam.lookAt(0, style === 'toon' ? 1.725 : 1.7, 0);
        cam.updateProjectionMatrix();
      };
      fit();
      const ro = new ResizeObserver(fit);
      ro.observe(el);
      let yaw = 0, held: number | null = null, base = 0, t = 0, last = performance.now();
      const down = (e: PointerEvent) => { held = e.clientX; base = yaw; el.setPointerCapture(e.pointerId); };
      const move = (e: PointerEvent) => { if (held !== null) yaw = Math.max(-2.4, Math.min(2.4, base + (e.clientX - held) * 0.011)); };
      const up = () => (held = null);
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const frame = (n: number) => {
        const dt = Math.min(0.05, (n - last) / 1000);
        last = n;
        t += dt;
        if (held === null) yaw += (0 - yaw) * Math.min(1, dt * 0.9);
        who.root.rotation.y = yaw + (calm ? 0 : Math.sin(t * 0.55) * 0.3);
        who.sway.Head.y = calm ? 0 : -Math.sin(t * 0.55) * 0.14;
        who.sway.Head.z = calm ? 0 : Math.sin(t * 0.8) * 0.04;
        who.gait(0, 0);
        who.update(dt);
        const m = now.current;
        who.mood(m, m === 'talk' ? Math.abs(Math.sin(t * 9) * Math.sin(t * 3.7 + 1)) : 0);
        r.render(scene, cam);
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
      setReady(true);
      stop = () => {
        cancelAnimationFrame(raf);
        ro.disconnect();
        el.removeEventListener('pointerdown', down);
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        who.dispose();
        r.dispose();
        r.forceContextLoss();
        r.domElement.remove();
      };
    }).catch((e) => { console.warn(e); setFailed(true); });
    return () => { off = true; stop(); };
  }, [id, style, skin]);
  return (
    <div className="face-stage" ref={host} role="img" aria-label={label} data-ready={ready}>
      {failed && <p>3D ?</p>}
    </div>
  );
}

function Demo() {
  const { lang } = useI18n();
  const T = (en: string, fr: string) => (lang === 'fr' ? fr : en);
  const [id, setId] = useState('stella'), [mood, setMood] = useState<Mood>('smile');
  const [skins, setSkins] = useState<Record<string, string>>({}), skin = skins[id];
  const [item, setItem] = useState<BragItem | null>(null), [n, setN] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const def = avatarDef(id)!;
  const play = (m: Mood) => {
    clearTimeout(timer.current);
    setMood(m);
    if (m !== 'smile') timer.current = setTimeout(() => setMood('smile'), m === 'talk' ? 2600 : 2000);
  };
  const show = (style: Style) => {
    setN(n + 1);
    setItem({ key: n, avatar: id, name: def.name, from: style === 'real' ? 1 : -1, human: () => human(id, style, skin) });
  };
  const names = { real: T('A · Realistic', 'A · Réaliste'), toon: T('B · Animated film', 'B · Film d’animation') };
  return (
    <main className="demo demo-ava faces">
      <header>
        <div className="demo-tools">
          <LangSwitch />
          <SpeechButton />
        </div>
        <h1>{T('Which face do you prefer?', 'Quel visage préférez-vous ?')}</h1>
        <p>{T('The same person in two styles. Turn the head with your finger.', 'La même personne en deux styles. Tournez la tête avec le doigt.')}</p>
      </header>
      <div className="faces-who" role="group" aria-label={T('Person', 'Personne')}>
        {IDS.map((x) => (
          <button key={x} className={'btn btn-small ' + (x === id ? 'btn-gold' : 'btn-ghost')} aria-pressed={x === id} onClick={() => (setId(x), setMood('smile'))}>
            {avatarDef(x)!.name}
          </button>
        ))}
      </div>
      <div className="faces-skin" role="group" aria-label={T('Skin colour', 'Couleur de peau')}>
        <span>{T('Skin', 'Peau')}</span>
        {SKINS.map((c, i) => (
          <button key={c} style={{ background: c }} aria-label={`${T('Skin colour', 'Couleur de peau')} ${i + 1}`} aria-pressed={c === skin} onClick={() => setSkins({ ...skins, [id]: c })} />
        ))}
      </div>
      <div className="faces-two" style={{ ['--c' as any]: def.color }}>
        {STYLES.map((s) => (
          <section key={s}>
            <h2>{names[s]}</h2>
            <Portrait id={id} skin={skin} style={s} mood={mood} label={`${def.name}, ${names[s]}`} />
            <button className="btn btn-gold" onClick={() => show(s)} data-testid={'show-' + s}>
              {T('See the show', 'Voir le spectacle')}
            </button>
          </section>
        ))}
      </div>
      <div className="faces-moods" role="group" aria-label={T('Expressions', 'Expressions')}>
        {([['smile', T('Smile', 'Sourire')], ['grin', T('Laugh', 'Rire')], ['wink', T('Wink', 'Clin d’œil')], ['kiss', T('Kiss', 'Bisou')], ['talk', T('Talk', 'Parler')], ['sad', T('Sad', 'Triste')]] as [Mood, string][]).map(([m, l]) => (
          <button key={m} className={'btn btn-small ' + (m === mood ? 'btn-gold' : 'btn-ghost')} onClick={() => play(m)}>
            {l}
          </button>
        ))}
      </div>
      {item && <BragShow key={item.key} item={item} onDone={() => setItem(null)} />}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <I18nProvider>
    <Demo />
  </I18nProvider>,
);
