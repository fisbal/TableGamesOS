/** The show after a great move, alone: brag.html?a=rex&from=-1. window.show.seek(t, dt) shows a moment. */
import { Brag } from '../src/client/three/body/brag';
const q = new URLSearchParams(location.search);
(window as any).show = await Brag.create(document.getElementById('h')!, { avatar: q.get('a') ?? 'rex', from: q.get('from') === '1' ? 1 : -1, dance: (q.get('dance') ?? 'shake') as never, onBeat() {} });
