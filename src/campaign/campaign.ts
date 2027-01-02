// The campaign as the page uses it: progress and designs of this device, and everything that changes them. The same game may be
// open in two tabs: before every change what is stored is read again, so that none takes away what the other has done.

import { sameName } from '../session/room';
import type { KeyStore } from '../session/store';
import type { MissionResult } from '../sim/missions/types';
import type { BuildOp, Refusal, Rig } from '../sim/types';
import type { Design } from './designs';
import { addDesign, designOf, withoutDesign } from './designs';
import { campaignFileName, campaignFileText, merge, readCampaignFile } from './file';
import type { Cogs, MissionProgress, Progress, Recorded } from './progress';
import { NO_PROGRESS, cogCount, cogList, cogMask, cogsOf, hintDue, mergeProgress, nextMission, openMissions, progressOf, record, sectionOpen, withBuild } from './progress';
import type { Section } from './sections';
import { COGS_EACH, sectionsOf } from './sections';
import { CAMPAIGN_KEY, DESIGNS_KEY, RESULTS, loadDesigns, loadProgress, loadUnread, saveDesigns, saveProgress } from './store';

export interface MissionView { id: string; open: boolean; won: boolean; cogs: Cogs; progress: MissionProgress }
export interface SectionView extends Section {
  open: boolean;
  /** Cogs the player has of it, and all it has. */
  cogs: number;
  most: number;
  /** Cogs still missing in the section before; 0 once it is open. */
  missing: number;
  missions: MissionView[];
}

/** What a file brought. */
export interface Imported {
  ok: true;
  /** Missions of which anything got better (cogs, time, money), cogs that are new, designs that are new. */
  missions: number;
  cogs: number;
  designs: number;
  /** Designs that found no room, and entries that were not understood. */
  left: number;
  dropped: number;
  /** All of it in one or two sentences. */
  text: string;
}

/** What this page has, and how sure that is; for the player's account (src/account). */
export interface CampaignCopy {
  progress: Progress;
  designs: readonly Design[];
  /** Whether the list of designs could be read from the store. If not, one that is missing here was not deleted by the player. */
  known: boolean;
  /** Stored, but only a newer version can read it: missions with such a build, and names of designs. */
  unread: { builds: readonly string[]; designs: readonly string[] };
  /** What only this page has, since the store does not take it: last builds of these missions, and changes of the designs. */
  loose: { builds: readonly string[]; designs: boolean };
}

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

export class Campaign {
  private held: Progress = NO_PROGRESS;
  private own: readonly Design[] = [];
  /** What the store could not take: this page knows more than it does. Results of tries, last builds (of these missions), designs. */
  private resultsDue = false;
  private readonly buildsDue = new Set<string>();
  private designsDue = false;
  /** Names of designs that this page has given to another rig, until that is stored. */
  private readonly renamed = new Set<string>();
  private readonly listeners = new Set<() => void>();

  /** `ids`: all missions in order. */
  constructor(private readonly store: KeyStore, readonly ids: readonly string[]) {
    this.pull();
  }

  get progress(): Progress { return this.held; }
  get designs(): readonly Design[] { return this.own; }
  /** What this device does not keep at the moment (storage is blocked or full, or a newer version of the game wrote there); null: everything is kept. */
  get unkept(): 'progress' | 'designs' | 'builds' | null { return this.resultsDue ? 'progress' : this.designsDue ? 'designs' : this.buildsDue.size > 0 ? 'builds' : null; }

  /** (Its `cogs` are those that count now.) */
  mission(id: string): MissionProgress { const p = progressOf(this.held, id), cogs = cogMask(this.held, id); return cogs === p.cogs ? p : { ...p, cogs }; }
  isOpen(id: string): boolean { return openMissions(this.ids, this.held).has(id); }
  next(id: string): string | null { return nextMission(this.ids, this.held, id); }
  hintDue(id: string): boolean { return hintDue(this.held, id); }
  /** Cogs of the whole campaign. */
  get cogs(): { have: number; most: number } { return { have: cogsOf(this.held, this.ids), most: this.ids.length * COGS_EACH }; }

  sections(): SectionView[] {
    const open = openMissions(this.ids, this.held);
    const all = sectionsOf(this.ids);
    return all.map(s => {
      const isOpen = sectionOpen(this.ids, this.held, s.index);
      return {
        ...s, open: isOpen, cogs: cogsOf(this.held, s.ids), most: s.ids.length * COGS_EACH,
        missing: isOpen ? 0 : Math.max(0, s.needs - cogsOf(this.held, all[s.index - 1]?.ids ?? [])),
        missions: s.ids.map(id => {
          const progress = this.mission(id);
          return { id, open: open.has(id), won: (progress.cogs & 1) !== 0, cogs: cogList(progress.cogs), progress };
        }),
      };
    });
  }

  /** A try is over. `build` null: the kept one stays as it is. `again`: the same try as the last time, and there is more to it now. */
  record(id: string, result: MissionResult, build: readonly BuildOp[] | null, again = false): Recorded {
    this.pull();
    const done = record(this.held, id, result, build, again);
    this.setProgress(done.progress, build ? [id] : []);
    return done;
  }
  /** What the player has built so far in a mission. */
  saveDraft(id: string, build: readonly BuildOp[]): void {
    this.pull();
    if (JSON.stringify(this.mission(id).build ?? []) !== JSON.stringify(build)) this.setProgress(withBuild(this.held, id, build), [id]);
  }

  saveDesign(rig: Rig, name: string): { ok: true; design: Design; replaced: boolean } | Refusal {
    this.pull();
    const design = designOf(rig, name);
    const done = addDesign(this.own, design);
    if (!done.ok) return done;
    this.renamed.add(design.name);
    this.setDesigns(done.designs);
    return { ok: true, design, replaced: done.replaced };
  }
  removeDesign(name: string): void {
    this.pull();
    this.setDesigns(withoutDesign(this.own, name));
  }

  exportText(date = new Date()): string {
    this.pull();
    return campaignFileText(this.held, this.own, date);
  }
  exportName(date = new Date()): string { return campaignFileName(date); }

  /** Adds what a file has to what is here. Nothing is ever taken away. */
  importText(text: unknown): Imported | { ok: false; code: string; message: string } {
    const file = readCampaignFile(text, this.ids);
    if (!file.ok) return file;
    this.pull();
    const before = this.held;
    const both = merge({ progress: before, designs: this.own }, file.value);
    const better = this.ids.filter(id => {
      const x = progressOf(before, id);
      const y = progressOf(both.progress, id);
      return cogMask(before, id) !== cogMask(both.progress, id) || x.best !== y.best || x.least !== y.least;
    });
    const cogs = better.reduce((sum, id) => sum + cogCount(cogMask(both.progress, id) & ~cogMask(before, id)), 0);
    this.setProgress(both.progress, Object.keys(both.progress.missions).filter(id => both.progress.missions[id]!.build !== before.missions[id]?.build));
    if (both.added > 0) this.setDesigns(both.designs);
    const parts = [...(better.length > 0 ? [count(better.length, 'mission'), count(cogs, 'cog')] : []), ...(both.added > 0 ? [count(both.added, 'design')] : [])];
    const list = parts.length > 2 ? `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]!}` : parts.join(' and ');
    const more = both.left > 0 ? ` There was no room for ${count(both.left, 'design')}.` : '';
    return {
      ok: true, missions: better.length, cogs, designs: both.added, left: both.left, dropped: file.dropped,
      text: (list ? `${list} added.` : 'There was nothing new in that file.') + more,
    };
  }

  /** Everything as it is now, together with what other tabs have stored. */
  copy(): CampaignCopy {
    this.pull();
    return {
      progress: this.held, designs: this.own, known: loadDesigns(this.store).value !== null, unread: loadUnread(this.store),
      loose: { builds: [...this.buildsDue], designs: this.designsDue },
    };
  }
  /**
   * Takes in what the player's account has made of a `copy()`: results are added, last builds and designs are replaced. Nothing may happen
   * between the two calls. What the store does not take is `loose` in the next copy.
   */
  take(progress: Progress, designs: readonly Design[]): void {
    const both = mergeProgress(progress, this.held), ids = Object.keys(both.missions);
    const builds = ids.filter(id => JSON.stringify(both.missions[id]!.build) !== JSON.stringify(this.held.missions[id]?.build));
    const results = ids.some(id => RESULTS.some(k => progressOf(both, id)[k] !== progressOf(this.held, id)[k]));
    const rigs = JSON.stringify(designs) !== JSON.stringify(this.own);
    if (!results && !rigs && builds.length === 0) return;
    this.held = both;
    if (results) this.resultsDue = true;
    for (const id of builds) this.buildsDue.add(id);
    if (rigs) { this.own = designs; this.designsDue = true; }
    this.write();
  }
  /** Forgets what this page knows and has only what is stored now: the player has signed out, here or in another tab, and their copy is gone. */
  restart(): void {
    this.held = NO_PROGRESS;
    this.own = [];
    this.resultsDue = this.designsDue = false;
    this.buildsDue.clear();
    this.renamed.clear();
    // (Nor what the store could not take: it is still in the memory of this page, and would be taken for stored.)
    for (const key of [CAMPAIGN_KEY, DESIGNS_KEY]) this.store.forget?.(key);
    this.pull();
    this.tell();
  }

  /** Read again what is stored: another tab may have changed it (the page calls this on its `storage` event). */
  refresh(): void {
    const old = [this.held, this.own];
    this.pull();
    if (JSON.stringify([this.held, this.own]) !== JSON.stringify(old)) this.tell();
  }
  /** Called after every change; the result ends it. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  /** Take in what is stored. It is the newest there is, but for what this page could not write. */
  private pull(): void {
    const p = loadProgress(this.store, this.ids).value;
    if (p) {
      const mine = this.held;
      this.held = mergeProgress(p, mine);
      for (const id of this.buildsDue) { const build = mine.missions[id]?.build; if (build) this.held = withBuild(this.held, id, build); }
    }
    const d = loadDesigns(this.store).value;
    if (d) this.own = this.designsDue ? [...this.own, ...d.filter(o => !this.own.some(q => sameName(q.name, o.name)))] : d;
  }
  /** `builds`: the missions whose last build is another one now. */
  private setProgress(progress: Progress, builds: readonly string[]): void {
    this.held = progress;
    this.resultsDue = true;
    for (const id of builds) this.buildsDue.add(id);
    this.write();
  }
  private setDesigns(designs: readonly Design[]): void {
    this.own = designs;
    this.designsDue = true;
    this.write();
  }
  /** Everything the store does not have yet; also what did not fit before, since there may be room by now. */
  private write(): void {
    if (this.designsDue && saveDesigns(this.store, this.own, this.renamed)) { this.designsDue = false; this.renamed.clear(); }
    if (this.resultsDue || this.buildsDue.size > 0) {
      const wrote = saveProgress(this.store, this.held, this.buildsDue);
      this.resultsDue = !wrote.results;
      this.buildsDue.clear();
      for (const id of wrote.missing) this.buildsDue.add(id);
    }
    this.tell();
  }
  private tell(): void { for (const listener of [...this.listeners]) listener(); }
}
