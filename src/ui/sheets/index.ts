/* Every sheet's one door: components open sheets only through these openers (kit/sheets.svelte.ts openSheet), never
   by importing another sheet. A heavy sheet passes a loader (() => import(...)) so its code loads on first open. */
import {openSheet} from '../../kit/sheets.svelte.ts';
import PicksSheet from './PicksSheet.svelte';
import ScoringSheet from './ScoringSheet.svelte';
import SettingsSheet from './SettingsSheet.svelte';

export const openSettings = () => openSheet('Settings', SettingsSheet, {});
/** the Add to Home Screen guide: a miniature iPhone acting out each tap (lazy: only Safari visitors see it) */
export const openHomeScreenGuide = () =>
  openSheet('Add to Home Screen', () => import('./HomeScreenGuideSheet.svelte'), {});
/** the bet slip's picks, bet type, exact stake and sharing */
export const openPicks = () => openSheet('Your picks', PicksSheet, {});
/** how the standings are scored */
export const openScoring = () => openSheet('How the table works', ScoringSheet, {});
