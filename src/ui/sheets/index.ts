/* Every sheet's one door: components open sheets only through these openers (kit/sheets.svelte.ts openSheet), never
   by importing another sheet. A heavy sheet passes a loader (() => import(...)) so its code loads on first open. */
import {openSheet} from '../../kit/sheets.svelte.ts';
import PicksSheet from './PicksSheet.svelte';
import ScoringSheet from './ScoringSheet.svelte';
import SettingsSheet from './SettingsSheet.svelte';
import TermsSheet from './TermsSheet.svelte';
import TicketSheet from './TicketSheet.svelte';
import UsernameSheet from './UsernameSheet.svelte';

export const openSettings = () => openSheet('Settings', SettingsSheet, {});
/** the Add to Home Screen guide: a miniature iPhone acting out each tap (lazy: only Safari visitors see it) */
export const openHomeScreenGuide = () =>
  openSheet('Add to Home Screen', () => import('./HomeScreenGuideSheet.svelte'), {});
/** what the phone may tell me, and turning it on (lazy) */
export const openNotifications = () => openSheet('Notifications', () => import('./NotificationsSheet.svelte'), {});
/** the bet slip's picks, bet type, exact stake and sharing */
export const openPicks = () => openSheet('Your picks', PicksSheet, {isForStake: false});
/** the same, with the exact stake ready to type */
export const openExactStake = () => openSheet('Your picks', PicksSheet, {isForStake: true});
/** how the standings are scored */
export const openScoring = () => openSheet('How the season works', ScoringSheet, {});
/** spread, push, live hold: a line for each */
export const openTerms = () => openSheet('Betting terms', TermsSheet, {});
/** one of my bets in full */
export const openTicket = (betId: string) => openSheet('Ticket', TicketSheet, {betId});
export const openUsername = () => openSheet('Change username', UsernameSheet, {});
