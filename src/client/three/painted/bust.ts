/** A painted person in a 3D scene: a flat figure coming out of a round gold badge, standing on its edge. They look towards +z. */
import * as THREE from 'three';
import { avatarDef, AVATARS } from '../../../shared/avatars';
import { BADGE, facePic, FACES, painting, PATCH, picture, type Face } from '../../ui/portraits';
import { canvas, texture } from '../podium/kit';

type Pics = Record<'smile' | Face, HTMLImageElement>;
const SIZE = 640;
/** side of the picture in metres; the badge is 0.84 of it wide */
const TALL = 1.36;
/** the height of the top of the head, of the mouth and of the collar */
export const BUST = { top: TALL * 0.93, chest: TALL * 0.2 };

const known = (word?: string) => (avatarDef(word) ?? AVATARS[0]!).id;
export async function loadPerson(word?: string): Promise<Pics> {
  const id = known(word);
  const all = await Promise.all([picture(painting(id)), ...FACES.map((f) => picture(facePic(id, f)))]);
  return Object.fromEntries((['smile', ...FACES] as const).map((k, i) => [k, all[i]!])) as Pics;
}

export class Bust {
  root = new THREE.Group();
  /** leans and turns; the feet of the badge stay where they are */
  lean = { x: 0, y: 0, z: 0 };
  /** 0 = in the dark, 1 = as painted */
  lit = 1;
  private body = new THREE.Group();
  private mats: THREE.MeshBasicMaterial[] = [];
  private gold: THREE.MeshStandardMaterial;
  private ctx: CanvasRenderingContext2D;
  private map: THREE.CanvasTexture;
  private shown: string | null = null;
  private wanted: 'smile' | Face = 'smile';
  private t: number;

  constructor(private pics: Pics, word: string | undefined, phase = 0) {
    this.t = phase * 2.1;
    const def = avatarDef(known(word))!;
    const r = BADGE.r * TALL;
    const [pc, pg] = canvas(SIZE, SIZE);
    this.ctx = pg;
    this.map = texture(pc);
    this.draw();
    const flat = (map: THREE.Texture, w: number) => {
      const m = new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.04, toneMapped: false, shadowSide: THREE.DoubleSide });
      this.mats.push(m);
      const q = new THREE.Mesh(new THREE.PlaneGeometry(w, w), m);
      q.castShadow = true;
      return q;
    };
    // the badge: the player's colour, lighter behind the head
    const [bc, bg] = canvas(256, 256);
    const c = new THREE.Color(def.color), hex = (k: number, to: number) => '#' + c.clone().lerp(new THREE.Color(to), k).getHexString();
    const g = bg.createRadialGradient(128, 90, 0, 128, 120, 150);
    g.addColorStop(0, hex(0.45, 0xffffff));
    g.addColorStop(0.45, hex(0, 0));
    g.addColorStop(1, hex(0.7, 0x0b0a08));
    bg.fillStyle = g;
    bg.beginPath();
    bg.arc(128, 128, 127, 0, 7);
    bg.fill();
    const back = flat(texture(bc), r * 2);
    back.position.set(0, r, -0.012);
    this.gold = new THREE.MeshStandardMaterial({ color: 0xffc64a, metalness: 0.92, roughness: 0.22 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.02, 20, 96), this.gold);
    ring.position.y = r;
    ring.castShadow = true;
    const who = flat(this.map, TALL);
    who.position.set(0, r + (BADGE.y - 0.5) * TALL, 0.03);
    who.renderOrder = 1;
    this.body.add(back, ring, who);
    this.root.add(this.body);
  }

  face(f: 'smile' | Face) {
    this.wanted = f;
  }

  private draw() {
    const f = this.wanted === 'smile' && this.t % 3.7 > 3.58 ? 'blink' : this.wanted;
    if (f === this.shown) return;
    this.shown = f;
    const g = this.ctx;
    g.clearRect(0, 0, SIZE, SIZE);
    g.save();
    g.beginPath();
    g.rect(0, 0, SIZE, BADGE.y * SIZE);
    g.arc(BADGE.x * SIZE, BADGE.y * SIZE, BADGE.r * SIZE * 0.985, 0, Math.PI);
    g.clip();
    g.drawImage(this.pics.smile, 0, 0, SIZE, SIZE);
    if (f !== 'smile') g.drawImage(this.pics[f], PATCH.x * SIZE, PATCH.y * SIZE, PATCH.w * SIZE, PATCH.w * SIZE);
    g.restore();
    this.map.needsUpdate = true;
  }

  update(dt: number) {
    this.t += dt;
    this.draw();
    const { x, y, z } = this.lean;
    this.body.rotation.set(x, y + Math.sin(this.t * 0.9) * 0.07, z + Math.sin(this.t * 1.3) * 0.018);
    this.mats.forEach((m) => m.color.setScalar(this.lit));
    this.gold.envMapIntensity = 0.78 * this.lit;
  }

  dispose() {
    this.map.dispose();
  }
}
