// The campaign as the page uses it: progress and designs of this device, and everything that changes them. The same game may be
// open in two tabs: before every change what is stored is read again, so that none takes away what the other has done.

import type { KeyStore } from '../session/store';
import type { MissionResult } from '../sim/missions/types';
import type { BuildOp, Refusal, Rig } from '../sim/types';
import type { Design } from './designs';
import { addDesign, designOf, mergeDesigns, withoutDesign } from './designs';
import { campaignFileName, campaignFileText, merge, readCampaignFile } from './file';
import type { Cogs, MissionProgress, Progress, Recorded } from './progress';
import { NO_PROGRESS, cogCount, cogList, cogsOf, hintDue, mergeProgress, nextMission, openMissions, progressOf, record, sectionOpen, withBuild } from './progress';
import type { Section } from './sections';
import { COGS_EACH, sectionsOf } from './sections';
import { loadDesigns, loadProgress, saveDesigns, saveProgress } from './store';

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

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

export class Campaign {
  private held: Progress = NO_PROGRESS;
  private own: readonly Design[] = [];
  /** The last writing did not succeed: this page knows more than the store. */
  private unsaved = false;
  private unsavedDesigns = false;
  private readonly listeners = new Set<() => void>();

  /** `ids`: all missions in order. */
  constructor(private readonly store: KeyStore, readonly ids: readonly string[]) {
    this.pull();
  }

  get progress(): Progress { return this.held; }
  get designs(): readonly Design[] { return this.own; }
  /** False while this device does not keep what is new (no room, or a newer version of the game wrote there). */
  get kept(): boolean { return !this.unsaved && !this.unsavedDesigns; }

  mission(id: string): MissionProgress { return progressOf(this.held, id); }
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
          const progress = progressOf(this.held, id);
          return { id, open: open.has(id), won: (progress.cogs & 1) !== 0, cogs: cogList(progress.cogs), progress };
        }),
      };
    });
  }

  /** A try is over. */
  record(id: string, result: MissionResult, build: readonly BuildOp[]): Recorded {
    this.pull();
    const done = record(this.held, id, result, build);
    this.setProgress(done.progress);
    return done;
  }
  /** What the player has built so far in a mission. */
  saveDraft(id: string, build: readonly BuildOp[]): void {
    this.pull();
    if (JSON.stringify(this.mission(id).build ?? []) !== JSON.stringify(build)) this.setProgress(withBuild(this.held, id, build));
  }

  saveDesign(rig: Rig, name: string): { ok: true; design: Design; replaced: boolean } | Refusal {
    this.pull();
    const design = designOf(rig, name);
    const done = addDesign(this.own, design);
    if (!done.ok) return done;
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
    const file = readCampaignFile(text);
    if (!file.ok) return file;
    this.pull();
    const before = this.held;
    const both = merge({ progress: before, designs: this.own }, file.value);
    const better = this.ids.filter(id => {
      const x = progressOf(before, id);
      const y = progressOf(both.progress, id);
      return x.cogs !== y.cogs || x.best !== y.best || x.least !== y.least;
    });
    const cogs = better.reduce((sum, id) => sum + cogCount(progressOf(both.progress, id).cogs & ~progressOf(before, id).cogs), 0);
    this.setProgress(both.progress);
    if (both.added > 0) this.setDesigns(both.designs);
    const parts = [...(better.length > 0 ? [count(better.length, 'mission'), count(cogs, 'cog')] : []), ...(both.added > 0 ? [count(both.added, 'design')] : [])];
    const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]!}` : parts[0];
    const more = both.left > 0 ? ` There was no room for ${count(both.left, 'design')}.` : '';
    return {
      ok: true, missions: better.length, cogs, designs: both.added, left: both.left, dropped: file.dropped,
      text: (list ? `${list} added.` : 'There was nothing new in that file.') + more,
    };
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

  /** Take in what is stored. It is the newest there is, unless this page could not write. */
  private pull(): void {
    const p = loadProgress(this.store).value;
    if (p) this.held = this.unsaved ? mergeProgress(this.held, p) : mergeProgress(p, this.held);
    const d = loadDesigns(this.store).value;
    if (d) this.own = this.unsavedDesigns ? mergeDesigns(this.own, d).designs : d;
  }
  private setProgress(progress: Progress): void {
    this.held = progress;
    this.unsaved = loadProgress(this.store).newer || saveProgress(this.store, progress) !== 'all';
    this.tell();
  }
  private setDesigns(designs: readonly Design[]): void {
    this.own = designs;
    this.unsavedDesigns = loadDesigns(this.store).newer || !saveDesigns(this.store, designs);
    this.tell();
  }
  private tell(): void { for (const listener of [...this.listeners]) listener(); }
}
