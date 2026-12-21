/* Every sheet's one door: components open sheets only through these openers (kit/sheets.svelte.ts openSheet), never
   by importing another sheet. A heavy sheet passes a loader (() => import(...)) so its code loads on first open. */
import {openSheet} from '../../kit/sheets.svelte.ts';
import SettingsSheet from './SettingsSheet.svelte';
import TicketSheet from './TicketSheet.svelte';
import UsernameSheet from './UsernameSheet.svelte';

export const openSettings = () => openSheet('Settings', SettingsSheet, {});
/** the Add to Home Screen guide: a miniature iPhone acting out each tap (lazy: only Safari visitors see it) */
export const openHomeScreenGuide = () =>
  openSheet('Add to Home Screen', () => import('./HomeScreenGuideSheet.svelte'), {});
/** one of my bets in full */
export const openTicket = (betId: string) => openSheet('Ticket', TicketSheet, {betId});
export const openUsername = () => openSheet('Change username', UsernameSheet, {});
