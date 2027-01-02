// The renderer's public face. Draws a running battle, or a rig in the planning screen, on one canvas.
//
//   const r = new Renderer(canvas, { touch });
//   r.resize(cssWidth, cssHeight, devicePixelRatio);      whenever the page's size changes
//   r.load(world, { map, seed, carves, names, you });     once per world; makes the bitmaps (0.1 to 0.5 s)
//   step(world); r.tick(world);                            after EVERY tick: takes in its events
//   if (r.due(now)) r.drawBattle({ alpha, dt, ruin });     once per screen frame
//   r.drawBuild({ dt, build });                            instead, in the planning screen
//   r.unseen(world);  r.catchUp(world);                    each tick that is not shown; and once after them
//
// The renderer only ever reads the world. `alpha` is how far the picture is between the last tick and
// this one, 0 to 1. `dt` is real seconds since the last picture.
//
// The camera (`r.camera`) belongs to the caller: `fitBox`, `lookAt`, `panBy`, `zoomAt`; `padL/T/R/B` keep
// room for panels. `r.aimGun` turns a gun before it fires; a gun that fires turns by itself.

import { EV, EV_STRIDE } from '../sim/physics';
import type { World } from '../sim/physics';
import type { Combat } from '../sim/combat';
import { mapById } from '../sim/maps';
import type { MissionRun } from '../sim/mission';
import type { MissionDef } from '../sim/missions/types';
import type { MapDef } from '../sim/terrain';
import { CELL } from '../sim/types';
import type { Carve, JointKey, Ruin } from '../sim/types';
import { BuildPainter } from './build';
import type { BuildView } from './build';
import { Camera } from './camera';
import { Effects } from './effects';
import { Embers } from './embers';
import { Eyes } from './eyes';
import { Ground, SCALES, levelFor } from './ground';
import type { Look } from './ground';
import { Lights } from './lights';
import { Markers } from './markers';
import { FrameGate, QUALITY, QualityPicker } from './quality';
import { Rigs } from './rigs';
import type { Frame } from './rigs';
import { RuinPainter } from './ruin';
import { Sky } from './sky';
import { Things } from './things';
import { G_COOL, Sprites } from './sprites';
import { clamp, context, hash01, makeCanvas } from './util';
import type { Ctx } from './util';

export { Camera } from './camera';
export { Eyes } from './eyes';
export { drawChevrons, drawEmblem } from './markers';
import { setSeatColors } from './palette';

export { LOAD_STOPS, loadColor } from './palette';
export { HANDLE_FAR, HANDLE_NEAR, aimFromPoint, handleDistance } from './build';
export type { BuildView } from './build';

export interface RendererOptions {
  /** A phone or tablet: smaller memory for the ground, larger handles are up to the caller. */
  touch?: boolean;
  /** Saves battery: at most 30 pictures a second and no more than the middle quality. */
  saver?: boolean;
  /** Player prefers less motion: no shaking. */
  calm?: boolean;
  /** 0, 1 or 2 to fix the quality; left out, it follows the measured speed. */
  quality?: number;
}

export interface LoadOptions {
  /** The map the world was made from (its id or itself), its seed, and the holes it was made with. */
  map?: MapDef | string | null;
  seed?: number;
  carves?: readonly Carve[];
  /** Names by seat, for the signs above the rigs, and the seat at this screen (-1: none). */
  names?: readonly string[];
  you?: number;
  /** By seat: plays in the same team as the player at this screen (not that player). */
  mates?: readonly boolean[];
  /** By seat: a friend whose Core must not be lost. */
  wards?: readonly boolean[];
  /** By seat: a friend that only stands about and needs no help. It has a quiet sign, and none at the edge of the picture. */
  bystanders?: readonly boolean[];
  /** By seat: which of the player colours it has. Left out: the colour with the seat's own number. */
  colors?: readonly number[];
  /** How far the night is: 0 the last ember of sunset, 1 deep night with only the moon. */
  night?: number;
  /** By seat: dead weight on the cradle. */
  ballast?: readonly number[];
  /** A mission of the campaign: what lies about in it. `run`: its running battle, null while building. */
  mission?: { def: MissionDef; run: MissionRun | null } | null;
}

export interface BattleView {
  alpha: number;
  dt: number;
  /** Borders of the safe area as they are at this moment. Null: none drawn. */
  ruin?: Ruin | null;
  /** Show the next safe area, with this text beside it ('' for none). */
  next?: string | null;
  /** Signs above the rigs. Default: yes. */
  signs?: boolean;
}

export interface PlanView {
  dt: number;
  build: BuildView;
  ruin?: Ruin | null;
  next?: string | null;
}

export class Renderer {
  readonly camera = new Camera();
  readonly effects: Effects;
  readonly rigs: Rigs;
  /** Cogs, lamps, mines and the flag of a mission. */
  readonly things: Things;
  /** What the player at this screen may see. Everything, until `look` says otherwise. */
  readonly eyes: Eyes;
  readonly quality: QualityPicker;
  readonly gate = new FrameGate();
  ground: Ground | null = null;

  private readonly canvas: HTMLCanvasElement;
  private readonly g: Ctx;
  private readonly options: RendererOptions;
  private readonly sprites = new Sprites();
  private readonly lights: Lights;
  private readonly embers = new Embers();
  private readonly sky = new Sky();
  private readonly ruin = new RuinPainter();
  private readonly markers = new Markers();
  /** Somebody wants a picture that shows nobody's name (ui/snapshot.ts): told once one is drawn so. */
  nameless: (() => void) | null = null;
  private readonly build: BuildPainter;
  private world: World | null = null;
  private mapW = 0;
  private mapH = 0;
  private cssW = 1;
  private cssH = 1;
  private deviceRatio = 1;
  private readonly frame: Frame = { K: 1, left: 0, top: 0, right: 1, bottom: 1, ratio: 1 };
  private readonly view: Look = { x0: 0, y0: 0, x1: 0, y1: 0, k: 1 };
  private readonly goal: Look = { x0: 0, y0: 0, x1: 0, y1: 0, k: 1 };
  private readonly soon: Look = { x0: 0, y0: 0, x1: 0, y1: 0, k: 1 };
  private coming = false;
  private clock = 0;
  private haze: HTMLCanvasElement | null = null;
  private under: HTMLCanvasElement | null = null;
  // Places where mist lies: x, y, radii, strength.
  private readonly mist = new Float32Array(18 * 5);
  private lastDraw = 0;
  private night = 0;

  constructor(canvas: HTMLCanvasElement, options: RendererOptions = {}) {
    this.canvas = canvas;
    this.g = context(canvas, { alpha: false });
    this.options = options;
    this.lights = new Lights(this.sprites);
    this.rigs = new Rigs(this.sprites, this.lights);
    this.eyes = new Eyes(this.rigs.hidden);
    this.effects = new Effects(this.sprites, this.rigs, this.camera, this.eyes);
    this.build = new BuildPainter(this.rigs, this.sprites);
    this.things = new Things(this.sprites);
    this.quality = new QualityPicker(options.saver ? 1 : options.touch ? 1 : 2);
    if (options.quality !== undefined) {
      this.quality.fixed = options.quality;
      this.quality.level = options.quality;
    }
    if (options.saver) this.gate.cap = 30;
    if (options.calm) this.camera.shakeScale = 0;
    this.camera.setView(canvas.clientWidth || 1, canvas.clientHeight || 1);
  }

  /** False if this screen frame should be left out to save power. Call once per frame, before drawing. */
  due(now: number): boolean {
    return this.gate.due(now);
  }

  resize(cssW: number, cssH: number, deviceRatio: number): void {
    this.cssW = Math.max(1, cssW);
    this.cssH = Math.max(1, cssH);
    this.deviceRatio = deviceRatio;
    this.camera.setView(this.cssW, this.cssH);
    this.sky.resize(this.cssW, this.cssH, Math.min(2, deviceRatio), this.night);
    this.applyRatio();
  }

  private applyRatio(): void {
    const q = QUALITY[this.quality.level]!;
    const ratio = Math.min(this.deviceRatio, q.ratio, 2);
    const w = Math.round(this.cssW * ratio);
    const h = Math.round(this.cssH * ratio);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.frame.ratio = ratio;
    this.effects.amount = q.particles;
  }

  /** Takes over a world: makes the ground's bitmaps and forgets everything about the last one. */
  load(world: World, o: LoadOptions = {}): void {
    this.world = world;
    setSeatColors(o.colors);
    this.night = clamp(o.night ?? 0, 0, 1);
    this.sky.resize(this.cssW, this.cssH, Math.min(2, this.deviceRatio), this.night);
    const map = typeof o.map === 'string' ? mapById(o.map) : (o.map ?? null);
    const holes = [...(o.carves ?? []), ...world.newCarves];
    const kept = world.terrain && this.ground?.renew(world.terrain, map, o.seed ?? 1, holes) ? this.ground : null;
    if (!kept) this.ground?.destroy();
    this.ground = kept;
    if (world.terrain) {
      this.mapW = world.terrain.w * CELL;
      this.mapH = world.terrain.h * CELL;
      if (!this.ground) {
        this.ground = new Ground(world.terrain, map, o.seed ?? 1, holes);
        this.ground.keep = this.options.touch ? 26 : 44;
        this.ground.makeCoarse();
      }
      // (Only here: a second place with a limit of its own let the picture jump whenever a scene was read again.)
      this.camera.setBounds(0, -this.mapH * 0.4, this.mapW, this.mapH, this.options.touch ? 7 : 9);
    } else {
      this.mapW = 2000;
      this.mapH = Math.min(world.floorY, 1e6);
    }
    this.embers.clear();
    this.coming = false;
    this.eyes.open();
    this.rigs.settle();
    this.rigs.attach(world);
    for (let r = 0; r < world.nr; r++) this.rigs.ballast[r] = o.ballast?.[world.rigSeat[r]!] ?? 0;
    this.rigs.warmUp();
    this.effects.attach(world, this.ground);
    this.things.load(o.mission?.def ?? null, o.mission?.run ?? null, this.ground);
    this.markers.setPlayers(o.names ?? [], o.you ?? -1, o.mates ?? [], o.wards ?? [], o.bystanders ?? []);
    this.placeMist();
    this.quality.rest();
  }

  /**
   * A battle seen by one seat (-1: by nobody in it): what is in the dark is left out of the picture. After every
   * tick, before `tick`. `first`: nothing fades, for the first picture.
   */
  look(c: Combat, viewer: number, first = false): void {
    this.eyes.look(c, viewer);
    if (first) this.rigs.settle();
  }

  /** After each tick of the physics, before the next one: its events are only there until then. */
  tick(world: World): void {
    this.digest(world, true);
    this.rigs.tick(world, 1 / 60);
    this.effects.tick(world);
  }

  private digest(world: World, glow: boolean): void {
    const ground = this.ground;
    if (!ground) return;
    const ev = world.events;
    for (let n = 0; n < world.nev; n++) {
      const o = n * EV_STRIDE;
      if (ev[o] !== EV.CARVE) continue;
      const hole = world.newCarves[ev[o + 7]!];
      // Ground that breaks off by itself does not burn.
      // (Nor does a hole glow that was made in the dark; the hole itself everybody sees.)
      const hot = glow && hole?.shape !== 'fall' && this.eyes.spot(ev[o + 1]!, ev[o + 2]!);
      if (hot) this.embers.begin();
      ground.carved(ev[o + 3]!, ev[o + 4]!, ev[o + 5]!, ev[o + 6]!, hole, hot ? this.embers.gone : undefined);
      if (hot) this.embers.end(ground, 1);
    }
  }

  /** The world has been set to another moment, with other ground: takes that in, and lets nothing of before go on burning. */
  jump(world: World, dug: boolean, o: LoadOptions): void {
    if (dug && world.terrain) {
      const map = typeof o.map === 'string' ? mapById(o.map) : (o.map ?? null), holes = [...(o.carves ?? []), ...world.newCarves];
      if (!this.ground?.renew(world.terrain, map, o.seed ?? 1, holes)) { this.ground?.destroy(); this.ground = new Ground(world.terrain, map, o.seed ?? 1, holes); this.ground.keep = this.options.touch ? 26 : 44; this.ground.makeCoarse(); }
    }
    this.rigs.tick(world, 0);
    this.effects.attach(world, this.ground);
    this.embers.clear();
  }

  /** A tick that is not shown (catching up): only the ground takes in its holes. */
  unseen(world: World): void { this.digest(world, false); }

  /** After ticks that were not shown: nothing of before goes on burning. */
  catchUp(world: World): void {
    this.rigs.tick(world, 0);
    this.effects.attach(world, this.ground);
    this.embers.clear();
  }

  /** Turns a gun toward an angle (whole degrees, as in an order) some time before it fires. */
  aimGun(rig: number, key: JointKey, angle: number, seconds: number): void {
    const j = this.world?.rigKeys[rig]?.get(key);
    if (j !== undefined) this.rigs.point(j, (-angle * Math.PI) / 180, seconds, 0);
  }

  /** The picture will jump to this place and zoom when the battle begins: its ground is made ready while planning, when nothing else is to do. */
  expect(x: number, y: number, k: number): void {
    const w = this.cssW / k, h = this.cssH / k, s = this.soon;
    s.k = k * this.frame.ratio;
    s.x0 = x - w / 2; s.x1 = x + w / 2; s.y0 = y - h / 2; s.y1 = y + h / 2;
    this.coming = true;
  }

  /** Moves everything short-lived on by `dt` seconds without drawing. `drawBattle` does this itself. */
  advance(dt: number): void {
    this.clock += dt;
    this.effects.advance(dt, this.world);
    this.embers.advance(dt);
    this.ruin.advance(dt);
    this.things.advance(dt);
  }

  drawBattle(v: BattleView): void {
    const w = this.world;
    if (!w) return;
    const t0 = performance.now();
    const dt = Math.min(0.1, Math.max(0, v.dt));
    this.begin(dt);
    const f = this.frame;
    const g = this.g;
    const k = this.camera.k;
    const lights = this.lights;
    lights.clear();
    this.rigs.prepare(w, v.alpha, dt, k > 0.55);
    const q = QUALITY[this.quality.level]!;
    this.rigs.fireLights(w, f, q.fires, q.fireLight);
    this.effects.addLights(lights, w, v.alpha);
    this.embers.addLights(lights);
    this.things.addLights(lights, w.tick, v.alpha);
    lights.choose(q.lights, f.left, f.top, f.right, f.bottom);
    this.drawWorld(dt, this.horizon(), true);
    this.things.drawBehind(g, f, w);
    this.rigs.draw(g, w, f);
    this.things.draw(g, f, w, v.alpha);
    this.effects.draw(g, w, f, v.alpha);
    this.drawFront(v.ruin ?? null, v.next ?? null);
    if (v.ruin && v.ruin.kind !== 'flood' && v.ruin.kind !== 'none') this.rigs.shineThrough(g, w, f, v.ruin.left, v.ruin.right);
    if (v.signs !== false) this.markers.draw(g, w, this.rigs, f, clamp(1.25 - k * 0.16, 0.55, 1), this.nameless === null, this.camera);
    this.nameless?.();
    this.end(t0, v.dt);
  }

  drawBuild(v: PlanView): void {
    const t0 = performance.now();
    const dt = Math.min(0.1, Math.max(0, v.dt));
    this.begin(dt);
    const f = this.frame;
    const g = this.g;
    const lights = this.lights;
    lights.clear();
    this.build.addLights(lights, v.build);
    lights.choose(QUALITY[this.quality.level]!.lights, f.left, f.top, f.right, f.bottom);
    // The horizon lies just above the ground the rig stands on, so its feet stand out against the glow.
    const foot = this.camera.toScreenY(v.build.rig.y + 34) / this.camera.h;
    this.drawWorld(dt, clamp(foot - 0.055, 0.42, 0.72), false);
    this.build.draw(g, f, v.build, this.ground, dt);
    this.drawFront(v.ruin ?? null, v.next ?? null);
    this.end(t0, v.dt);
  }

  /** Numbers for a debug line. */
  stats(): { level: number; frameMs: number; drawMs: number; last: number; beams: number; particles: number; tiles: number; patchMs: number; worstPatchMs: number; lights: number } {
    return {
      level: this.quality.level, frameMs: this.quality.frameMs, drawMs: this.quality.drawMs, last: this.lastDraw, beams: this.rigs.drawn, particles: this.effects.alive,
      tiles: this.ground?.tileCount ?? 0, patchMs: this.ground?.patchMs ?? 0, worstPatchMs: this.ground?.worstPatchMs ?? 0, lights: this.lights.picked,
    };
  }

  destroy(): void {
    this.ground?.destroy();
    this.ground = null;
    this.world = null;
  }

  // --- parts of a picture -------------------------------------------------------------------------

  private begin(dt: number): void {
    this.advance(dt);
    this.camera.update(dt);
    const c = this.camera;
    const f = this.frame;
    f.K = c.k * f.ratio;
    // The corner on a whole pixel, so tiles meet without a seam and lie still.
    f.left = Math.round(c.left * f.K) / f.K;
    f.top = Math.round(c.top * f.K) / f.K;
    f.right = f.left + this.canvas.width / f.K;
    f.bottom = f.top + this.canvas.height / f.K;
    this.g.globalAlpha = 1;
    this.g.globalCompositeOperation = 'source-over';
  }

  private horizon(): number {
    return 0.665;
  }

  private drawWorld(dt: number, horizon: number, battle: boolean): void {
    const g = this.g;
    const f = this.frame;
    const q = QUALITY[this.quality.level]!;
    g.setTransform(f.ratio, 0, 0, f.ratio, 0, 0);
    this.sky.draw(g, this.camera.x / this.mapW, this.camera.y / this.mapH, horizon, this.clock * (3 + Math.abs(this.world?.wind ?? 0) * 0.08), this.sprites, q.mist);
    if (battle) this.effects.drawFar(g, this.cssW, this.cssH, horizon);
    if (q.mist) this.drawMist(0);
    const ground = this.ground;
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (!ground) {
      this.flatFloor();
      return;
    }
    ground.thrift = this.quality.level === 0;
    // The camera glides: where it will come to rest is known long before it is there.
    const c = this.camera, goal = this.goal;
    goal.k = c.tk * f.ratio;
    goal.x0 = c.tx - c.w / 2 / c.tk;
    goal.x1 = goal.x0 + c.w / c.tk;
    goal.y0 = c.ty - c.h / 2 / c.tk;
    goal.y1 = goal.y0 + c.h / c.tk;
    const view = this.view;
    view.k = f.K; view.x0 = f.left; view.x1 = f.right; view.y0 = f.top; view.y1 = f.bottom;
    this.leadGround(ground);
    const level = ground.prepare(view, goal, dt, this.coming ? this.soon : null);
    this.camera.ready = ground.ready;
    ground.drawWalls(g, f.left, f.top, f.right, f.bottom, f.left, f.top, f.K);
    if (battle) this.effects.drawBehind(g, f);
    g.setTransform(1, 0, 0, 1, 0, 0);
    ground.drawGround(g, level, f.left, f.top, f.right, f.bottom, f.left, f.top, f.K, 0, 0, Math.max(dt, 0.001));
    this.lights.drawOnGround(g, ground, level, f.left, f.top, f.K, q.lightPx);
    if (battle) {
      g.setTransform(f.K, 0, 0, f.K, -f.left * f.K, -f.top * f.K);
      this.embers.draw(g, this.sprites);
    }
  }

  /** While the picture is led from the overview to the rig: which ground it will come past. */
  private leadGround(ground: Ground): void {
    const c = this.camera, { ratio } = this.frame;
    ground.led = c.held ? (c.led > 0 ? 2 : 1) : 0;
    // (On the way they stay as they were.)
    if (ground.led !== 1) return;
    ground.stops = 0;
    for (let l = levelFor(this.view.k) + 1; l < levelFor(this.goal.k) && ground.stops < ground.way.length; l++) {
      const stop = ground.way[ground.stops++]!;
      stop.k = (SCALES[l - 1]! / 0.8) * 1.001;
      c.passing(stop.k / ratio, stop);
    }
  }

  /** A world without a map (tests, tools): just a floor. */
  private flatFloor(): void {
    const g = this.g;
    const y = (this.mapH - this.frame.top) * this.frame.K;
    if (y > this.canvas.height) return;
    g.fillStyle = '#121c36';
    g.fillRect(0, y, this.canvas.width, this.canvas.height - y);
    g.fillStyle = '#9fe0d0';
    g.fillRect(0, y, this.canvas.width, 1.5 * this.frame.ratio);
  }

  private drawFront(ruin: Ruin | null, next: string | null): void {
    const g = this.g;
    const f = this.frame;
    if (QUALITY[this.quality.level]!.mist) this.drawMist(1);
    // The deep fades into teal haze.
    if (!this.haze) {
      this.haze = makeCanvas(1, 64);
      const h = context(this.haze);
      const gr = h.createLinearGradient(0, 0, 0, 64);
      gr.addColorStop(0, 'rgba(84,150,170,0)');
      gr.addColorStop(1, 'rgba(84,150,170,.26)');
      h.fillStyle = gr;
      h.fillRect(0, 0, 1, 64);
    }
    const deep = this.mapH * 0.16;
    if (this.ground && this.mapH > f.top && this.mapH - deep < f.bottom) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(this.haze, 0, (this.mapH - deep - f.top) * f.K, this.canvas.width, deep * f.K);
    }
    // Below the map there is nothing but the dark (the picture may show some of it, beneath a panel).
    if (this.ground && this.mapH < f.bottom) {
      const y = (this.mapH - 26 - f.top) * f.K;
      if (!this.under) {
        this.under = makeCanvas(1, 32);
        const h = context(this.under);
        const gr = h.createLinearGradient(0, 0, 0, 32);
        gr.addColorStop(0, 'rgba(9,14,30,0)');
        gr.addColorStop(1, 'rgba(9,14,30,1)');
        h.fillStyle = gr;
        h.fillRect(0, 0, 1, 32);
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(this.under, 0, y, this.canvas.width, 26 * f.K + 1);
      g.fillStyle = 'rgb(9,14,30)';
      g.fillRect(0, y + 26 * f.K, this.canvas.width, this.canvas.height);
    }
    if (ruin) this.ruin.draw(g, f, ruin, this.ground, this.sprites);
    g.setTransform(f.ratio, 0, 0, f.ratio, 0, 0);
    this.sky.drawVignette(g);
    if (ruin && next !== null) this.ruin.drawNext(g, f, ruin, next, this.camera.padT, this.camera.padL);
  }

  /** Mist gathers in the low places, some behind the ground and some in front of it. */
  private placeMist(): void {
    const m = this.mist;
    const n = m.length / 5;
    const ground = this.ground;
    m.fill(0);
    if (!ground) return;
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.2 + hash01(i, 3) * 0.6) / n) * this.mapW;
      // From the bottom up to the first open air of some height.
      let y = this.mapH - 10;
      while (y > 0 && ground.solid(x, y)) y -= 8;
      if (y <= 40) continue;
      const wide = this.mapW * (0.05 + hash01(i, 4) * 0.06);
      m[i * 5] = x;
      m[i * 5 + 1] = y + 6;
      m[i * 5 + 2] = wide;
      m[i * 5 + 3] = 26 + hash01(i, 5) * 40;
      m[i * 5 + 4] = 0.22 + hash01(i, 6) * 0.2;
    }
  }
  private drawMist(front: number): void {
    const g = this.g;
    const f = this.frame;
    const m = this.mist;
    g.setTransform(f.K, 0, 0, f.K, -f.left * f.K, -f.top * f.K);
    for (let i = 0; i < m.length; i += 5) {
      const n = i / 5;
      const a = m[i + 4]!;
      if (a <= 0) continue;
      const rx = m[i + 2]!;
      const ry = m[i + 3]! * (front ? 0.7 : 1.5);
      const x = m[i]! + Math.sin(this.clock * 0.05 + n) * 60 * (front ? 1 : -1);
      const y = m[i + 1]!;
      if (x + rx < f.left || x - rx > f.right || y + ry < f.top || y - ry > f.bottom) continue;
      g.globalAlpha = a * (front ? 0.8 : 1);
      this.sprites.draw(g, G_COOL, x, y, rx, ry);
    }
    g.globalAlpha = 1;
  }

  private end(t0: number, dt: number): void {
    this.g.globalAlpha = 1;
    this.g.globalCompositeOperation = 'source-over';
    this.lastDraw = performance.now() - t0;
    // (How long it takes to get the ground ready says nothing about how fast it can be drawn.)
    if (this.camera.held && !this.camera.ready) this.quality.rest(6);
    if (this.quality.sample(dt * 1000, this.lastDraw, this.gate.cap > 0 ? 1000 / this.gate.cap : 1000 / 60)) this.applyRatio();
    if (this.options.saver && this.quality.level > 1) {
      this.quality.level = 1;
      this.applyRatio();
    }
  }
}
