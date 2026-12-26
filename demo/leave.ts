/** Checks how an android leaves the table in Trento: leave.html?a=rex, then window.show. */
import { Exit } from '../src/client/three/exit/exit';
(window as any).show = await Exit.create(document.getElementById('h')!, { color: '#e8b64a', avatar: new URLSearchParams(location.search).get('a') ?? 'rex', face: 5, onDone() {} });
