/* Every sheet's one door: components open sheets only through these openers (kit/sheets.svelte.ts openSheet), never
   by importing another sheet. A heavy sheet passes a loader (() => import(...)) so its code loads on first open; the
   others come with the later screens (laterScreens.svelte.ts), at hand by the time of a tap. */
import {openSheet} from '../../kit/sheets.svelte.ts';
import {laterSheet} from '../laterScreens.svelte.ts';

export const openSettings = () => openSheet('Settings', laterSheet('SettingsSheet'), {});
/** the Add to Home Screen guide: a miniature iPhone acting out each tap (lazy: only Safari visitors see it) */
export const openHomeScreenGuide = () =>
  openSheet('Add to Home Screen', () => import('./HomeScreenGuideSheet.svelte'), {});
/** what the phone may tell me, and turning it on (lazy) */
export const openNotifications = () => openSheet('Notifications', () => import('./NotificationsSheet.svelte'), {});
/** the bet slip's picks, bet type, exact stake and sharing */
export const openPicks = () => openSheet('Your picks', laterSheet('PicksSheet'), {isForStake: false});
/** the same, with the exact stake ready to type */
export const openExactStake = () => openSheet('Your picks', laterSheet('PicksSheet'), {isForStake: true});
/** how the standings are scored */
export const openScoring = () => openSheet('How the season works', laterSheet('ScoringSheet'), {});
/** spread, push, live hold: a line for each (lazy: all words) */
export const openTerms = () => openSheet('Betting terms', () => import('./TermsSheet.svelte'), {});
/** one of my bets in full */
export const openTicket = (betId: string) =>
  openSheet('Ticket', laterSheet('TicketSheet'), {
    betId,
  });
export const openUsername = () => openSheet('Change username', laterSheet('UsernameSheet'), {});
