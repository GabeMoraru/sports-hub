/* THE CLUB STORE: everything a screen shows, and everything it can ask for. Screens import this, betSlip.svelte.ts and
   unseenResults.svelte.ts, and nothing else from app/ for club data. Never write `club` from a screen.

   READING. `club.status`: 'loading' | 'signedOut' (offer signInWithGoogle from account.ts) | 'waiting' (the owner has not
   approved you yet) | 'ready'. `club.isOffline`: the server is out of reach; `club.isStale`: what you see is the copy
   saved last time (`club.updatedAt` says when). `club.isSample`: the made-up club (no Firebase configured).
   A list that is `null` is still loading (show a skeleton); `[]` is loaded and empty. `club.week` is `undefined` while
   loading and `null` before the season starts. A board or props entry is missing while loading.
     club.members, club.week, club.chips (my bankroll left), club.bankrolls (everyone's, once betting closes)
     club.boards.nfl?.games / .markets        pregame lines per league (LEAGUES in model/types.ts)
     club.myBets (newest first, open and settled; status says which), club.otherBets (stake and payout null = hidden)
     club.standings, club.bracket, club.rivalry (mine, this week), club.feed (newest first)
     me(), memberById(id), gameById(id), marketById(id) (newest copy), marketsOfGame(id), liveGames()
   Game state, score and clock are on `gameById(id)`; live markets are the ones with `phase === 'live'`, and
   `status === 'suspended'` means show a lock.

   SHOWING A GAME. `const release = showGame(id)` when a game's screen opens (props, live prices, tells the server);
   `showLive(id)` for a live game shown in a list. Call the release when it leaves the screen:
     $effect(() => showGame(gameId));
   (A live game you have an open bet on is followed without asking.)

   BETTING. betSlip.svelte.ts: `toggleSelection(marketId, side)` from an odds button; `slip` and `slipView()` drive the
   sheet; `placeSlip()`. See the top of that file.

   CALLS. `answerOddsChange(betId, accept)`, `approveMember(memberId, approve)`, `react(feedItemId, reaction | null)`,
   `shareBet(betId)`. Each rejects with a CallError: show `callMessage(error)` where the tap was.

   RESULTS. unseenResults.svelte.ts: `unseenResults()` (biggest last), `markSeen(betId)`.

   SAMPLE DATA. `?scenario=` firstWeek | bustedOut | bigWinWaiting | playoffs | waitingForApproval | emptyFeed | offline |
   longNames | marketsSuspended. `&seed=7` changes the made-up club's dice. Tests hold it still with pace.scale = 1000. */
import type {Game, Market, Reaction} from '../model/types.ts';
import type {ClubSource} from './clubSource.ts';
import {emptyClub} from './clubState.ts';
import type {ClubState} from './clubState.ts';
import {startClub} from './clubWiring.ts';

export {CallError} from './clubSource.ts';
export type {Board, CallCode, PublicBet, SessionState} from './clubSource.ts';
export type {ClubState} from './clubState.ts';
export {callMessage} from './messages.ts';

export const club: ClubState = $state({
  ...emptyClub(),
  isSample: false,
  get rivalry() {
    return this.rivalries?.find((one) => one.memberId === this.memberId) ?? null;
  },
});

export const memberById = (id: string) => club.members?.find((member) => member.id === id) ?? null;
export const me = () => (club.memberId ? memberById(club.memberId) : null);
export const gameById = (id: string): Game | null => club.games[id] ?? null;

/** a game's markets: live ones first, then the pregame lines and props */
export function marketsOfGame(gameId: string): Market[] {
  const found = new Map<string, Market>();
  const board = Object.values(club.boards).flatMap((one) => one.markets.filter((market) => market.gameId === gameId));
  // the later copy of the same market wins
  for (const market of [...board, ...(club.props[gameId] ?? []), ...(club.liveMarkets[gameId] ?? [])])
    found.set(market.id, market);
  return [...found.values()].sort((a, b) => Number(b.phase === 'live') - Number(a.phase === 'live'));
}
/** market ids start with their game's id */
export const marketById = (id: string) =>
  marketsOfGame(id.slice(0, id.indexOf(':'))).find((market) => market.id === id) ?? null;
export const liveGames = () => Object.values(club.games).filter((game) => game.state === 'live');

let source: ClubSource | null = null;
const wiring = startClub(club, (loaded) => {
  source = loaded;
});
/** resolves once the source is loaded and being watched */
export const clubStarted = wiring.started;
export const showGame = (gameId: string) => wiring.showGame(gameId);
export const showLive = (gameId: string) => wiring.showLive(gameId);

export async function loadedSource(): Promise<ClubSource> {
  await wiring.started;
  return source!;
}

export const answerOddsChange = async (betId: string, accept: boolean) =>
  (await loadedSource()).answerOddsChange(betId, accept);
export const approveMember = async (memberId: string, approve: boolean) =>
  (await loadedSource()).approveMember(memberId, approve);
export const react = async (feedItemId: string, reaction: Reaction | null) =>
  (await loadedSource()).react(feedItemId, reaction);
export const shareBet = async (betId: string) => (await loadedSource()).shareBet(betId);
