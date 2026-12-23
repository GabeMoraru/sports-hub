/* Another member's pick on my slip: when Tail and Fade are offered, the same wherever a bet of theirs shows. betSlip.svelte.ts
   does it. Read inside `$derived`. */
import {canFade, marketRefusal} from '../model/betting.ts';
import type {Bet, BetLeg, Market} from '../model/types.ts';
import {serverNow} from './clock.svelte.ts';
import {gameById, hub, marketById, marketsOfGame} from './hub.svelte.ts';
import type {PublicBet} from './hubSource.ts';
import {pregameIdOf} from './marketIds.ts';
import {isOutOfChips} from './mySeason.ts';

/** the same pick today, if it can be bet: a pregame line that has gone live is found under its live market */
export function marketForLeg(leg: BetLeg): Market | null {
  const {week} = hub;
  const pregameId = pregameIdOf(leg.marketId);
  const isOpen = (market: Market | null) =>
    !!week && !!market && !marketRefusal(market, gameById(leg.gameId) ?? undefined, week, serverNow());
  return [marketById(pregameId + ':live'), marketById(pregameId)].find(isOpen) ?? null;
}
/** The same pick before the start, at whatever line it has now: a prop's market is another one once its number moves. */
export function pregameMarketFor(leg: BetLeg): Market | null {
  const isSamePick = ({phase, kind, prop, selections}: Market) =>
    phase === 'pregame' &&
    kind === leg.marketKind &&
    prop?.playerId === leg.prop?.playerId &&
    prop?.stat === leg.prop?.stat &&
    selections.some(({side}) => side === leg.side);
  const {week} = hub;
  const game = gameById(leg.gameId) ?? undefined;
  const markets = marketsOfGame(leg.gameId).filter(
    (market) => week && isSamePick(market) && !marketRefusal(market, game, week, serverNow()),
  );
  return markets.find(({id}) => id === leg.marketId) ?? markets[0] ?? null;
}
export const hasOpenLines = (bet: Bet | PublicBet) => bet.legs.every((leg) => !!marketForLeg(leg));

/** may I still take this pick? Never offered to someone out of chips. Its lines may be down for now (`hasOpenLines`). */
export function canTail(bet: Bet | PublicBet): boolean {
  if (bet.memberId === hub.memberId || bet.status !== 'open' || hub.week?.status !== 'open' || hub.isOffline)
    return false;
  const isOver = bet.legs.some((leg) => ['final', 'canceled', 'postponed'].includes(hub.games[leg.gameId]?.state));
  return !isOver && !isOutOfChips();
}
/** and may I take the other side? */
export const canFadeNow = (bet: Bet | PublicBet) =>
  canTail(bet) && canFade(bet as Bet, marketForLeg(bet.legs[0]) ?? undefined);
