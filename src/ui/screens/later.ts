/* What a tap from Home, a tab or a game opens, the sheets, and the parts of Home that need the bet slip's rules or stand
   under the first screen: one chunk, which `laterScreens.svelte.ts` fetches as soon as the first screen is up. Import from
   here only there: a static import would put all of it back into the first load (test/build.js holds that to a budget). */
export {default as BetSlip} from './BetSlip.svelte';
export {default as GameDetail} from './GameDetail.svelte';
export {default as MemberDetail} from './MemberDetail.svelte';
export {default as MyBets} from './MyBets.svelte';
export {default as Odds} from './Odds.svelte';
export {default as Profile} from './Profile.svelte';
export {default as Results} from './Results.svelte';
export {default as Standings} from './Standings.svelte';
export {default as BoardGame} from '../parts/BoardGame.svelte';
export {default as CardLink} from '../parts/card/CardLink.svelte';
export {default as InviteFriends} from '../parts/invite/InviteFriends.svelte';
export {default as MemberCard} from '../parts/card/MemberCard.svelte';
export {default as SlipDock} from '../parts/SlipDock.svelte';
export {default as PicksSheet} from '../sheets/PicksSheet.svelte';
export {default as ScoringSheet} from '../sheets/ScoringSheet.svelte';
export {default as SettingsSheet} from '../sheets/SettingsSheet.svelte';
export {default as TicketSheet} from '../sheets/TicketSheet.svelte';
export {default as UsernameSheet} from '../sheets/UsernameSheet.svelte';
