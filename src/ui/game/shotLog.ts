// Watches a battle for the player's own sake: what became of each of their shots, and what cost their rig its
// beams and its Core. It reads the events of every tick and keeps only what the player could know: that something
// was hit (and whom, if they can be seen there then), and how far a miss was from where they last saw somebody.

import { PARTS, SHELLS, allied, combatTicks, partIndex, seesNow } from '../../sim/index';
import type { Combat, JointKey, Order } from '../../sim/index';
import { CRADLE_BEAMS, EV, EV_STRIDE } from '../../sim/physics';
import { listNames } from '../../app/lobby';
import { distanceText, missOf, throwOf } from './aimInfo';
import type { Target } from './aimInfo';
import { lanesOf, seconds } from './timelineMath';

interface Harm { beams: number; parts: number; core: number; /** Fuel tanks that went up. */ tanks: number; /** Whoever was hit was in sight at that moment. */ known: boolean }
/** Who did something, or was hit, if the player cannot know. */
const SOMEBODY = 'somebody in the dark';
export interface ShotReport {
  /** Tick of the order, joint of the gun (null: the Core's own beam) and its name. */
  at: number; part: JointKey | null; gun: string;
  /** Flight of the (middle) shell: x, y, x, y ... */
  path: number[];
  /** "60 short of Oops", "hit Dent: 2 beams". */
  text: string;
  hit: boolean;
}
interface Shot { at: number; part: JointKey | null; kind: number; gun: string; path: number[]; state: 'waits' | 'flies' | 'done'; shells: Shell[]; harm: Map<number, Harm>; stopped: string; pulse: boolean; /** Tick in which its last shell ended. */ over: number; report: ShotReport }
interface Shell { slot: number; id: number; x: number; y: number; live: boolean; lead: boolean }

/** How far from its explosion a shell still counts as the cause of something, in units. */
const NEAR = 170;
/** So many ticks after a shell has ended a tank that goes up near there is still its doing: one sets off the next. */
const AFTER = 45;
/** Wear within so many ticks after a landing is its doing: the shock runs through the beams for a while. */
const SOON_AFTER = 24;
/** What wears a beam without breaking it. */
type Strain = 'landing' | 'knock' | 'shot' | 'ruin';
const STRAINS: readonly Strain[] = ['landing', 'knock', 'shot', 'ruin'];
const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

export class ShotLog {
  /** What has just stopped an own shell in the air, in words, until somebody takes it. */
  news: string | null = null;
  private readonly me: number;
  private readonly shots: Shot[];
  /** Number of the next shell to be launched. */
  private seen = 0;
  /** What the own Core and beams were lost to: a seat, or a word. */
  private readonly core = new Map<number | string, number>();
  private readonly beams = new Map<string, number>();
  /** Own fuel tanks that went up, by whom: a rig, -1 for nobody. */
  private readonly tanks = new Map<number, number>();
  /** The fuel tank that went up last in this tick: what follows in the list of events is its doing. */
  private up: { x: number; y: number; r: number; by: number } | null = null;

  constructor(private readonly c: Combat, private readonly seat: number, private readonly name: (seat: number) => string) {
    this.me = c.rigOf[seat] ?? -1;
    const rig = c.rigs[seat];
    const names = new Map(rig ? lanesOf(rig).map(l => [l.id as string, l.name]) : []);
    const orders = c.runs.find(r => r.seat === seat)?.orders ?? [];
    const kindOf = (o: Order): number => (o.t === 'overcharge' ? SHELLS.findIndex(s => s.id === 'surge') : o.t === 'fire' ? SHELLS.findIndex(s => s.id === PARTS[partIndex(rig!.parts.find(p => p.at === o.part)!.kind)]!.shell) : -1);
    this.shots = orders.flatMap((o): Shot[] => {
      if (o.t !== 'fire' && o.t !== 'overcharge') return [];
      const gun = o.t === 'fire' ? names.get(`p${o.part}`) ?? 'Gun' : 'Core beam', part = o.t === 'fire' ? o.part : null;
      return [{ at: o.at, part, kind: kindOf(o), gun, path: [], state: 'waits', shells: [], harm: new Map(), stopped: '', pulse: false, over: -1, report: { at: o.at, part, gun, path: [], text: '', hit: false } }];
    });
  }

  get any(): boolean { return this.shots.length > 0; }

  /** After every tick, also of those nobody watches. */
  take(): void {
    if (this.me < 0) return;
    const { c } = this, w = c.world, now = c.tick - 1;
    this.launched(now);
    for (const s of this.shots) {
      if (s.state !== 'flies') continue;
      for (const q of s.shells) {
        if (!q.live) continue;
        const same = w.shId[q.slot] === q.id;
        if (same) { q.x = w.shX[q.slot]!; q.y = w.shY[q.slot]!; }
        if (!same || w.shLive[q.slot] === 0) { q.live = false; if (q.lead) s.path.push(q.x, q.y); } else if (q.lead && now % 2 === 0) s.path.push(q.x, q.y);
      }
    }
    const blasts: { x: number; y: number; owner: number }[] = [];
    for (let n = 0; n < w.nev; n++) { const o = n * EV_STRIDE; if (w.events[o] === EV.EXPLOSION) blasts.push({ x: w.events[o + 1]!, y: w.events[o + 2]!, owner: w.events[o + 5]! }); }
    this.up = null;
    for (let n = 0; n < w.nev; n++) this.event(n * EV_STRIDE, blasts);
    for (const s of this.shots) if (s.state === 'flies' && s.shells.every(q => !q.live) && !this.splitting(s)) this.finish(s);
    this.strain(blasts);
  }

  /** The wear of every own beam and part so far, and how much of it came from landings, other knocks and loads, shots, and the ruin. */
  private worn: Float64Array | null = null;
  private readonly from: Record<Strain, Float64Array> = { landing: new Float64Array(0), knock: new Float64Array(0), shot: new Float64Array(0), ruin: new Float64Array(0) };
  /** The tick of the last hard landing, when that began, and those that have strained something. */
  private landed = -1e9;
  private first = 0;
  private readonly hard = new Set<number>();
  /** After every tick: what has worn, and why. The rules do not say it, but it can be told from what happens at that moment. */
  private strain(blasts: readonly { x: number; y: number }[]): void {
    const { me, from } = this, w = this.c.world, b0 = w.rigB0[me]! + CRADLE_BEAMS, beams = this.c.rigs[this.seat]!.beams.length, j0 = w.rigJ0[me]!, n = beams + w.rigJ1[me]! - j0;
    const at = (k: number): number => (k < beams ? w.bWear[b0 + k]! : w.jPartWear[j0 + k - beams]!);
    if (!this.worn) { this.worn = Float64Array.from({ length: n }, (_, k) => at(k)); for (const k of STRAINS) from[k] = new Float64Array(n); return; }
    const near = (x: number, y: number): boolean => x > w.rigX0[me]! - 160 && x < w.rigX1[me]! + 160 && y > w.rigY0[me]! - 160 && y < w.rigY1[me]! + 160;
    let shot = blasts.some(q => near(q.x, q.y));
    for (let k = 0; k < w.nev; k++) {
      const o = k * EV_STRIDE, kind = w.events[o]!;
      if (kind === EV.LANDING && w.events[o + 3] === me) { if (this.c.tick - this.landed > SOON_AFTER) this.first = this.c.tick; this.landed = this.c.tick; }
      if ((kind === EV.HIT && w.events[o + 3] === me && w.events[o + 7] === 0) || (kind === EV.TANK && near(w.events[o + 1]!, w.events[o + 2]!))) shot = true;
    }
    const r = this.c.ruin, out = w.rigX0[me]! < r.left || w.rigX1[me]! > r.right || w.rigY1[me]! > r.floor;
    const why: Strain = shot ? 'shot' : this.c.tick - this.landed <= SOON_AFTER ? 'landing' : out ? 'ruin' : 'knock', into = from[why];
    for (let k = 0; k < n; k++) { const now = at(k), more = now - this.worn[k]!; if (more > 0) { into[k] = into[k]! + more; if (why === 'landing') this.hard.add(this.first); } this.worn[k] = now; }
  }
  /** "A hard landing strained 3 beams.": what is worn by this battle and still on the rig, all that can be mended, and by what. Empty: nothing. */
  private strained(storm: string): string {
    if (!this.worn) return '';
    const { me, from } = this, w = this.c.world, b0 = w.rigB0[me]! + CRADLE_BEAMS, beams = this.c.rigs[this.seat]!.beams.length, j0 = w.rigJ0[me]!, root = w.jBody[w.rigCore[me]!];
    const sum: Record<Strain, number> = { landing: 0, knock: 0, shot: 0, ruin: 0 };
    let nb = 0, np = 0;
    for (let k = 0; k < this.worn.length; k++) {
      const beam = k < beams, j = j0 + k - beams, all = STRAINS.reduce((n, q) => n + from[q][k]!, 0);
      // (Less than that is rounded away.)
      if (all < 0.0005 || (beam ? w.bBroken[b0 + k] !== 0 || w.jBody[w.bA[b0 + k]!] !== root : w.jPart[j]! < 0 || w.jBody[j] !== root)) continue;
      if (beam) nb++; else np++;
      for (const q of STRAINS) sum[q] += from[q][k]!;
    }
    if (nb + np === 0) return '';
    const what = [nb ? count(nb, 'beam') : '', np ? count(np, 'part') : ''].filter(Boolean).join(' and '), total = STRAINS.reduce((n, q) => n + sum[q], 0);
    const name: Record<Strain, string> = { landing: this.hard.size > 1 ? 'hard landings' : 'a hard landing', knock: 'knocks and heavy loads', shot: 'shots', ruin: storm };
    // (What did next to nothing is not worth a word.)
    const by = STRAINS.filter(q => sum[q] >= total * 0.1).sort((p, q) => sum[q] - sum[p]).map(q => name[q]);
    if (by.length === 1) return `${by[0]!.charAt(0).toUpperCase()}${by[0]!.slice(1)} strained ${what}.`;
    return `${what} strained: by ${listNames(by)}.`;
  }

  /** New shells of the own rig, and the shots they belong to. */
  private launched(now: number): void {
    const w = this.c.world;
    if (w.shSerial === this.seen) return this.silent(now);
    for (let i = 0; i < w.shId.length; i++) {
      const id = w.shId[i]!;
      // (Places in the list that were never used have number 0 too.)
      if (id < this.seen || id >= w.shSerial || (id === 0 && w.shPX[i] === 0 && w.shPY[i] === 0)) continue;
      if (w.shOwner[i] !== this.me) continue;
      const kind = w.shKind[i]!, x = w.shPX[i]!, y = w.shPY[i]!;
      let best: Shot | null = null, d = Infinity;
      for (const s of this.shots) {
        const child = s.state === 'flies' && SHELLS[s.kind]?.split && SHELLS[s.kind]!.child === SHELLS[kind]!.id;
        if (!child && !(s.kind === kind && s.at === now && s.state !== 'done')) continue;
        const from = child ? s.shells[0]! : this.muzzle(s);
        const q = Math.hypot(from.x - x, from.y - y);
        if (q < d) { d = q; best = s; }
      }
      if (!best) continue;
      const child = best.kind !== kind, first = best.shells.length === 0;
      best.state = 'flies';
      if (first) best.path.push(x, y);
      // A split shell goes on as the middle one of its bomblets.
      const kids = best.shells.length - 1;
      if (child && kids === 3) for (const q of best.shells) q.lead = false;
      best.shells.push({ slot: i, id, x: w.shX[i]!, y: w.shY[i]!, live: true, lead: first || (child && kids === 3) });
    }
    this.seen = w.shSerial;
    this.silent(now);
  }

  /** Orders whose moment has passed without a shot: the gun was gone, or switched off. */
  private silent(now: number): void {
    for (const s of this.shots) if (s.state === 'waits' && now > s.at + 1) { s.state = 'done'; s.report = { ...s.report, text: 'did not fire', hit: false }; }
  }

  private muzzle(s: Shot): { x: number; y: number } {
    const w = this.c.world, j = s.part === null ? w.rigCore[this.me]! : w.rigKeys[this.me]!.get(s.part) ?? w.rigCore[this.me]!;
    return { x: w.jx[j]!, y: w.jy[j]! };
  }

  /** The tick in which a shell bursts into bomblets: they are found in the next one. */
  private splitting(s: Shot): boolean {
    const w = this.c.world;
    if (!SHELLS[s.kind]?.split || s.shells.length > 1) return false;
    for (let n = 0; n < w.nev; n++) { const o = n * EV_STRIDE; if (w.events[o] === EV.SPLIT && Math.hypot(w.events[o + 1]! - s.shells[0]!.x, w.events[o + 2]! - s.shells[0]!.y) < 60) return true; }
    return false;
  }

  private nearest(x: number, y: number): Shot | null {
    let best: Shot | null = null, d = NEAR;
    for (const s of this.shots) {
      if (s.state !== 'flies') continue;
      for (const q of s.shells) { const e = Math.hypot(q.x - x, q.y - y); if (e < d && (q.live || this.justEnded(q))) { d = e; best = s; } }
    }
    return best;
  }
  /** The own shot that a fuel tank going up here is owed to: one that is just striking, or the last one that struck there. */
  private fuse(x: number, y: number): Shot | null {
    const now = this.nearest(x, y);
    if (now) return now;
    let best: Shot | null = null;
    for (const s of this.shots) if (s.state === 'done' && this.c.tick - s.over <= AFTER && s.over > (best?.over ?? -1) && s.shells.some(q => Math.hypot(q.x - x, q.y - y) < NEAR * 1.5)) best = s;
    return best;
  }
  /** Shells of earlier ticks do no more harm; those of this one are still in their place in the list. */
  private justEnded(q: Shell): boolean { return this.c.world.shId[q.slot] === q.id; }

  private event(o: number, blasts: readonly { x: number; y: number; owner: number }[]): void {
    const w = this.c.world, ev = w.events, me = this.me;
    const kind = ev[o], x = ev[o + 1]!, y = ev[o + 2]!, a = ev[o + 3]!, b = ev[o + 4]!;
    const harm = (s: Shot, rig: number): Harm => { let q = s.harm.get(rig); if (!q) s.harm.set(rig, q = { beams: 0, parts: 0, core: 0, tanks: 0, known: false }); q.known ||= this.sees(rig); return q; };
    /** Whose explosion or shell is nearest: for what is broken without a word about who did it. */
    const doer = (): number => { let best = -1, d = NEAR; for (const k of blasts) { const e = Math.hypot(k.x - x, k.y - y); if (e < d) { d = e; best = k.owner; } } return best; };
    const add = <K>(m: Map<K, number>, k: K, n: number): void => { m.set(k, (m.get(k) ?? 0) + n); };
    // What an exploding tank does counts for whoever set it off, also a moment after the shell itself has ended.
    const t = this.up, tank = t !== null && Math.hypot(t.x - x, t.y - y) < t.r + 60, mine = tank && t.by === me ? this.fuse(t.x, t.y) : null;
    const late = (): void => { if (mine?.state === 'done') this.finish(mine); };
    if (kind === EV.TANK) {
      const by = ev[o + 6]!;
      this.up = { x, y, r: ev[o + 5]!, by };
      if (a === me) add(this.tanks, by, 1);
      const s = by === me ? this.fuse(x, y) : null;
      if (s) { harm(s, a).tanks++; if (s.state === 'done') this.finish(s); }
    } else if (tank && ((kind === EV.CORE_HIT && ev[o + 6] === t.by) || (kind === EV.SNAP && ev[o + 5] === 2) || kind === EV.PART_LOST)) {
      const q = mine && a !== me ? harm(mine, a) : null;
      if (kind === EV.CORE_HIT) { if (q) q.core += b; if (a === me) add(this.core, `t${t.by}`, b); }
      else if (kind === EV.SNAP) { if (q) q.beams++; if (a === me) add(this.beams, `t${t.by}`, 1); }
      else if (q) q.parts++;
      late();
    } else if (kind === EV.HIT && ev[o + 6] === me && ev[o + 7] === 0) { const s = this.nearest(x, y); if (s) harm(s, a); }
    else if (kind === EV.CORE_HIT) {
      if (ev[o + 6] === me && a !== me) { const s = this.nearest(x, y); if (s) harm(s, a).core += b; }
      if (a === me) add(this.core, this.causeOfCore(ev[o + 6]!, x, y), b);
    } else if (kind === EV.SNAP) {
      const cause = ev[o + 5]!, by = cause === 1 || cause === 2 ? doer() : -1;
      if (a !== me && by === me) { const s = this.nearest(x, y); if (s) harm(s, a).beams++; }
      if (a === me) add(this.beams, cause === 4 ? 'ruin' : cause === 0 ? 'load' : cause === 3 ? 'crash' : by >= 0 && by !== me ? `s${w.rigSeat[by]!}` : by === me ? 'own' : 'shot', 1);
    } else if (kind === EV.PART_LOST && a !== me && doer() === me) { const s = this.nearest(x, y); if (s) harm(s, a).parts++; }
    else if (kind === EV.SHIELD) { const s = this.nearest(x, y); if (s && s.harm.size === 0) this.news = s.stopped = w.dRig[a] === me ? 'stopped by your own dome' : `stopped by ${this.nameOf(w.dRig[a]!) ?? SOMEBODY}'s dome`.replace(`${SOMEBODY}'s dome`, 'a dome in the dark'); }
    else if (kind === EV.EMP && b === me) {
      const s = this.nearest(x, y);
      for (let r = 0; s && r < w.nr; r++) if (r !== me && w.rigAlive[r] !== 0 && x > w.rigX0[r]! - a && x < w.rigX1[r]! + a && y > w.rigY0[r]! - a && y < w.rigY1[r]! + a) { s.stopped = `switched off ${this.nameOf(r) ?? `${SOMEBODY}, ${this.away(s, x, y)}`}`; s.pulse = true; }
    } else if (kind === EV.FLAK) { const s = this.nearest(x, y); if (s && a !== me) this.news = s.stopped = this.sees(a) ? `shot down by ${this.name(w.rigSeat[a]!)}'s flak` : 'shot down by flak in the dark'; }
  }

  private sees(rig: number): boolean { return rig === this.me || seesNow(this.c, this.seat, this.c.world.rigSeat[rig]!); }
  /** The name of a rig's player, if it can be seen now. */
  private nameOf(rig: number): string | null { return this.sees(rig) ? this.name(this.c.world.rigSeat[rig]!) : null; }
  /** The name of a seat, if the player has ever seen that rig. */
  private met(seat: number): string { return this.c.known[this.seat]?.[seat] || seesNow(this.c, this.seat, seat) ? this.name(seat) : SOMEBODY; }
  /** "3200 away": from the gun to where the shell ended. */
  private away(s: Shot, x: number, y: number): string { return `${distanceText(Math.hypot(x - (s.path[0] ?? x), y - (s.path[1] ?? y)))} away`; }

  private causeOfCore(attacker: number, x: number, y: number): number | string {
    const w = this.c.world, r = this.c.ruin;
    if (attacker >= 0 && attacker !== this.me) return w.rigSeat[attacker]!;
    if (attacker === this.me) return 'own';
    return x < r.left || x > r.right || y > r.floor ? 'ruin' : 'crash';
  }

  /** Where the player takes the others to be at this moment. */
  private targets(): Target[] {
    const { c, seat } = this, w = c.world, out: Target[] = [];
    for (let s = 0; s < c.rigOf.length; s++) {
      const r = c.rigOf[s]!;
      if (s === seat || r < 0 || w.rigAlive[r] === 0 || allied(c.before, seat, s)) continue;
      const k = c.known[seat]?.[s];
      if (seesNow(c, seat, s)) { const j = w.rigCore[r]!; out.push({ seat: s, x: w.jx[j]!, y: w.jy[j]!, now: true, round: c.before.round, name: this.name(s) }); } else if (k) out.push({ seat: s, x: k.x, y: k.y, now: false, round: k.round, name: this.name(s) });
    }
    return out;
  }

  private finish(s: Shot): void {
    if (s.state !== 'done') s.over = this.c.tick;
    s.state = 'done';
    const w = this.c.world, n = s.path.length;
    let hit = s.pulse, text = s.stopped;
    const list = [...s.harm].sort((p, q) => Number(p[0] === this.me) - Number(q[0] === this.me) || Number(q[1].known) - Number(p[1].known) || q[1].core - p[1].core || q[1].beams - p[1].beams);
    const first = list[0];
    if (first) {
      const [rig, d] = first;
      hit = rig !== this.me;
      const what = [Math.round(d.core * 100) >= 1 ? `Core ${Math.min(100, Math.round(d.core * 100))}%` : '', d.beams ? count(d.beams, 'beam') : '', d.parts ? count(d.parts, 'part') : '', d.tanks ? `${d.tanks === 1 ? 'a fuel tank' : `${d.tanks} fuel tanks`} exploded` : ''].filter(Boolean).join(', ');
      if (!d.known) text = `hit ${SOMEBODY}, ${this.away(s, s.path[n - 2] ?? 0, s.path[n - 1] ?? 0)}`;
      else text = `hit ${hit ? `${allied(this.c.before, this.seat, w.rigSeat[rig]!) ? 'your team-mate ' : ''}${this.name(w.rigSeat[rig]!)}` : 'your own rig'}${what ? `: ${what}` : s.pulse ? ', and switched it off' : ', no beam lost'}`;
    } else if (!text) {
      // The shell that came nearest to somebody speaks for all of them.
      const targets = this.targets(), x0 = s.path[0] ?? 0, y0 = s.path[1] ?? 0;
      const wide = (w.terrain?.w ?? 1e6) * 4;
      const kind = s.part === null ? undefined : this.c.rigs[this.seat]!.parts.find(p => p.at === s.part)?.kind, fly = kind && s.shells.length === 1 ? throwOf(kind, w.wind, w.gravity) : null;
      let d = Infinity;
      for (const q of s.shells) {
        const gone = q.x < 0 || q.x > wide || q.y > w.killY;
        const m = missOf(q.lead && n > 3 ? s.path : [x0, y0, q.x, q.y], targets, q.lead && fly ? { ticks: 2, ax: fly.ax, ay: fly.ay } : null);
        const e = m ? Math.hypot(q.x - m.x, q.y - m.y) : Infinity;
        if (gone && !m?.text.startsWith('passes')) { text ||= 'flew off the map'; continue; }
        if (m && e < d && (e < 2500 || m.text.startsWith('passes'))) { d = e; text = m.hit ? (m.now ? `just missed ${m.name}` : `landed where ${m.name} was`) : m.text.replace(/^passes/, 'passed') + (m.blocked ? ', ground in the way' : ''); }
      }
      text ||= `landed ${Math.round(Math.abs((s.path[n - 2] ?? 0) - x0) / 10) * 10} away, nobody in sight`;
    }
    s.report = { ...s.report, path: s.path, text, hit };
  }

  /** Where the shell of an order flew, once it has come down; null: not yet, or it was several at once. */
  flown(part: JointKey, at: number): readonly number[] | null {
    const s = this.shots.find(q => q.part === part && q.at === at);
    return s && s.state === 'done' && s.path.length > 3 && (s.shells.length === 1 || SHELLS[s.kind]?.split) ? s.path : null;
  }

  /** One line for each own shot, by time. Shots still in the air at the end are ended where they are. */
  reports(): ShotReport[] {
    for (const s of this.shots) if (s.state === 'flies') this.finish(s);
    return this.shots.map(s => (s.state === 'waits' ? { ...s.report, text: s.at >= combatTicks(this.c.before) ? '' : 'did not fire' } : s.report)).filter(r => r.text);
  }

  /** Who set off a fuel tank: " (hit by Dent)". */
  private setOff(by: number): string { return by < 0 ? '' : ` (hit by ${by === this.me ? 'your own shot' : this.met(this.c.world.rigSeat[by]!)})`; }

  /** "Core 35% down: Oops 20, the storm 15." and "9 beams gone: 4 to Oops, 3 to the storm, 2 broke under load." Empty: nothing was lost. */
  losses(): string[] {
    const storm = this.c.ruin.kind === 'flood' ? 'the water' : 'the storm';
    const out: string[] = [];
    // (The last blow often does more than was left of the Core: shares of what there was.)
    const raw = [...this.core].reduce((n, [, v]) => n + v, 0), had = this.c.rigs[this.seat]?.core ?? 1, fit = raw > had ? had / raw : 1;
    const core = [...this.core].map(([k, v]) => [k, v * fit] as const).filter(([, v]) => v >= 0.005).sort((p, q) => q[1] - p[1]);
    if (core.length) {
      const all = core.reduce((n, [, v]) => n + v, 0), who = (k: number | string): string => (typeof k === 'number' ? this.met(k) : k.startsWith('t') ? `an exploding fuel tank${this.setOff(Number(k.slice(1)))}` : k === 'ruin' ? storm : k === 'own' ? 'your own shots' : 'hard landings');
      const by = new Map<string, number>();
      for (const [k, v] of core) by.set(who(k), (by.get(who(k)) ?? 0) + v);
      out.push(`Core ${Math.min(100, Math.round(all * 100))}% down: ${[...by].map(([k, v]) => `${k} ${Math.max(1, Math.round(v * 100))}`).join(', ')}.`);
    }
    const beams = [...this.beams].sort((p, q) => q[1] - p[1]);
    if (beams.length) {
      const how = (k: string, n: number): string => (k === 'ruin' ? `${n} to ${storm}` : k === 'load' ? `${n} broke under load` : k === 'crash' ? `${n} in falls and crashes` : k === 'own' ? `${n} to your own shots` : k === 'shot' ? `${n} shot off` : k.startsWith('t') ? `${n} to an exploding fuel tank${this.setOff(Number(k.slice(1)))}` : `${n} to ${this.met(Number(k.slice(1)))}`);
      out.push(`${count(beams.reduce((n, [, v]) => n + v, 0), 'beam')} gone: ${beams.map(([k, n]) => how(k, n)).join(', ')}.`);
    }
    const strained = this.strained(storm);
    if (strained) out.push(strained);
    for (const [by, n] of this.tanks) out.push(`${n === 1 ? 'Your fuel tank' : `${n} of your fuel tanks`} exploded${this.setOff(by)}.`);
    return out;
  }
}

/** "Cannon at 4.0 s" */
export const shotTitle = (r: ShotReport): string => `${r.gun} at ${seconds(r.at)} s`;
