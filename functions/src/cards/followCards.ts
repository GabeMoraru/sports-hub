/* Today's card (src/model/dailyCard.ts): posted once a day, then kept in step with its games by the run that grades bets.
   Everything a card shows comes from games/{gameId}, which the boards and the grading already keep: a start that moved,
   the picks as a game starts (one write for everyone), results, and corrected scores until the week is final. */
import {isDeepStrictEqual} from 'node:util';
import {isDecided, type CardPicks, type CardRow, type CardTable, type DailyCard} from '../../../src/model/dailyCard.ts';
import {
  bestEyes,
  cardAsGamesStand,
  chooseCardGames,
  cleanCardsOn,
  closedCard,
  playCards,
} from '../../../src/model/dailyCardRules.ts';
import {LEAGUES, type FeedItem, type Game, type Week} from '../../../src/model/types.ts';
import {sportsDayAt} from '../../../src/model/week.ts';
import {OVERDUE_AFTER} from '../bets/settle.ts';
import {isOver} from '../bets/settlementDue.ts';
import {readBoard, withoutSituation} from '../lines/boards.ts';
import {HOUR, MINUTE, readAll, readGames, readNewestWeek, runAll, type Server} from '../server.ts';

/** by then the evening's lines are up, and few are awake to miss it */
const POSTED_AFTER = 2 * HOUR;
/** how often a day without a card is looked at again, a game not started yet, and one that is decided */
const LOOK_AGAIN = 10 * MINUTE;
const CORRECTION_LOOK = HOUR;

/** what the one warm instance remembers between runs, so that most minutes read nothing */
export interface CardMemory {
  /** the week's cards as last read; null: not read yet */
  cards: DailyCard[] | null;
  lookedAt: Map<string, number>;
  /** the day whose card is up, and when one was last tried for */
  postedDayId: string;
  triedAt: number;
  overdueAt: number;
}
export const createCardMemory = (): CardMemory => ({
  cards: null,
  lookedAt: new Map(),
  postedDayId: '',
  triedAt: 0,
  overdueAt: 0,
});

const cardsOf = (server: Server, weekId: string) => server.firestore.collection('cards').where('weekId', '==', weekId);
const tableOf = (server: Server, weekId: string) => server.firestore.doc('cardTables/' + weekId);
const newestTable = (server: Server) => server.firestore.collection('cardTables').orderBy('opensAt', 'desc').limit(1);

const newsItem = (kind: 'cleanCard' | 'bestEye', of: string, memberId: string, text: string, at: number): FeedItem => ({
  id: `${of}:${kind}:${memberId}`,
  kind,
  memberId,
  betId: null,
  text,
  at,
  reactions: {},
});
function cleanCardItem(card: DailyCard, memberId: string, at: number): FeedItem {
  const games = card.games.filter(isDecided).length;
  return newsItem('cleanCard', card.id, memberId, `had a clean card, ${games} for ${games}`, at);
}

/** more of them than this, and nobody stood out: their histories still say so */
const MOST_BEST_EYES_TOLD = 3;
export function bestEyeNews(weekId: string, rows: readonly CardRow[], at: number): FeedItem[] {
  const best = bestEyes(rows);
  if (best.length > MOST_BEST_EYES_TOLD) return [];
  return best.map(({memberId, right, wrong}) => {
    const words = `${best.length > 1 ? 'shared' : 'had'} the week’s best eye, ${right} of ${right + wrong} on the card`;
    return newsItem('bestEye', weekId, memberId, words, at);
  });
}

/** Works the week's cards out again from `games` and writes what changed. `isClosing`: for good. Null: there were none. */
async function updateCards(
  server: Server,
  weekId: string,
  games: ReadonlyMap<string, Game>,
  {isClosing = false} = {},
): Promise<{cards: DailyCard[]; table: CardTable} | null> {
  const {firestore} = server;
  return firestore.runTransaction(async (transaction) => {
    const tableReference = tableOf(server, weekId);
    const [tableFound, cardsFound] = await Promise.all([
      transaction.get(tableReference),
      transaction.get(cardsOf(server, weekId)),
    ]);
    const table = tableFound.data() as CardTable | undefined;
    const before = cardsFound.docs.map((found) => found.data() as DailyCard);
    if (!table || table.isFinal) return table ? {cards: before, table} : null;

    const now = server.now();
    const stand = (picks: ReadonlyMap<string, CardPicks['sides']>) =>
      before.map((card) => cardAsGamesStand(card, games, picks, now));
    let after = stand(new Map());
    const isRevealing = after.some((card, index) =>
      card.games.some(
        ({gameId, takers}) => takers && !before[index].games.find((one) => one.gameId === gameId)?.takers,
      ),
    );
    if (isRevealing) {
      const {docs} = await transaction.get(firestore.collection(`weeks/${weekId}/cardPicks`));
      const picks = docs.map((found) => found.data() as CardPicks);
      after = stand(new Map(picks.map(({memberId, sides}) => [memberId, sides])));
    }
    const {cards, rows} = playCards(isClosing ? after.map(closedCard) : after, table.carried);
    const next: CardTable = {...table, rows, isFinal: isClosing};
    if (!isDeepStrictEqual(next, table)) transaction.set(tableReference, next);
    for (const card of cards) {
      const old = before.find(({id}) => id === card.id)!;
      if (isDeepStrictEqual(old, card)) continue;
      transaction.set(firestore.doc('cards/' + card.id), card);
      const [told, clean] = [cleanCardsOn(old), cleanCardsOn(card)];
      for (const memberId of clean.filter((id) => !told.includes(id))) {
        const item = cleanCardItem(card, memberId, now);
        transaction.set(firestore.doc('feed/' + item.id), item);
      }
      for (const memberId of told.filter((id) => !clean.includes(id)))
        transaction.delete(firestore.doc('feed/' + cleanCardItem(card, memberId, now).id));
    }
    return {cards, table: next};
  });
}

/** Tuesday 6:00: one last look, and the week's rows for the results. Safe to run again. */
export async function closeCards(server: Server, weekId: string): Promise<CardRow[]> {
  const cards = await readAll<DailyCard>(cardsOf(server, weekId));
  if (!cards.length) return [];
  const games = await readGames(server, [...new Set(cards.flatMap((card) => card.games.map(({gameId}) => gameId)))]);
  const closed = await updateCards(server, weekId, new Map(games.map((game) => [game.id, game])), {isClosing: true});
  return closed?.table.rows ?? [];
}

/** the first card of a week brings the runs over from the last week that had one */
async function postCard(server: Server, week: Week, dayId: string, endsAt: number): Promise<boolean> {
  const {firestore} = server;
  const boards = (await Promise.all(LEAGUES.map((league) => readBoard(server, league)))).flatMap((known) =>
    known ? [known.board] : [],
  );
  const now = server.now();
  const chosen = chooseCardGames(
    boards.flatMap(({games}) => games),
    boards.flatMap(({markets}) => markets),
    {endsAt},
    now,
  );
  if (!chosen.length) return false;
  await firestore.runTransaction(async (transaction) => {
    const reference = firestore.doc('cards/' + dayId);
    const [found, tables] = await Promise.all([transaction.get(reference), transaction.get(newestTable(server))]);
    // two runs at once: the first one's lines stand
    if (found.exists) return;
    const card: DailyCard = {id: dayId, weekId: week.id, postedAt: now, endsAt, games: chosen, runsBefore: {}};
    transaction.create(reference, card);
    const last = tables.docs[0]?.data() as CardTable | undefined;
    if (last?.weekId === week.id) return;
    const carried = (last?.rows ?? []).map(({memberId, run, bestRun}) => ({memberId, run, bestRun}));
    const {rows} = playCards([], carried);
    const table: CardTable = {weekId: week.id, opensAt: week.opensAt, isFinal: false, rows, carried};
    transaction.create(tableOf(server, week.id), table);
  });
  return true;
}

async function postTodaysCard(server: Server, memory: CardMemory): Promise<void> {
  const now = server.now();
  const day = sportsDayAt(now);
  if (memory.postedDayId === day.id || now < day.startsAt + POSTED_AFTER || now - memory.triedAt < LOOK_AGAIN) return;
  memory.triedAt = now;
  const isPosted = (await server.firestore.doc('cards/' + day.id).get()).exists;
  if (!isPosted) {
    const week = await readNewestWeek(server);
    // on Tuesday the week before may still wait for its last results
    if (!week || week.status === 'final' || week.isFinalizing || day.startsAt >= week.finalizesAt) return;
    if (!(await postCard(server, week, day.id, day.endsAt))) return;
  }
  memory.postedDayId = day.id;
  memory.cards = null;
}

/** what a cold start has forgotten */
async function readOpenCards(server: Server): Promise<DailyCard[]> {
  const [table] = await readAll<CardTable>(newestTable(server));
  return table && !table.isFinal ? readAll<DailyCard>(cardsOf(server, table.weekId)) : [];
}

/** a final nobody saw (an outage, the scoreboard turning to the next day): asked for by its own day */
async function findOverdueCardGames(server: Server, cards: readonly DailyCard[]): Promise<void> {
  const overdue = cards.flatMap((card) =>
    card.games.filter(({result, startsAt}) => result === 'open' && startsAt <= server.now() - OVERDUE_AFTER),
  );
  await runAll(
    "Reading a card's game",
    overdue.map(async ({gameId, league, startsAt}) => {
      const game = (await server.feeds.scoreboard(league, startsAt)).find(({id}) => id === gameId);
      if (game && isOver(game)) await server.firestore.doc('games/' + gameId).set(withoutSituation(game));
    }),
  );
}

async function followCards(server: Server, memory: CardMemory): Promise<void> {
  const now = server.now();
  memory.cards ??= await readOpenCards(server);
  if (!memory.cards.length) return;
  if (now - memory.overdueAt >= HOUR) {
    memory.overdueAt = now;
    await findOverdueCardGames(server, memory.cards);
  }
  const due = memory.cards
    .flatMap((card) => card.games)
    .filter(({gameId, result, startsAt}) => {
      const lookedAt = memory.lookedAt.get(gameId) ?? 0;
      if (result !== 'open') return now - lookedAt >= CORRECTION_LOOK;
      return startsAt <= now || now - lookedAt >= LOOK_AGAIN;
    })
    .map(({gameId}) => gameId);
  if (!due.length) return;
  const games = new Map((await readGames(server, due)).map((game) => [game.id, game]));
  const isChanged = memory.cards.some(
    (card) => !isDeepStrictEqual(cardAsGamesStand(card, games, new Map(), now).games, card.games),
  );
  if (isChanged) {
    const updated = await updateCards(server, memory.cards[0].weekId, games);
    memory.cards = updated && !updated.table.isFinal ? updated.cards : null;
  }
  // only once it is stored: a failed write is found again by the next run
  for (const gameId of due) memory.lookedAt.set(gameId, now);
}

export async function runCards(server: Server, memory: CardMemory): Promise<void> {
  await postTodaysCard(server, memory);
  await followCards(server, memory);
}
