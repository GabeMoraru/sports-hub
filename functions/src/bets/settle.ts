/* Grading: a finished game's bets, from its final score and box score, again when a statistic is corrected, until the
   week is final. Also the past-posting audit and showing bets whose games have started. */
import {isPastPosted} from '../../../src/model/liveHold.ts';
import {settleBet, voidPastPostedLegs, type GameFacts} from '../../../src/model/settlement.ts';
import type {Bet, Game, League} from '../../../src/model/types.ts';
import {
  HOUR,
  forEachBet,
  MINUTE,
  readAll,
  readGames,
  runAll,
  type Server,
  type StoredBet,
  type StoredWeek,
} from '../server.ts';
import {changeBet} from './changeBet.ts';
import {isCalledOff, isOver, settlementDue, type Settlement} from './settlementDue.ts';

const GAMES_PER_RUN = 20;
/** how long after each grading to look again for corrected statistics */
const NEXT_LOOKS = [10 * MINUTE, HOUR, 6 * HOUR, 12 * HOUR];
/** the play-by-play has every play by then: the latest seen came a little over 4 minutes after it happened */
export const AUDIT_AFTER = 5 * MINUTE;
/** a game this long after its start should have been graded */
export const OVERDUE_AFTER = 5 * HOUR;
/** A void is final and feeds make mistakes: a game counts as called off, or as cut short, only after an hour of saying so
    without a break, looked at this often. After a longer gap between two looks the hour starts again. */
const CALLED_OFF_FOR = HOUR;
const CALLED_OFF_LOOK = 10 * MINUTE;
const CALLED_OFF_GAP = 20 * MINUTE;

const bets = (server: Server) => server.firestore.collection('bets');
const settlements = (server: Server) => server.firestore.collection('settlements');

/** when each scoring play of these games really happened; a game whose plays cannot be read is missing */
async function readScoredAt(server: Server, games: readonly {id: string; league: League}[]) {
  const scoredAt = new Map<string, number[]>();
  await runAll(
    'Reading the plays',
    games.map(async ({id, league}) => {
      const plays = await server.feeds.plays(league, id);
      scoredAt.set(
        id,
        plays.flatMap(({isScoring, at}) => (isScoring && at !== null ? [at] : [])),
      );
    }),
  );
  return scoredAt;
}

/** takes out the live legs bet after a score their price had not caught up with */
function voidPastPosted(bet: StoredBet, scoredAt: ReadonlyMap<string, readonly number[]>, now: number): Bet {
  const late = bet.legs.filter((leg, index) =>
    isPastPosted(bet, leg, scoredAt.get(leg.gameId) ?? [], [bet.lineMovedAt[index] ?? 0]),
  );
  return late.length
    ? voidPastPostedLegs(
        bet,
        late.map((leg) => leg.gameId),
        now,
      )
    : bet;
}

/** the game as it stands now, and the statistics its props need */
export async function readFacts(
  server: Server,
  {gameId, league, startsAt}: Pick<Settlement, 'gameId' | 'league' | 'startsAt'>,
  gameBets: readonly StoredBet[],
) {
  const game = (await server.feeds.scoreboard(league, startsAt)).find(({id}) => id === gameId);
  if (!game || !isOver(game)) return null;
  const legs = gameBets.flatMap((bet) => bet.legs.filter((leg) => leg.gameId === gameId));
  const playerIds = [...new Set(legs.flatMap((leg) => (leg.prop ? [leg.prop.playerId] : [])))];
  const boxScore = game.state === 'final' && playerIds.length ? await server.feeds.boxScore(game, playerIds) : null;
  const facts: GameFacts = {id: gameId, ...pickScore(game), players: null, ...boxScore};
  // a prop waits for the final box score, which can come minutes after the final score
  return {game, facts, isWaitingForBoxScore: game.state === 'final' && playerIds.length > 0 && !boxScore};
}
const pickScore = ({league, state, homeScore, awayScore, isShortened}: Game) => ({
  league,
  state,
  homeScore,
  awayScore,
  ...(isShortened ? {isShortened} : {}),
});

/** the bets' weeks whose results can still change */
async function readOpenWeeks(server: Server, gameBets: readonly StoredBet[]): Promise<StoredWeek[]> {
  const weekIds = [...new Set(gameBets.map(({weekId}) => weekId))];
  const weeks = await server.firestore.getAll(...weekIds.map((id) => server.firestore.doc('weeks/' + id)));
  return weeks.map((week) => week.data() as StoredWeek).filter(({status}) => status !== 'final');
}

/** when to look again: later and later, a last time just before the week is final, then never */
async function nextLook(server: Server, checks: number, gameBets: readonly StoredBet[]): Promise<number | null> {
  const open = await readOpenWeeks(server, gameBets);
  if (!open.length) return null;
  const now = server.now();
  const next = now + NEXT_LOOKS[Math.min(checks, NEXT_LOOKS.length - 1)];
  const lastLook = Math.max(...open.map(({finalizesAt}) => finalizesAt)) - 20 * MINUTE;
  if (next < lastLook) return next;
  return now < lastLook ? lastLook : null;
}

function calledOffNow({calledOff}: Settlement, game: Game, now: number): Settlement['calledOff'] {
  if (!isCalledOff(game) && !game.isShortened) return null;
  const isUnbroken = calledOff?.state === game.state && now - calledOff.seenAt <= CALLED_OFF_GAP;
  return {state: game.state, since: isUnbroken ? calledOff.since : now, seenAt: now};
}

export async function settleGame(server: Server, settlement: Settlement): Promise<void> {
  const {gameId, checks} = settlement;
  const reference = settlements(server).doc(gameId);
  const gameBets = await readAll<StoredBet>(bets(server).where('gameIds', 'array-contains', gameId));
  if (!gameBets.length) {
    await reference.delete();
    return;
  }
  if (!(await readOpenWeeks(server, gameBets)).length) {
    await reference.delete();
    return;
  }
  const read = await readFacts(server, settlement, gameBets);
  if (!read) {
    await reference.update({dueAt: server.now() + 15 * MINUTE, unfinishedAt: server.now(), calledOff: null});
    return;
  }
  const {game, facts, isWaitingForBoxScore} = read;
  await server.firestore.doc('games/' + gameId).set(game);
  const calledOff = calledOffNow(settlement, game, server.now());
  if (calledOff) {
    const left = calledOff.since + CALLED_OFF_FOR - server.now();
    if (left > 0) {
      await reference.update({dueAt: server.now() + Math.min(left, CALLED_OFF_LOOK), calledOff});
      return;
    }
  }
  const isLiveOnGame = (bet: StoredBet) => bet.legs.some((leg) => leg.phase === 'live' && leg.gameId === gameId);
  const hasLiveBets = gameBets.some(isLiveOnGame);
  const scoredAt = hasLiveBets ? await readScoredAt(server, [game]) : new Map<string, number[]>();
  const areLiveBetsWaiting = hasLiveBets && !scoredAt.has(gameId);
  const grade = (bet: StoredBet, now: number) => settleBet(voidPastPosted(bet, scoredAt, now), [facts], now);
  // most looks find nothing new, and each bet opened costs several reads. A hidden one is opened to be shown.
  const changed = gameBets
    .filter((bet) => !areLiveBetsWaiting || !isLiveOnGame(bet))
    .filter((bet) => !bet.isPublic || grade(bet, server.now()) !== bet);
  await forEachBet(changed, ({id}) => changeBet(server, id, (bet, {now}) => grade(bet, now), {facts: [facts]}));
  // asked for again in five minutes (settleDueGames); the bets that need no play-by-play are graded already
  if (areLiveBetsWaiting) throw new Error('its plays cannot be read');
  // some games never get a box score: 2, 4, 8 … 64 minutes
  const boxScoreAt = server.now() + 2 ** Math.min(checks + 1, 6) * MINUTE;
  const dueAt = isWaitingForBoxScore ? boxScoreAt : await nextLook(server, checks, gameBets);
  if (dueAt === null) await reference.delete();
  else await reference.update({dueAt, checks: checks + 1, calledOff});
}

export async function settleDueGames(server: Server): Promise<void> {
  const now = server.now();
  const due = await readAll<Settlement>(
    settlements(server).where('dueAt', '<=', now).orderBy('dueAt').limit(GAMES_PER_RUN),
  );
  // one game after another: the same members have bets on many of them
  for (const settlement of due) {
    try {
      await settleGame(server, settlement);
    } catch (error) {
      console.error(`Settling game ${settlement.gameId} failed`, error);
      // one game that cannot be read must not hold the front of the queue
      await settlements(server)
        .doc(settlement.gameId)
        .update({dueAt: now + 5 * MINUTE});
    }
  }
}

/** bets whose games may have started since: others may see them now */
export async function revealBets(server: Server): Promise<void> {
  const hidden = bets(server).where('isPublic', '==', false).where('revealAt', '<=', server.now()).limit(200);
  await forEachBet(await readAll<StoredBet>(hidden), ({id}) => changeBet(server, id, (bet) => bet));
}

/** live bets accepted a few minutes ago: did the play-by-play show a score the price had missed? */
export async function auditLiveBets(server: Server): Promise<void> {
  const due = await readAll<StoredBet>(bets(server).where('auditAt', '<=', server.now()).limit(100));
  if (!due.length) return;
  const liveGames = new Map<string, {id: string; league: League}>();
  for (const {legs} of due)
    for (const {gameId, league, phase} of legs) if (phase === 'live') liveGames.set(gameId, {id: gameId, league});
  const scoredAt = await readScoredAt(server, [...liveGames.values()]);
  await forEachBet(due, ({id, legs}) => {
    // one game that cannot be read must not hold up the others
    const isReadable = legs.every(({gameId, phase}) => phase !== 'live' || scoredAt.has(gameId));
    const auditAt = isReadable ? null : server.now() + AUDIT_AFTER;
    return changeBet(server, id, (bet, {now}) => (isReadable ? voidPastPosted(bet, scoredAt, now) : bet), {
      notes: () => ({auditAt}),
    });
  });
}

/** Once an hour: bets left ungraded long after their games started, whose end nobody saw (an outage, a day change). */
export async function findOverdueGames(server: Server): Promise<void> {
  const overdue = bets(server)
    .where('isUnsettled', '==', true)
    .where('lastGameStartsAt', '<=', server.now() - OVERDUE_AFTER);
  const gameIds = new Set<string>();
  for (const {legs} of await readAll<StoredBet>(overdue))
    for (const leg of legs) if (leg.result === 'open') gameIds.add(leg.gameId);
  const games: Game[] = await readGames(server, [...gameIds]);
  if (!games.length) return;
  const batch = server.firestore.batch();
  for (const game of games) settlementDue(server, batch, game, {isReminder: true});
  await batch.commit();
}
