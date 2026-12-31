// The game's picture: one canvas and one renderer for planning, rehearsal and battle. While planning, the
// other rigs stand in the world as the last battle left them; the player's own rig is drawn from the plan.

import { BuildPainter } from '../../render/build';
import type { BuildView } from '../../render/build';
import { Renderer } from '../../render/index';
import { QUALITY } from '../../render/quality';
import type { Frame } from '../../render/rigs';
import { Sprites } from '../../render/sprites';
import { gravityOf, groundOf, missionOf } from '../../sim/index';
import type { Combat, MatchState, MissionRun, Ruin } from '../../sim/index';
import { addRig, createWorld } from '../../sim/physics';
import type { World } from '../../sim/physics';

/** The players as the picture shows them, by seat. `you`: -1 for somebody without a rig. */
export interface Who { names: readonly string[]; colors: readonly number[]; you: number; mates: readonly boolean[]; /** Friends in a mission that must not be lost. */ wards?: readonly boolean[]; /** Friends in a mission that only stand about. */ bystanders?: readonly boolean[] }
/** Round in which it is deep night; round 1 has the last ember of the sunset. */
const DARKEST = 10;

export type Scene = 'none' | 'plan' | 'fight';

export class Picture {
  readonly canvas: HTMLCanvasElement;
  readonly r: Renderer;
  scene: Scene = 'none';
  world: World | null = null;
  /** Milliseconds the last loading of a world took. */
  loadMs = 0;
  private readonly painter: BuildPainter;
  private readonly g: CanvasRenderingContext2D;
  private readonly frame: Frame = { K: 1, left: 0, top: 0, right: 1, bottom: 1, ratio: 1 };
  private dpr = 1;
  private cssW = 1;
  private cssH = 1;

  constructor(readonly touch: boolean, calm: boolean, saver: boolean) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'world';
    this.r = new Renderer(this.canvas, { touch, calm, saver });
    this.painter = new BuildPainter(this.r.rigs, new Sprites());
    this.g = this.canvas.getContext('2d')!;
  }

  resize(w: number, h: number, dpr: number): void {
    if (w === this.cssW && h === this.cssH && dpr === this.dpr) return;
    this.cssW = w; this.cssH = h; this.dpr = dpr;
    this.r.resize(w, h, dpr);
  }

  /** The ground as it is now, with the rigs of the seats that `shows` says. */
  loadPlan(state: MatchState, shows: (seat: number) => boolean, who: Who): void {
    // (Never stepped, so it may use the ground everybody shares.)
    const world = createWorld({ terrain: groundOf(state), seed: state.seed, wind: state.wind, gravity: gravityOf(state) });
    for (const rig of state.rigs) if (rig.alive && shows(rig.seat)) addRig(world, rig);
    this.load(world, state, who);
    this.scene = 'plan';
  }

  loadFight(f: Combat, state: MatchState, who: Who): void {
    this.load(f.world, state, who, f.mission);
    this.scene = 'fight';
  }

  /** The planned battle, moment by moment (film.ts): counts as a fight, though nothing runs. */
  loadFilm(world: World, state: MatchState, who: Who): void { this.load(world, state, who); this.scene = 'fight'; }
  jumpFilm(world: World, state: MatchState, dug: boolean): void { this.r.jump(world, dug, { map: state.map, seed: state.seed, carves: state.carves }); }

  private load(world: World, state: MatchState, who: Who, run: MissionRun | null = null): void {
    const t = performance.now(), def = missionOf(state);
    this.world = world;
    this.r.load(world, { map: state.map, seed: state.seed, carves: state.carves, ...who, night: Math.min(1, ((def?.light ?? state.round) - 1) / (DARKEST - 1)), mission: def ? { def, run } : null, ballast: state.rigs.map(r => r.ballast ?? 0) });
    this.r.quality.rest();
    this.r.effects.domes.forEach(d => { d.on = false; });
    this.loadMs = performance.now() - t;
  }

  drawPlan(dt: number, view: BuildView | null, ruin: Ruin, next: string | null): void {
    // Pictures drawn rarely to save power are no sign of a slow device.
    this.r.drawBattle({ alpha: 1, dt: Math.min(dt, 1 / 60), ruin, next });
    if (view) this.painter.draw(this.g, this.now(), view, this.r.ground, dt);
  }

  drawFight(f: Combat, alpha: number, dt: number, next: string | null): void {
    this.r.drawBattle({ alpha, dt, ruin: f.ruin, next });
  }

  /** The canvas in CSS pixels, for marks drawn over the picture. */
  overlay(): CanvasRenderingContext2D {
    const q = this.now().ratio;
    this.g.setTransform(q, 0, 0, q, 0, 0);
    this.g.globalAlpha = 1;
    this.g.globalCompositeOperation = 'source-over';
    return this.g;
  }

  /** Where the renderer's last picture was, the same way it works it out itself. */
  private now(): Frame {
    const c = this.r.camera;
    const f = this.frame;
    f.ratio = Math.min(this.dpr, QUALITY[this.r.quality.level]!.ratio, 2);
    f.K = c.k * f.ratio;
    f.left = Math.round(c.left * f.K) / f.K;
    f.top = Math.round(c.top * f.K) / f.K;
    f.right = f.left + this.canvas.width / f.K;
    f.bottom = f.top + this.canvas.height / f.K;
    return f;
  }

  destroy(): void { this.r.destroy(); this.world = null; this.scene = 'none'; }
}
