// The public face of the campaign outside of a battle.

export { Campaign } from './campaign';
export type { CampaignCopy, Imported, MissionView, SectionView } from './campaign';
export { DESIGNS_MAX, DESIGN_NAME_MAX, cleanDesignName, designOf, designOps } from './designs';
export type { Design, DesignLimits, DesignRefusal, DesignSteps, Ware } from './designs';
export { campaignFileName, campaignFileText, merge, readCampaignFile } from './file';
export type { CampaignData, CampaignFile } from './file';
export { HINT_AFTER, cogCount, cogList, cogsOf, hintDue, isWon, missionOpen, nextMission, progressOf, record, sectionOpen } from './progress';
export type { Cogs, MissionProgress, Progress, Recorded } from './progress';
export { shorten } from './shorten';
export { COGS_EACH, SECTION_TITLES, gateFor, sectionIndex, sectionsOf } from './sections';
export type { Section } from './sections';
export { CAMPAIGN_KEY, DESIGNS_KEY } from './store';
