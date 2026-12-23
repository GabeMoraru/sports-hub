/* placeBet and answerOddsChange. The price is read by the server just before the bet is stored; the phone's own numbers
   only say what the bettor was looking at. */
import type {Transaction} from 'firebase-admin/firestore';
import {betIdOf, decideBet, type BetSlip, type SlipLeg} from '../../../src/model/betting.ts';
import {MAX_LEGS, WEEKLY_BANKROLL} from '../../../src/model/limits.ts';
import {isPickReason} from '../../../src/model/pickReasons.ts';
import {answerOffer} from '../../../src/model/liveHold.ts';
import type {Bet, Game, Market, SelectionSide} from '../../../src/model/types.ts';
import {propsForBet} from '../lines/props.ts';
import {badRequest, Refusal} from '../refusal.ts';
import {
  isDocumentId,
  isGameId,
  isRecord,
  readGames,
  readNewestWeek,
  SECOND,
  type Server,
  type StoredBet,
  type StoredWeek,
} from '../server.ts';
import {changeBet} from './changeBet.ts';
import {isCalledOff, isOver} from './settlementDue.ts';
import {bankrollOf, plainBet, writeBet, type Bankroll} from './writeBet.ts';

/** a price older than this when the bet is stored is read again */
const QUOTE_MAXIMUM_AGE = 12 * SECOND;
/** nobody bets this often by hand; it bounds what one member can make the server read */
const BETS_PER_WEEK = 200;
const SIDES: readonly SelectionSide[] = ['home', 'away', 'over', 'under', 'yes'];

function readLeg(value: unknown): SlipLeg {
  if (!isRecord(value)) throw badRequest('A leg is an object');
  // the Realtime Database drops nulls, so a moneyline's line may arrive missing
  const {marketId, side, seenLine = null, seenPrice} = value;
  if (typeof marketId !== 'string' || marketId.length > 120 || !isGameId(marketId.split(':')[0]))
    throw badRequest('marketId is not a market');
  if (!SIDES.includes(side as SelectionSide)) throw badRequest('side is not a side');
  if (seenLine !== null && typeof seenLine !== 'number') throw badRequest('seenLine is a number or null');
  if (typeof seenPrice !== 'number') throw badRequest('seenPrice is a number');
  return {marketId, side: side as SelectionSide, seenLine, seenPrice};
}

export function readSlip(input: unknown): BetSlip {
  if (!isRecord(input)) throw badRequest('A bet is an object');
  const {
    requestId,
    legs,
    stake,
    useBoost,
    isAllIn,
    isShared,
    pickReason = null,
    tailedBetId = null,
    fadedBetId = null,
  } = input;
  if (typeof requestId !== 'string') throw badRequest('requestId is missing');
  if (!Array.isArray(legs)) throw badRequest('legs is a list');
  if (legs.length < 1 || legs.length > MAX_LEGS) throw new Refusal('tooManyLegs');
  if (typeof stake !== 'number') throw badRequest('stake is a number');
  if (pickReason !== null && !isPickReason(pickReason)) throw badRequest('No such reason');
  for (const id of [tailedBetId, fadedBetId])
    if (id !== null && !isDocumentId(id)) throw badRequest('A followed bet is given by its id');
  return {
    requestId,
    legs: legs.map(readLeg),
    stake,
    useBoost: useBoost === true,
    isAllIn: isAllIn === true,
    isShared: isShared === true,
    pickReason,
    tailedBetId: tailedBetId as string | null,
    fadedBetId: fadedBetId as string | null,
  };
}

const gameIdOf = (leg: SlipLeg) => leg.marketId.split(':')[0];
const isPropLeg = (leg: SlipLeg) => leg.marketId.split(':')[1] === 'playerProp';

/** the slip's markets, read from their sources now. A source that does not answer refuses the bet. */
async function readQuote(server: Server, memberId: string, slip: BetSlip, games: readonly Game[]): Promise<Market[]> {
  const readGame = async (game: Game): Promise<Market[]> => {
    const legs = slip.legs.filter((leg) => gameIdOf(leg) === game.id);
    const unread = (error?: unknown) => {
      if (error) console.error(`Reading prices of game ${game.id} failed`, error);
      return new Refusal('marketSuspended', {marketId: legs[0].marketId});
    };
    if (isCalledOff(game)) throw unread();
    if (isOver(game)) return [];
    const reads: Promise<Market[]>[] = [];
    if (legs.some((leg) => !isPropLeg(leg))) reads.push(server.feeds.gameOdds(game.league, game.id));
    if (legs.some(isPropLeg) && game.state === 'scheduled')
      reads.push(
        propsForBet(server, game, memberId).then((props) => {
          if (!props) throw unread();
          return props;
        }),
      );
    try {
      return (await Promise.all(reads)).flat();
    } catch (error) {
      throw error instanceof Refusal ? error : unread(error);
    }
  };
  return (await Promise.all(games.map(readGame))).flat();
}

async function readFollowed(server: Server, transaction: Transaction, slip: BetSlip) {
  const followedId = slip.tailedBetId ?? slip.fadedBetId;
  if (!followedId) return null;
  const found = (await transaction.get(server.firestore.doc('bets/' + followedId))).data() as StoredBet | undefined;
  if (!found) return null;
  const games = await transaction.getAll(...found.gameIds.map((id) => server.firestore.doc('games/' + id)));
  return {bet: plainBet(found), games: games.flatMap((game) => (game.exists ? [game.data() as Game] : []))};
}

export async function placeBet(server: Server, memberId: string, input: unknown): Promise<Bet> {
  const {firestore} = server;
  const slip = readSlip(input);
  let betId: string;
  try {
    betId = betIdOf(memberId, slip.requestId);
  } catch (error) {
    throw badRequest((error as Error).message);
  }
  const reference = firestore.doc('bets/' + betId);
  const memberReference = firestore.doc('members/' + memberId);
  const [placed, member] = await firestore.getAll(reference, memberReference);
  if (!member.exists) throw new Refusal('notAMember');
  if (placed.exists) return plainBet(placed.data() as StoredBet);
  const newest = await readNewestWeek(server);
  if (!newest || server.now() >= newest.bettingClosesAt) throw new Refusal('bettingClosed');
  const gameIds = [...new Set(slip.legs.map(gameIdOf))];
  const quotedGames = await readGames(server, gameIds);

  for (let attempt = 0; attempt < 3; attempt++) {
    const quotedAt = server.now();
    const markets = await readQuote(server, memberId, slip, quotedGames);
    const bet = await firestore.runTransaction(async (transaction): Promise<Bet | null> => {
      const bankrollReference = bankrollOf(server, newest.id, memberId);
      const [already, weekFound, bankrollFound, memberFound, ...gamesFound] = await transaction.getAll(
        reference,
        firestore.doc('weeks/' + newest.id),
        bankrollReference,
        memberReference,
        ...gameIds.map((id) => firestore.doc('games/' + id)),
      );
      if (already.exists) return plainBet(already.data() as StoredBet);
      if (!memberFound.exists) throw new Refusal('notAMember');
      const ownBets = firestore.collection('bets').where('memberId', '==', memberId);
      const weekBets = (await transaction.get(ownBets.where('weekId', '==', newest.id))).docs.map(
        (found) => found.data() as StoredBet,
      );
      if (weekBets.length >= BETS_PER_WEEK) throw new Refusal('tooManyRequests');
      const followed = await readFollowed(server, transaction, slip);

      const now = server.now();
      if (now - quotedAt > QUOTE_MAXIMUM_AGE) return null;
      const week = weekFound.data() as StoredWeek;
      const games = gamesFound.flatMap((game) => (game.exists ? [game.data() as Game] : []));
      const chips = (bankrollFound.data() as Bankroll | undefined)?.chips ?? null;
      const bankroll = chips ?? WEEKLY_BANKROLL;
      const decision = decideBet(slip, {memberId, week, now, markets, games, weekBets, bankroll, followed});
      if (!decision.ok) {
        const {code, marketId} = decision;
        throw new Refusal(code, {marketId, ...(code === 'oddsChanged' && {legs: freshNumbers(slip, markets)})});
      }
      const {bet} = decision;
      const legs = freshNumbers(slip, markets).map(({line, price}) => ({line, price}));
      await writeBet(server, transaction, {
        before: null,
        next: bet,
        week,
        games,
        chips,
        ledger: [],
        notes: {quote: bet.status === 'pending' ? {at: quotedAt, legs} : null},
      });
      return decision.bet;
    });
    if (bet) return bet;
  }
  throw new Refusal('marketSuspended');
}

/** what the slip's legs stand at now, for the phone to show and offer again */
const freshNumbers = (slip: BetSlip, markets: readonly Market[]) =>
  slip.legs.flatMap(({marketId, side}) => {
    const selection = markets.find(({id}) => id === marketId)?.selections.find((one) => one.side === side);
    return selection ? [{marketId, side, line: selection.line, price: selection.price}] : [];
  });

async function changeOwnBet(server: Server, memberId: string, betId: unknown, change: Parameters<typeof changeBet>[2]) {
  if (!isDocumentId(betId)) throw badRequest('betId is missing');
  const bet = await changeBet(server, betId, (stored, situation) => {
    // the same answer as for a bet that does not exist: ids of others' bets say nothing
    if (stored.memberId !== memberId) throw badRequest('No such bet');
    return change(stored, situation);
  });
  if (!bet) throw badRequest('No such bet');
  return plainBet(bet);
}

export async function answerOddsChange(server: Server, memberId: string, input: unknown): Promise<Bet> {
  const {betId, accept} = isRecord(input) ? input : {};
  if (typeof accept !== 'boolean') throw badRequest('accept is true or false');
  return changeOwnBet(server, memberId, betId, (bet, {week, now}) => answerOffer(bet, accept, week, now));
}

export async function shareBet(server: Server, memberId: string, input: unknown): Promise<void> {
  const {betId} = isRecord(input) ? input : {};
  await changeOwnBet(server, memberId, betId, (bet) =>
    bet.isShared || !bet.isUnsettled ? bet : {...bet, isShared: true},
  );
}
