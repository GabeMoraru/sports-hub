/* THE HUB STORE: everything a screen shows, and everything it can ask for. Screens import this, betSlip.svelte.ts and
   unseenResults.svelte.ts, and nothing else from app/ for this data. Never write `hub` from a screen.

   READING. `hub.status`: 'loading' | 'signedOut' (offer `signIn()`) | 'choosingUsername' (ask for one, then
   `createProfile`) | 'ready'. `hub.isOffline`: the server is out of reach (`hub.hasLoadFailed`: the
   data's code never came; it is tried again on the way back to the app, or by `loadAgain()`); `hub.isStale`: what you see is the copy
   saved last time (`hub.updatedAt`: when the server last read the prices shown). `hub.isSample`: made-up data (no Firebase configured).
   A list that is `null` is still loading (show a skeleton); `[]` is loaded and empty. `hub.week` is `undefined` while
   loading and `null` before the season starts. A board or props entry is missing while loading.
     hub.members, hub.week, hub.chips (my bankroll left), hub.bankrolls (everyone's, once betting closes)
     hub.boards.nfl?.games / .markets        pregame lines per league (LEAGUES in model/types.ts)
     hub.myBets (newest first, open and settled; status says which), hub.otherBets (stake and payout null = hidden;
       show `shownOtherBets()` of table.svelte.ts: public chips wait until I have watched them turn over)
     hub.groupParlays (through groupParlays.ts, which also adds a pick, takes one back and locks)
     hub.standings, hub.bracket, hub.feed (newest first), recordAgainst(memberId) (my head-to-head: wins, losses, ties)
     me(), memberById(id), gameById(id), marketById(id) (newest copy), marketsOfGame(id),
     liveGames()
   Game state, score, clock and situation (down and spot, or count and bases) are on `gameById(id)`; `statsOf(leg)` is
   how a prop's player is doing; live markets are the ones with `phase === 'live'`, and
   `status === 'suspended'` means show a lock (`hub.quietLive[gameId]`: because its prices have stopped coming).

   SHOWING A GAME. `const release = showGame(id)` when a game's screen opens (props, live prices, tells the server);
   `showLive(id)` for a live game shown in a list. Call the release when it leaves the screen:
     $effect(() => showGame(gameId));
   (A live game you have an open bet on is followed without asking.)

   SHOWING A MEMBER. `$effect(() => showHistory(memberId))` fills `hub.history[memberId]`: final weeks and past seasons, one
   read. Screens read it through mySeason.ts.

   MY RIVAL OF THE WEEK. rival.svelte.ts, never `hub.week.pairings`: it can tell how my last week went.

   A SEASON GONE BY. `showSeason(seasonId)` fills `hub.finishedSeasons[seasonId]` the same way; its champion, how they got
   there and whether the crowning still waits to be watched are in crowning.ts.

   TODAY'S CARD. dailyCard.svelte.ts: `todaysCard()`, `unreadCard()`, `sideOn(game)`, `pickSide(card, gameId, side)`.
   `$effect(showCardTable)` fills `hub.cardTable`, the week's table and everyone's runs.

   BETTING. betSlip.svelte.ts: `toggleSelection(marketId, side)` from an odds button; `slip` and `slipView()` drive the
   sheet; `placeSlip()`. See the top of that file.

   CALLS. `signIn()`, `createProfile(username, usePhoto)`, `changeUsername(username)`,
   `answerOddsChange(betId, accept)`, `react(feedItemId, reaction | null)`, `shareBet(betId)`. Each rejects with a
   CallError: show `callMessage(error)` where the tap was.

   RESULTS. unseenResults.svelte.ts: `unseenResults()` (biggest last), `markSeen(betId)`. Until they are seen, nothing
   but the bet slip may give them away: show `shownChips()`, never `hub.chips`, and `shownFeed()`, never `hub.feed`.

   SAMPLE DATA. `?scenario=` firstWeek | bustedOut | bigWinWaiting | playoffs | signedOut | choosingUsername |
   emptyFeed | offline | longNames | marketsSuspended | bettingClosed | playoffsClosed | championship |
   championshipLost | seasonOver | seasonOverLost | fourMembers | fiftyMembers | mondayNight | mondayNightTwo |
   mondayNightFifty | mondayNightPlayoffs |
   cardFresh | cardClean | noCard. `&push=` decline | blocked | notYet | notOnHomeScreen | tooOld |
   unsupported: notifications on such a phone (sample/samplePush.ts). `&seed=7` changes the dice. Hold it still with pace.scale. */
import type {Bet, BetLeg, Game, HeadToHead, Market, PlayerStats, Reaction} from '../model/types.ts';
import type {HubSource, PublicBet} from './hubSource.ts';
import {emptyHub} from './hubState.ts';
import type {HubState} from './hubState.ts';
import {loadAgain, startHub} from './hubWiring.ts';
import {gameIdOf} from './marketIds.ts';

export {CallError} from './hubSource.ts';
export type {Board, CallCode, PublicBet, SessionState} from './hubSource.ts';
export type {HubState} from './hubState.ts';
export {callMessage} from './messages.ts';
export {loadAgain};

export const hub: HubState = $state({
  ...emptyHub(),
  isSample: false,
});

export const memberById = (id: string) => hub.members?.find((member) => member.id === id) ?? null;
/** my record against another member; zeros when we have not met in a counted week */
export function recordAgainst(opponentId: string): HeadToHead {
  const memberId = hub.memberId ?? '';
  return (
    hub.headToHead?.find((one) => one.memberId === memberId && one.opponentId === opponentId) ?? {
      memberId,
      opponentId,
      wins: 0,
      losses: 0,
      ties: 0,
    }
  );
}
export const me = () => (hub.memberId ? memberById(hub.memberId) : null);
export const gameById = (id: string): Game | null => hub.games[id] ?? null;
/** the numbers so far of a prop's player, while his game is followed; null when they are not known */
export const statsOf = ({gameId, prop}: Pick<BetLeg, 'gameId' | 'prop'>): PlayerStats | null =>
  (prop && hub.livePlayers[gameId]?.[prop.playerId]) ?? null;

/** the boards' markets by game, sorted out once a change: a board asks for each of its games many times over */
const boardMarkets = $derived(
  Map.groupBy(
    Object.values(hub.boards).flatMap((one) => one.markets),
    (market) => market.gameId,
  ),
);
/** a game's markets: live ones first, then the pregame lines and props */
export function marketsOfGame(gameId: string): Market[] {
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- scratch for one lookup, never state
  const found = new Map<string, Market>();
  const live = hub.liveMarkets[gameId] ?? [];
  const onOffer = hub.quietLive[gameId]
    ? live.map((market): Market => (market.status === 'open' ? {...market, status: 'suspended'} : market))
    : live;
  // the later copy of the same market wins
  for (const market of [...(boardMarkets.get(gameId) ?? []), ...(hub.props[gameId] ?? []), ...onOffer])
    found.set(market.id, market);
  return [...found.values()].sort((a, b) => Number(b.phase === 'live') - Number(a.phase === 'live'));
}
/** every bet on this phone, mine and those of the others I may see */
const bets = $derived(
  new Map([...(hub.myBets ?? []), ...(hub.otherBets ?? [])].map((bet): [string, Bet | PublicBet] => [bet.id, bet])),
);
export const betById = (id: string) => bets.get(id) ?? null;
/** market ids start with their game's id */
export const marketById = (id: string) => marketsOfGame(gameIdOf(id)).find((market) => market.id === id) ?? null;
export const liveGames = () => Object.values(hub.games).filter((game) => game.state === 'live');

let source: HubSource | null = null;
const wiring = startHub(hub, (loaded) => {
  source = loaded;
});
/** resolves once the source is loaded and being watched */
export const hubStarted = wiring.started;
export const showGame = (gameId: string) => wiring.showGame(gameId);
export const showHistory = (memberId: string) => wiring.showHistory(memberId);
export const showCardTable = () => wiring.showCardTable();
export const showSeason = (seasonId: string) => wiring.showSeason(seasonId);
export const showLive = (gameId: string) => wiring.showLive(gameId);

export async function loadedSource(): Promise<HubSource> {
  await wiring.started;
  return source!;
}

export const answerOddsChange = async (betId: string, accept: boolean) =>
  (await loadedSource()).answerOddsChange(betId, accept);
export const signIn = async () => (await loadedSource()).signIn();
export const createProfile = async (username: string, usePhoto: boolean) =>
  (await loadedSource()).createProfile(username, usePhoto);
export const changeUsername = async (username: string) => (await loadedSource()).changeUsername(username);
export const react = async (feedItemId: string, reaction: Reaction | null) =>
  (await loadedSource()).react(feedItemId, reaction);
export const shareBet = async (betId: string) => (await loadedSource()).shareBet(betId);
