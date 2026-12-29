/**
 * A small Three.js scene for square-board games (chess, checkers).
 * It draws a wooden board with a gold inlay, keeps one mesh per piece,
 * animates moves (slides, knight arcs, multi-jump hops, captures that sink away),
 * shows highlights, and turns taps into square numbers.
 *
 * Squares: index = row * n + col, row 0 = the bottom edge from White's side (a1 = 0).
 */
import { onLight, sharp } from '../light';
import { sfx } from '../sound/sound';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export type PieceFactory = (code: string) => THREE.Object3D;

export interface MoveAnim {
  /** squares the moving piece visits: [from, ..., to] */
  path: number[];
  /** squares whose pieces are taken (removed while the piece passes) */
  captured?: number[];
  /** a second piece moving at the same time (the rook when castling) */
  also?: [number, number];
  /** a knight-style jump: higher arc */
  jump?: boolean;
}

export interface Highlights {
  selected?: number | null;
  /** the square a gamepad points at */
  cursor?: number | null;
  targets?: number[];
  captures?: number[];
  last?: number[];
  check?: number | null;
  movable?: number[];
}

export interface BoardTheme {
  light: string;
  dark: string;
  frame: string;
  coords?: boolean;
  /** Names the saved camera (one per game and board size). */
  id?: string;
}

type Tween = { t0: number; dur: number; step(k: number): void; done?(): void; blocking?: boolean };

const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

export class Board3D {
  readonly n: number;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private host: HTMLElement;
  private factory: PieceFactory;
  private pieces = new Map<number, THREE.Object3D>(); // square -> mesh
  private codes = new Map<number, string>();
  private hl = new THREE.Group();
  private tweens: Tween[] = [];
  private dirty = true;
  private raf = 0;
  private ro: ResizeObserver;
  private ray = new THREE.Raycaster();
  private boardMesh: THREE.Mesh;
  private flipped: boolean;
  private camId: string;
  private textures: THREE.Texture[] = [];
  private dotTex: THREE.Texture;
  private ringTex: THREE.Texture;
  private glowTex: THREE.Texture;
  onSquare: (sq: number) => void = () => {};

  constructor(host: HTMLElement, n: number, factory: PieceFactory, theme: BoardTheme, flipped = false) {
    this.host = host;
    this.n = n;
    this.factory = factory;
    this.flipped = flipped;
    this.camId = theme.id ?? 'board';
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(sharp(2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.className = 'board3d-canvas';
    host.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.scene.environmentIntensity = 0.4;
    // a dim room: the table fades into darkness around a spot-lit board
    const room = new THREE.Color(0x0b0906);
    this.scene.background = room;
    this.scene.fog = new THREE.Fog(room, n * 1.9, n * 4.2);

    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.minPolarAngle = 0.02;
    this.controls.maxPolarAngle = 1.25;
    this.controls.minDistance = n * 0.9;
    this.controls.maxDistance = n * 2.6;
    this.controls.addEventListener('change', () => (this.dirty = true));

    this.scene.add(new THREE.HemisphereLight(0xfff1dc, 0x241a10, 0.22));
    // key light: a warm spot above the board, like a lamp over a games table
    const spot = new THREE.SpotLight(0xffe4bd, 2.1, 0, Math.atan((n * 0.95) / (n * 2)), 0.55, 0);
    spot.position.set(-n * 0.25, n * 2, n * 0.45);
    spot.target.position.set(0, 0, 0);
    spot.castShadow = true;
    spot.shadow.mapSize.setScalar(onLight() ? 1024 : 2048);
    spot.shadow.camera.near = n * 0.8;
    spot.shadow.camera.far = n * 4;
    spot.shadow.bias = -0.0003;
    spot.shadow.normalBias = 0.02;
    spot.shadow.radius = 4;
    this.scene.add(spot, spot.target);
    // soft fill from the other side so dark pieces keep their shape
    const fill = new THREE.DirectionalLight(0xcfe0ff, 0.55);
    fill.position.set(n, n * 0.8, -n * 0.6);
    this.scene.add(fill);
    const rim = new THREE.DirectionalLight(0xffd9a0, 0.4);
    rim.position.set(0, n * 0.5, -n * 1.5);
    this.scene.add(rim);

    this.boardMesh = this.buildBoard(theme);
    this.hl.position.y = 0.002;
    this.scene.add(this.hl);
    this.dotTex = this.track(markTexture('dot'));
    this.ringTex = this.track(markTexture('ring'));
    this.glowTex = this.track(markTexture('glow'));

    this.setView('3d', false);
    this.restoreLock();

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    this.bindPointer();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      this.tick(now);
    };
    this.raf = requestAnimationFrame(loop);
    (host as unknown as { board3d?: Board3D }).board3d = this; // lets the live checks find squares on screen
  }

  /** Where a square's centre is on the page (for tests and tooltips). */
  screenOf(sq: number, lift = 0.02): { x: number; y: number } {
    const p = this.pos(sq);
    p.y = lift;
    p.project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
  }

  /* ---------------------------------------------------------------- layout */

  /** World position of the centre of a square. */
  pos(sq: number): THREE.Vector3 {
    const n = this.n;
    const col = sq % n, row = Math.floor(sq / n);
    return new THREE.Vector3(col - (n - 1) / 2, 0, (n - 1) / 2 - row);
  }

  private resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 0.8 ? 44 : 36;
    this.camera.updateProjectionMatrix();
    this.controls.maxDistance = this.n * 4;
    if (this.started && !this.locked) this.setView(this.view, false);
    this.dirty = true;
  }

  private view: '3d' | 'top' = '3d';
  private started = false;

  /** Camera spot for a view: as close as possible while the whole board (and tall pieces) stays in frame. */
  private viewPos(view: '3d' | 'top'): THREE.Vector3 {
    const n = this.n;
    const side = this.flipped ? -1 : 1;
    const narrow = this.camera.aspect < 1.05;
    const dir = (view === 'top' ? new THREE.Vector3(0, 1, 0.0008 * side) : narrow ? new THREE.Vector3(0, 1.8, 0.74 * side) : new THREE.Vector3(0, 1.12, 0.92 * side)).normalize();
    const half = n / 2 + 0.62;
    const pts: THREE.Vector3[] = [];
    for (const x of [-half, half]) for (const z of [-half, half]) pts.push(new THREE.Vector3(x, 0, z), new THREE.Vector3(x * 0.92, 1.2, z * 0.92));
    const cam = this.camera.clone();
    const fits = (d: number) => {
      cam.position.copy(dir).multiplyScalar(d);
      cam.lookAt(0, 0, 0);
      cam.updateMatrixWorld();
      cam.updateProjectionMatrix();
      return pts.every((p) => {
        const q = p.clone().project(cam);
        return Math.abs(q.x) < 0.96 && Math.abs(q.y) < 0.94 && q.z < 1;
      });
    };
    let lo = n * 0.6, hi = n * 6;
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    return dir.multiplyScalar(hi);
  }

  /** '3d' = seated view from your side, 'top' = straight above. */
  setView(view: '3d' | 'top', animate = true) {
    if (this.locked && view === this.view) return; // keep the locked camera
    if (this.locked) this.setLocked(false);
    this.view = view;
    this.started = true;
    const target = this.viewPos(view);
    this.controls.minDistance = Math.min(this.n * 0.9, target.length() * 0.6);
    if (!animate) {
      this.camera.position.copy(target);
      this.controls.target.set(0, 0, 0);
      this.controls.update();
      this.dirty = true;
      return;
    }
    const start = this.camera.position.clone();
    this.tween(700, (k) => {
      this.camera.position.lerpVectors(start, target, ease(k));
      this.camera.lookAt(0, 0, 0);
      this.controls.update();
    });
  }

  setFlipped(f: boolean) {
    if (f === this.flipped) return;
    this.flipped = f;
    if (this.locked) {
      // same seat on the other side of the table
      const mirror = (v: THREE.Vector3) => v.set(-v.x, v.y, -v.z);
      mirror(this.camera.position);
      mirror(this.controls.target);
      this.controls.update();
      this.dirty = true;
      return;
    }
    this.setView('3d');
  }

  /* ----------------------------------------------------------- camera lock */

  /** True while the player has frozen the camera where they like it. */
  locked = false;
  private get lockKey() {
    return `tgos.cam3d.${this.camId}.${this.n}`;
  }

  /** Freezes (or frees) the camera. A frozen camera is saved and comes back next game. */
  setLocked(on: boolean) {
    this.locked = on;
    this.controls.enabled = !on;
    try {
      if (!on) localStorage.removeItem(this.lockKey);
      else {
        // saved as seen from the light side, so it works whichever colour you play
        const k = this.flipped ? -1 : 1;
        const p = this.camera.position, t = this.controls.target;
        localStorage.setItem(this.lockKey, JSON.stringify({ p: [p.x * k, p.y, p.z * k], t: [t.x * k, t.y, t.z * k] }));
      }
    } catch {
      /* private mode: the lock still works for this game */
    }
  }

  private restoreLock() {
    let saved: { p: number[]; t: number[] } | null = null;
    try {
      saved = JSON.parse(localStorage.getItem(this.lockKey) || 'null');
    } catch {
      saved = null;
    }
    if (!saved || saved.p?.length !== 3 || saved.t?.length !== 3) return;
    const k = this.flipped ? -1 : 1;
    this.camera.position.set(saved.p[0]! * k, saved.p[1]!, saved.p[2]! * k);
    this.controls.target.set(saved.t[0]! * k, saved.t[1]!, saved.t[2]! * k);
    this.controls.update();
    this.locked = true;
    this.controls.enabled = false;
    this.dirty = true;
  }

  /* ------------------------------------------------------------------ board */

  private track<T extends THREE.Texture>(t: T): T {
    this.textures.push(t);
    return t;
  }

  private buildBoard(theme: BoardTheme): THREE.Mesh {
    const n = this.n;
    const px = 96;
    const c = document.createElement('canvas');
    c.width = c.height = n * px;
    const g = c.getContext('2d')!;
    for (let r = 0; r < n; r++)
      for (let f = 0; f < n; f++) {
        const darkSq = (r + f) % 2 === 0; // a1 is dark
        g.fillStyle = darkSq ? theme.dark : theme.light;
        const x = f * px, y = (n - 1 - r) * px;
        g.fillRect(x, y, px, px);
        // gentle tone change from square to square, like real veneer
        const tone = ((r * 7 + f * 13) % 5) / 5 - 0.4;
        g.fillStyle = tone > 0 ? `rgba(255,240,210,${tone * 0.08})` : `rgba(40,20,5,${-tone * 0.1})`;
        g.fillRect(x, y, px, px);
        woodGrain(g, x, y, px, px, darkSq ? 0.12 : 0.05, (r * 31 + f * 17) % 7, (r + f) % 2 === 0);
      }
    const tex = this.track(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const top = new THREE.Mesh(
      new THREE.PlaneGeometry(n, n),
      new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.55, clearcoat: 0.3, clearcoatRoughness: 0.35 }),
    );
    top.rotation.x = -Math.PI / 2;
    top.receiveShadow = true;
    this.scene.add(top);

    // frame: a raised, beveled walnut border around the squares, with engraved coordinates
    const border = 0.62;
    const thick = 0.32;
    const size = n + border * 2;
    const fc = document.createElement('canvas');
    const fpx = 64;
    fc.width = fc.height = Math.round(size * fpx);
    const fg = fc.getContext('2d')!;
    fg.fillStyle = theme.frame;
    fg.fillRect(0, 0, fc.width, fc.height);
    // grain runs along each side of the frame, mitred at the corners
    const inset = border * fpx;
    for (const side of [0, 1, 2, 3]) {
      fg.save();
      fg.beginPath();
      const W = fc.width;
      const tri = [[[0, 0], [W, 0], [W - inset, inset], [inset, inset]], [[W, 0], [W, W], [W - inset, W - inset], [W - inset, inset]], [[W, W], [0, W], [inset, W - inset], [W - inset, W - inset]], [[0, W], [0, 0], [inset, inset], [inset, W - inset]]][side]!;
      tri.forEach(([x, y], i) => (i ? fg.lineTo(x!, y!) : fg.moveTo(x!, y!)));
      fg.closePath();
      fg.clip();
      woodGrain(fg, 0, 0, W, W, 0.28, side + 3, side % 2 === 1);
      fg.restore();
      fg.strokeStyle = 'rgba(0,0,0,.35)';
      fg.lineWidth = 1.5;
      fg.beginPath();
      fg.moveTo(tri[0]![0]!, tri[0]![1]!);
      fg.lineTo(tri[3]![0]!, tri[3]![1]!);
      fg.stroke();
    }
    if (theme.coords !== false) {
      fg.fillStyle = 'rgba(232,205,160,.55)';
      fg.font = `600 ${Math.round(fpx * 0.3)}px Figtree, 'Segoe UI', sans-serif`;
      fg.textAlign = 'center';
      fg.textBaseline = 'middle';
      const letters = 'abcdefghijklmnopqrstuvwxyz';
      for (let i = 0; i < n; i++) {
        const x = inset + (i + 0.5) * fpx;
        const label = n <= 8 ? letters[i]! : String(i + 1);
        fg.fillText(label, x, fc.height - inset / 2);
        fg.save();
        fg.translate(x, inset / 2);
        fg.rotate(Math.PI);
        fg.fillText(label, 0, 0);
        fg.restore();
        const y = inset + (n - 0.5 - i) * fpx;
        const rl = n <= 8 ? String(i + 1) : letters[i]!.toUpperCase();
        fg.fillText(rl, inset / 2, y);
        fg.save();
        fg.translate(fc.width - inset / 2, y);
        fg.rotate(Math.PI);
        fg.fillText(rl, 0, 0);
        fg.restore();
      }
    }
    const ftex = this.track(new THREE.CanvasTexture(fc));
    ftex.colorSpace = THREE.SRGBColorSpace;
    ftex.repeat.set(1 / size, 1 / size);
    ftex.offset.set(0.5, 0.5);
    ftex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const frameMat = new THREE.MeshPhysicalMaterial({ map: ftex, roughness: 0.48, clearcoat: 0.4, clearcoatRoughness: 0.3 });
    const sideMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(theme.frame).multiplyScalar(0.85), roughness: 0.5, clearcoat: 0.4 });
    const outer = new THREE.Shape();
    const h = size / 2 - 0.04, hole = n / 2 + 0.01;
    outer.moveTo(-h, -h);
    outer.lineTo(h, -h);
    outer.lineTo(h, h);
    outer.lineTo(-h, h);
    outer.closePath();
    const inner = new THREE.Path();
    inner.moveTo(-hole, -hole);
    inner.lineTo(-hole, hole);
    inner.lineTo(hole, hole);
    inner.lineTo(hole, -hole);
    inner.closePath();
    outer.holes.push(inner);
    const rimGeo = new THREE.ExtrudeGeometry(outer, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.035, bevelSegments: 3, curveSegments: 1 });
    rimGeo.rotateX(-Math.PI / 2);
    const rim = new THREE.Mesh(rimGeo, [frameMat, sideMat]);
    rim.position.y = -0.09;
    rim.castShadow = rim.receiveShadow = true;
    this.scene.add(rim);
    const base = new THREE.Mesh(new THREE.BoxGeometry(size - 0.1, thick - 0.06, size - 0.1), sideMat);
    base.position.y = -thick / 2 - 0.04;
    base.receiveShadow = true;
    this.scene.add(base);

    // a plinth under the frame, and the table itself
    const plinth = new THREE.Mesh(new RoundedBoxGeometry(size + 0.36, 0.16, size + 0.36, 4, 0.07), new THREE.MeshPhysicalMaterial({ color: new THREE.Color(theme.frame).multiplyScalar(0.55), roughness: 0.4, clearcoat: 0.8 }));
    plinth.position.y = -thick - 0.08 + 0.02;
    plinth.castShadow = plinth.receiveShadow = true;
    this.scene.add(plinth);
    const tc = document.createElement('canvas');
    tc.width = tc.height = 1024;
    const tg = tc.getContext('2d')!;
    const planks = 6;
    for (let i = 0; i < planks; i++) {
      const y = (i * tc.height) / planks;
      tg.fillStyle = ['#22150c', '#1e1209', '#25170d', '#1c1108', '#21140b', '#1b1007'][i]!;
      tg.fillRect(0, y, tc.width, tc.height / planks);
      woodGrain(tg, 0, y, tc.width, tc.height / planks, 0.14, i + 2);
      tg.fillStyle = 'rgba(0,0,0,.55)';
      tg.fillRect(0, y, tc.width, 2);
    }
    const ttex = this.track(new THREE.CanvasTexture(tc));
    ttex.colorSpace = THREE.SRGBColorSpace;
    ttex.wrapS = ttex.wrapT = THREE.RepeatWrapping;
    ttex.repeat.set(3, 3);
    ttex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const table = new THREE.Mesh(new THREE.PlaneGeometry(n * 10, n * 10), new THREE.MeshPhysicalMaterial({ map: ttex, roughness: 0.62, clearcoat: 0.25, clearcoatRoughness: 0.5 }));
    table.rotation.x = -Math.PI / 2;
    table.rotation.z = 0.12;
    table.position.y = -thick - 0.16 + 0.02;
    table.receiveShadow = true;
    this.scene.add(table);
    return top;
  }

  /* ----------------------------------------------------------------- pieces */

  private place(sq: number, code: string) {
    const m = this.factory(code);
    m.position.copy(this.pos(sq));
    m.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    m.userData.code = code;
    this.scene.add(m);
    this.pieces.set(sq, m);
    this.codes.set(sq, code);
    return m;
  }

  private drop(sq: number) {
    const m = this.pieces.get(sq);
    if (!m) return;
    this.scene.remove(m);
    this.pieces.delete(sq);
    this.codes.delete(sq);
  }

  /**
   * Bring the pieces in line with `board` (one code or null per square).
   * With `anim`, the move is played out first, then anything still different is fixed up.
   */
  sync(board: (string | null)[], anim?: MoveAnim | null) {
    const finish = () => {
      for (let sq = 0; sq < board.length; sq++) {
        const want = board[sq];
        const have = this.codes.get(sq);
        if (want === (have ?? null)) continue;
        this.drop(sq);
        if (want) {
          const m = this.place(sq, want);
          if (anim) popIn(this, m);
        }
      }
      this.dirty = true;
    };
    if (!anim || !this.pieces.get(anim.path[0]!)) return finish();

    const mover = this.pieces.get(anim.path[0]!)!;
    const code = this.codes.get(anim.path[0]!)!;
    this.pieces.delete(anim.path[0]!);
    this.codes.delete(anim.path[0]!);
    const caps = (anim.captured ?? []).map((sq) => {
      const m = this.pieces.get(sq);
      this.pieces.delete(sq);
      this.codes.delete(sq);
      return { sq, m };
    });
    if (anim.also) {
      const [a, b] = anim.also;
      const rook = this.pieces.get(a);
      if (rook) {
        this.pieces.delete(a);
        this.codes.delete(a);
        this.pieces.set(b, rook);
        this.codes.set(b, rook.userData.code);
        const s = rook.position.clone(), e = this.pos(b);
        this.tween(520, (k) => {
          rook.position.lerpVectors(s, e, ease(k));
          rook.position.y = Math.sin(Math.PI * k) * 0.35;
        }, () => sfx('wood', { vol: 0.8 }), true);
      }
    }
    const legs = anim.path.slice(1);
    const legDur = anim.path.length > 2 ? 380 : anim.jump ? 560 : 480;
    const runLeg = (i: number) => {
      const from = mover.position.clone();
      const to = this.pos(legs[i]!);
      const dist = from.distanceTo(to);
      const lift = anim.jump ? 0.9 : anim.path.length > 2 ? 0.55 : Math.min(0.15 + dist * 0.06, 0.5);
      // take any captured piece that lies between these two squares
      const passed = caps.filter(({ sq }) => between(this.pos(sq), from, to));
      this.tween(legDur, (k) => {
        const e = ease(k);
        mover.position.lerpVectors(from, to, e);
        mover.position.y = Math.sin(Math.PI * e) * lift;
      }, () => {
        for (const c of passed.length ? passed : i === legs.length - 1 ? caps : []) {
          if (c.m && !c.m.userData.gone) sinkAway(this, c.m), sfx('take');
        }
        sfx('wood');
        if (i + 1 < legs.length) runLeg(i + 1);
        else {
          landBump(this, mover);
          this.pieces.set(legs[legs.length - 1]!, mover);
          this.codes.set(legs[legs.length - 1]!, code);
          finish();
        }
      }, true);
    };
    runLeg(0);
  }

  /* ------------------------------------------------------------- highlights */

  setHighlights(h: Highlights) {
    for (const c of [...this.hl.children]) {
      this.hl.remove(c);
      ((c as THREE.Mesh).material as THREE.Material).dispose();
      (c as THREE.Mesh).geometry.dispose();
    }
    const geo = (s: number) => new THREE.PlaneGeometry(s, s).rotateX(-Math.PI / 2);
    const add = (sq: number, mat: THREE.Material, size = 1, y = 0.004) => {
      const m = new THREE.Mesh(geo(size), mat);
      m.position.copy(this.pos(sq));
      m.position.y = y;
      m.renderOrder = 2;
      this.hl.add(m);
      return m;
    };
    const tint = (color: number, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
    for (const sq of h.last ?? []) add(sq, tint(0xf2c94c, 0.28));
    for (const sq of h.movable ?? []) add(sq, tint(0xf2d98a, 0.12));
    if (h.selected != null) {
      add(h.selected, tint(0xf6dc86, 0.5));
      add(h.selected, new THREE.MeshBasicMaterial({ map: this.glowTex, color: 0xf6dc86, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), 1.5, 0.006);
    }
    if (h.check != null) add(h.check, new THREE.MeshBasicMaterial({ map: this.glowTex, color: 0xff3b30, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), 1.25, 0.006);
    for (const sq of h.targets ?? []) add(sq, new THREE.MeshBasicMaterial({ map: this.dotTex, color: 0xf6dc86, transparent: true, depthWrite: false }), 1, 0.008);
    if (h.cursor != null) {
      add(h.cursor, tint(0x12a8e8, 0.62), 1, 0.007);
      add(h.cursor, new THREE.MeshBasicMaterial({ map: this.ringTex, color: 0x7fe6ff, transparent: true, depthWrite: false }), 1.25, 0.01);
    }
    for (const sq of h.captures ?? []) add(sq, new THREE.MeshBasicMaterial({ map: this.ringTex, color: 0xf6dc86, transparent: true, depthWrite: false }), 1, 0.008);
    // selected piece rises a little
    for (const [sq, m] of this.pieces) {
      const want = sq === h.selected ? 0.18 : 0;
      if (Math.abs(m.position.y - want) > 0.001 && !this.busy) {
        const s = m.position.y;
        this.tween(180, (k) => (m.position.y = s + (want - s) * ease(k)));
      }
    }
    this.dirty = true;
  }

  /* ------------------------------------------------------------------ input */

  private bindPointer() {
    const el = this.renderer.domElement;
    let down: { x: number; y: number; id: number } | null = null;
    el.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY, id: e.pointerId }));
    el.addEventListener('pointerup', (e) => {
      if (!down || down.id !== e.pointerId) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (moved > 8) return; // that was a drag to turn the board
      const sq = this.pick(e.clientX, e.clientY);
      if (sq !== null) this.onSquare(sq);
    });
  }

  private pick(x: number, y: number): number | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), this.camera);
    const meshes: THREE.Object3D[] = [];
    for (const m of this.pieces.values()) meshes.push(m);
    const hitPiece = this.ray.intersectObjects(meshes, true)[0];
    if (hitPiece) {
      let o: THREE.Object3D | null = hitPiece.object;
      while (o && !this.isPiece(o)) o = o.parent;
      if (o) for (const [sq, m] of this.pieces) if (m === o) return sq;
    }
    const hit = this.ray.intersectObject(this.boardMesh)[0];
    if (!hit) return null;
    const n = this.n;
    const col = Math.floor(hit.point.x + n / 2);
    const row = Math.floor(n / 2 - hit.point.z);
    if (col < 0 || col >= n || row < 0 || row >= n) return null;
    return row * n + col;
  }

  private isPiece(o: THREE.Object3D) {
    for (const m of this.pieces.values()) if (m === o) return true;
    return false;
  }

  /* ------------------------------------------------------------------ frame */

  /** Animate over `dur` ms. Blocking tweens (pieces moving) make `busy` true so taps wait. */
  tween(dur: number, step: (k: number) => void, done?: () => void, blocking = false) {
    this.tweens.push({ t0: performance.now(), dur, step, done, blocking });
    this.dirty = true;
  }

  get busy() {
    return this.tweens.some((t) => t.blocking);
  }

  private tick(now: number) {
    if (this.tweens.length) {
      const live = this.tweens;
      this.tweens = [];
      const keep: Tween[] = [];
      for (const tw of live) {
        const k = Math.min(1, (now - tw.t0) / tw.dur);
        tw.step(k);
        if (k < 1) keep.push(tw);
        else tw.done?.();
      }
      this.tweens = keep.concat(this.tweens);
      this.dirty = true;
    }
    if (!this.locked && this.controls.update()) this.dirty = true; // a locked camera does not drift
    if (!this.dirty) return;
    this.dirty = false;
    const fog = this.scene.fog as THREE.Fog | null;
    if (fog) {
      // the board always stays clear; only the table beyond it fades into the dark
      const d = this.camera.position.length();
      fog.near = d + this.n * 0.8;
      fog.far = d + this.n * 3.2;
    }
    this.renderer.render(this.scene, this.camera);
  }

  addToScene(o: THREE.Object3D) {
    this.scene.add(o);
    this.dirty = true;
  }

  removeFromScene(o: THREE.Object3D) {
    this.scene.remove(o);
    this.dirty = true;
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.controls.dispose();
    const shared = (o: THREE.Object3D | null): boolean => !!o && (o.userData.shared || shared(o.parent));
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !shared(m)) {
        m.geometry.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((x) => x.dispose());
      }
    });
    this.textures.forEach((t) => t.dispose());
    this.scene.environment?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}

/* ------------------------------------------------------------------ helpers */

function between(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3) {
  const ab = b.clone().sub(a), ap = p.clone().sub(a);
  const t = ap.dot(ab) / ab.lengthSq();
  if (t <= 0 || t >= 1) return false;
  return a.clone().addScaledVector(ab, t).setY(0).distanceTo(p.clone().setY(0)) < 0.2;
}

function sinkAway(b: Board3D, m: THREE.Object3D) {
  m.userData.gone = true;
  const s = m.position.clone();
  const side = s.x >= 0 ? 1 : -1;
  m.traverse((o) => {
    const mat = (o as THREE.Mesh).material as THREE.Material | undefined;
    if (mat && !Array.isArray(mat)) {
      (o as THREE.Mesh).material = mat.clone();
      ((o as THREE.Mesh).material as THREE.Material).transparent = true;
    }
  });
  b.tween(620, (k) => {
    m.position.set(s.x + side * k * 0.6, s.y + Math.sin(Math.PI * k) * 0.8 - k * 0.6, s.z);
    m.rotation.z = -side * k * 1.2;
    m.scale.setScalar(1 - k * 0.6);
    m.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (mat && !Array.isArray(mat)) mat.opacity = 1 - k;
    });
  }, () => b.removeFromScene(m));
}

function landBump(b: Board3D, m: THREE.Object3D) {
  b.tween(220, (k) => {
    const s = 1 + Math.sin(Math.PI * k) * 0.06;
    m.scale.set(1 + (s - 1) * 0.5, 2 - s, 1 + (s - 1) * 0.5);
    m.position.y = 0;
  }, () => m.scale.setScalar(1));
}

function popIn(b: Board3D, m: THREE.Object3D) {
  m.scale.setScalar(0.01);
  b.tween(380, (k) => m.scale.setScalar(Math.max(0.01, 1 + Math.sin(Math.PI * k) * 0.25 * (1 - k) - (1 - ease(k)))));
}

export function woodGrain(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, strength: number, seed: number, vertical = false) {
  g.save();
  if (vertical) {
    // grain running the other way (parquet look): draw rotated about the square's centre
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.translate(x + w / 2, y + h / 2);
    g.rotate(Math.PI / 2);
    g.translate(-(x + w / 2), -(y + h / 2));
  }
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const lines = Math.max(10, Math.round(w / 6));
  for (let i = 0; i < lines; i++) {
    const yy = y + rnd() * h;
    g.strokeStyle = rnd() < 0.5 ? `rgba(0,0,0,${strength * (0.2 + rnd() * 0.5)})` : `rgba(255,240,210,${strength * (0.15 + rnd() * 0.3)})`;
    g.lineWidth = 0.5 + rnd() * 1.2;
    g.beginPath();
    g.moveTo(x, yy);
    const amp = 2 + rnd() * 5, freq = 0.01 + rnd() * 0.03, ph = rnd() * 6;
    for (let xx = 0; xx <= w; xx += 8) g.lineTo(x + xx, yy + Math.sin(xx * freq + ph) * amp);
    g.stroke();
  }
  g.restore();
}

function markTexture(kind: 'dot' | 'ring' | 'glow'): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  if (kind === 'dot') {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 22);
    r.addColorStop(0, 'rgba(255,255,255,.95)');
    r.addColorStop(0.75, 'rgba(255,255,255,.85)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.beginPath();
    g.arc(64, 64, 22, 0, Math.PI * 2);
    g.fill();
  } else if (kind === 'ring') {
    g.strokeStyle = 'rgba(255,255,255,.9)';
    g.lineWidth = 9;
    g.beginPath();
    g.arc(64, 64, 52, 0, Math.PI * 2);
    g.stroke();
  } else {
    const r = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.5, 'rgba(255,255,255,.55)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
