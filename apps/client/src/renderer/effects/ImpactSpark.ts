import { Graphics } from 'pixi.js';
import type { HitEventData } from '@smash/shared';

export type Contact = NonNullable<HitEventData['contact']>;
const LIFE = 10;
const stampSize: Record<Contact, number> = { light:0.69, heavy:0.61, block:1, parry:0.78 };
const ink = 0x2a152a;
const paper = 0xfff9da;

// The silhouette identifies the contact even with colour and sound turned off.
function stamp(g: Graphics, kind: Contact): void {
  const shape = (points: number[], color: number, border = 2) => {
    g.poly(points).fill(color).stroke({color: ink, width: border, join: 'round'});
  };
  const diamond = (x: number, y: number, r: number, color: number) =>
    shape([x, y-r, x+r*0.55, y, x, y+r, x-r*0.55, y], color, 1.5);
  if (kind === 'block') {
    // Broken hexagonal rim leaves the guard and its health colour visible.
    for (const sign of [-1, 1]) {
      const bracket = [sign*6,-39, sign*34,-22, sign*34,20, sign*8,38,
        sign*8,31, sign*26,16, sign*26,-18, sign*6,-32];
      shape(bracket, 0x68f2ed);
      g.moveTo(sign*9,-36).lineTo(sign*31,-21).lineTo(sign*31,-6)
        .stroke({color:paper, width:2, cap:'round'});
    }
  } else if (kind === 'parry') {
    g.circle(0,0,32).stroke({color:ink,width:5});
    g.circle(0,0,32).stroke({color:paper,width:2.5});
    shape([0,-51, 7,-9, 46,0, 7,9, 0,51, -7,9, -46,0, -7,-9], 0xffbd34);
    g.poly([0,-32, 4,-4, 29,0, 4,4, 0,32, -4,4, -29,0, -4,-4]).fill(0xffffff);
    diamond(25,-25,8,paper);
    diamond(-25,25,8,paper);
  } else if (kind === 'heavy') {
    shape([-53,26,-19,-2,-32,-14,-10,-12,-6,-40,5,-17,42,-36,22,-10,
      52,-5,17,7,24,27,4,15,-17,38,-12,14], 0xff563b, 2.5);
    shape([-33,16,-8,-3,-16,-9,-1,-7,1,-21,5,-8,27,-21,12,-5,
      29,-3,8,4,13,14,1,8,-9,22,-5,8],0xffd341,1.4);
    g.poly([-15,8,-3,-1,-6,-6,2,-3,15,-10,5,0,8,6,1,3,-4,10,-3,4]).fill(paper);
    shape([-48,-18,-27,-16,-37,-10],paper,1.5);
    shape([33,14,53,26,39,24],0xffb434,1.5);
  } else {
    shape([-19,5,-8,-3,-12,-15,0,-9,11,-20,10,-5,22,0,9,6,10,17,-2,10,-15,16,-11,7],paper);
    g.circle(0,0,6).fill(0xffba3a);
    diamond(21,-15,5,0xffce51);
    diamond(-22,14,4,paper);
  }
}

/** A confirmed contact advances once per tick. Predicted contacts can rewind silently. */
export class ImpactSpark {
  readonly container = new Graphics();
  private frame = 0;
  private kind?: Contact;
  private running = false;

  constructor(private readonly motion = true) {}

  get active(): boolean { return this.running; }
  get done(): boolean { return this.frame >= LIFE; }

  start(x: number, y: number, kind: Contact = 'light'): void {
    this.present(x, y, 0, kind);
  }

  present(x: number, y: number, age: number, kind: Contact = 'light'): void {
    if (this.kind !== kind) {
      this.kind = kind;
      this.container.label = 'impact-' + kind;
      stamp(this.container.clear(), kind);
    }
    this.container.position.set(x, y);
    this.frame = Math.max(0, Math.min(LIFE, age));
    this.sample();
  }

  tick(): void {
    if (!this.running) return;
    this.frame++;
    this.sample();
  }

  private sample(): void {
    this.running = !this.done;
    this.container.visible = this.running;
    const t = this.frame / LIFE;
    this.container.alpha = Math.min(1, (1 - t) / 0.7);
    const size = this.kind ? stampSize[this.kind] : 1;
    this.container.scale.set(size * (this.motion ? 0.72 + 0.4 * (1 - (1 - t) ** 5) : 1));
  }

  destroy(): void { this.container.destroy(); }
}
