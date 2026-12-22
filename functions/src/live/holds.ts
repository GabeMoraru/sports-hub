/* The end of a live bet's hold: decided by the rules from prices read after it (src/model/liveHold.ts). */
import {answerOffer, decideHold, holdEndsAt} from '../../../src/model/liveHold.ts';
import type {BetLeg, Market} from '../../../src/model/types.ts';
import {changeBet} from '../bets/changeBet.ts';
import {AUDIT_AFTER} from '../bets/settle.ts';
import {propsForHold} from '../lines/props.ts';
import {tellOddsChanged} from '../push/oddsChanged.ts';
import {MINUTE, readGames, runAll, type Server, type StoredBet} from '../server.ts';
import type {LiveNode} from './poll.ts';

/** the pregame legs of a parlay that waits for its live one: they must still be on offer too */
async function readPregameMarkets(server: Server, bet: StoredBet): Promise<Market[]> {
  const legs = bet.legs.filter(({phase}) => phase === 'pregame');
  const games = await readGames(
    server,
    legs.map(({gameId}) => gameId),
  );
  const read = await Promise.all(
    legs.map(async ({gameId, league, marketKind}) => {
      const game = games.find(({id}) => id === gameId);
      if (marketKind !== 'playerProp') return server.feeds.gameOdds(league, gameId);
      return (game && (await propsForHold(server, game, bet.memberId))) ?? [];
    }),
  );
  return read.flat();
}

async function endHold(
  server: Server,
  waiting: StoredBet,
  nodes: ReadonlyMap<string, LiveNode>,
  present: ReadonlySet<string>,
): Promise<void> {
  const now = server.now();
  if (waiting.status === 'oddsChanged') {
    if (now < (waiting.offer?.expiresAt ?? 0)) return;
    await changeBet(server, waiting.id, (bet, {week}) =>
      server.now() >= (bet.offer?.expiresAt ?? Infinity) ? answerOffer(bet, false, week, server.now()) : bet,
    );
    return;
  }
  if (now < holdEndsAt(waiting)) return;
  const liveLegs = waiting.legs.filter(({phase}) => phase === 'live');
  const live = liveLegs.flatMap(({gameId}) => nodes.get(gameId)?.markets ?? []);
  // a game that could not be read this round: its last known price is too old, so the rules wait or give up
  const unread = liveLegs
    .filter(({gameId}) => !nodes.has(gameId))
    .flatMap(({gameId, marketId}) => [{id: marketId, gameId, status: 'open', checkedAt: 0} as Market]);
  const pregame = await readPregameMarkets(server, waiting).catch((error: unknown) => {
    // tried again next round; after two minutes the rules turn the bet away with whatever is known
    if (now < holdEndsAt(waiting) + 2 * MINUTE) throw error;
    return [];
  });
  const markets = [...live, ...unread, ...pregame];
  // A move the poller found on its first look at a game may be older than that look. If the line still stood where it
  // was when the bet was placed, it had moved by then or not at all: nobody escapes the past-posting check by betting on
  // a game the server was not following.
  const movedAt = ({marketId, gameId, side}: BetLeg, index: number) => {
    const market = markets.find(({id}) => id === marketId);
    if (!market) return 0;
    const isSeen = market.movedAt > (nodes.get(gameId)?.followedSince ?? 0);
    const quoted = waiting.quote?.legs[index];
    const now = market.selections.find((selection) => selection.side === side);
    const isAsQuoted = !!quoted && now?.line === quoted.line && now.price === quoted.price;
    return !isSeen && isAsQuoted ? Math.min(market.movedAt, waiting.quote?.at ?? 0) : market.movedAt;
  };
  // set by the run of the transaction that counts, so that two pollers never both say it
  const offer = {isMade: false};
  const decide = (bet: StoredBet, at: number) => {
    const next = decideHold(bet, markets, at);
    offer.isMade = bet.status === 'pending' && next.status === 'oddsChanged';
    return next;
  };
  const decided = await changeBet(server, waiting.id, (bet, situation) => decide(bet, situation.now), {
    notes: (next) =>
      next.status === 'open' && next.acceptedAt !== null
        ? {lineMovedAt: next.legs.map(movedAt), auditAt: next.acceptedAt + AUDIT_AFTER}
        : undefined,
  });
  if (decided && offer.isMade) tellOddsChanged(server, decided, present);
}

/** `present`: the members with a live board on screen */
export async function endHolds(
  server: Server,
  waiting: readonly StoredBet[],
  nodes: ReadonlyMap<string, LiveNode>,
  present: ReadonlySet<string>,
) {
  await runAll(
    'Ending a hold',
    waiting.map((bet) => endHold(server, bet, nodes, present)),
  );
}
