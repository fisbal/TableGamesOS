/**
 * A small Three.js scene for square-board games (chess, checkers).
 * It draws a wooden board with a gold inlay, keeps one mesh per piece,
 * animates moves (slides, knight arcs, multi-jump hops, captures that sink away),
 * shows highlights, and turns taps into square numbers.
 *
 * Squares: index = row * n + col, row 0 = the bottom edge from White's side (a1 = 0).
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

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
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.className = 'board3d-canvas';
    host.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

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

    this.scene.add(new THREE.HemisphereLight(0xfff4de, 0x1a3a2c, 0.55));
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.1);
    sun.position.set(-n * 0.45, n * 1.3, n * 0.7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -n * 0.8;
    sc.right = sc.top = n * 0.8;
    sc.near = 1;
    sc.far = n * 4;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    this.scene.add(sun);

    this.boardMesh = this.buildBoard(theme);
    this.hl.position.y = 0.002;
    this.scene.add(this.hl);
    this.dotTex = this.track(markTexture('dot'));
    this.ringTex = this.track(markTexture('ring'));
    this.glowTex = this.track(markTexture('glow'));

    this.setView('3d', false);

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
    if (this.started) this.setView(this.view, false);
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
    this.setView('3d');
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
        woodGrain(g, x, y, px, px, darkSq ? 0.22 : 0.12, (r * 31 + f * 17) % 7);
      }
    const tex = this.track(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const top = new THREE.Mesh(
      new THREE.PlaneGeometry(n, n),
      new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.35 }),
    );
    top.rotation.x = -Math.PI / 2;
    top.receiveShadow = true;
    this.scene.add(top);

    // frame: a raised wooden border with a gold inlay line and engraved coordinates
    const border = 0.62;
    const thick = 0.32;
    const fc = document.createElement('canvas');
    const fpx = 64;
    fc.width = fc.height = Math.round((n + border * 2) * fpx);
    const fg = fc.getContext('2d')!;
    fg.fillStyle = theme.frame;
    fg.fillRect(0, 0, fc.width, fc.height);
    woodGrain(fg, 0, 0, fc.width, fc.height, 0.3, 3);
    const inset = border * fpx;
    fg.strokeStyle = '#d9b44a';
    fg.lineWidth = 3;
    fg.strokeRect(inset - 10, inset - 10, n * fpx + 20, n * fpx + 20);
    fg.lineWidth = 1;
    fg.strokeRect(inset - 16, inset - 16, n * fpx + 32, n * fpx + 32);
    if (theme.coords !== false) {
      fg.fillStyle = 'rgba(242,217,138,.85)';
      fg.font = `600 ${Math.round(fpx * 0.34)}px Cinzel, Georgia, serif`;
      fg.textAlign = 'center';
      fg.textBaseline = 'middle';
      const letters = 'abcdefghijklmnopqrstuvwxyz';
      for (let i = 0; i < n; i++) {
        const x = inset + (i + 0.5) * fpx;
        const label = n <= 8 ? letters[i]! : String(i + 1);
        fg.fillText(label, x, fc.height - inset / 2 + 2);
        fg.save();
        fg.translate(x, inset / 2 - 2);
        fg.rotate(Math.PI);
        fg.fillText(label, 0, 0);
        fg.restore();
        const y = inset + (n - 0.5 - i) * fpx;
        const rl = n <= 8 ? String(i + 1) : letters[i]!.toUpperCase();
        fg.fillText(rl, inset / 2 - 2, y);
        fg.save();
        fg.translate(fc.width - inset / 2 + 2, y);
        fg.rotate(Math.PI);
        fg.fillText(rl, 0, 0);
        fg.restore();
      }
    }
    const ftex = this.track(new THREE.CanvasTexture(fc));
    ftex.colorSpace = THREE.SRGBColorSpace;
    const frameMat = new THREE.MeshPhysicalMaterial({ map: ftex, roughness: 0.38, clearcoat: 0.7, clearcoatRoughness: 0.25 });
    const sideMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(theme.frame).multiplyScalar(0.7), roughness: 0.45, clearcoat: 0.6 });
    const size = n + border * 2;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(size, thick, size), [sideMat, sideMat, frameMat, sideMat, sideMat, sideMat]);
    frame.position.y = -thick / 2 - 0.001;
    frame.receiveShadow = true;
    frame.castShadow = true;
    this.scene.add(frame);

    // soft shadow on the table felt (the page's own green felt shows through)
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(n * 4, n * 4), new THREE.ShadowMaterial({ opacity: 0.35 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -thick - 0.01;
    floor.receiveShadow = true;
    this.scene.add(floor);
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
        }, undefined, true);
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
          if (c.m && !c.m.userData.gone) sinkAway(this, c.m);
        }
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
    if (this.controls.update()) this.dirty = true;
    if (!this.dirty) return;
    this.dirty = false;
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

function woodGrain(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, strength: number, seed: number) {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const lines = Math.max(10, Math.round(w / 6));
  for (let i = 0; i < lines; i++) {
    const yy = y + rnd() * h;
    g.strokeStyle = rnd() < 0.5 ? `rgba(0,0,0,${strength * (0.2 + rnd() * 0.5)})` : `rgba(255,240,210,${strength * (0.15 + rnd() * 0.3)})`;
    g.lineWidth = 0.6 + rnd() * 1.8;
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
