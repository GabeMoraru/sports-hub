/* The calls of the group parlay (src/model/groupParlay.ts has its rules). All of a week's are in one document, and every
   change to it is a transaction: two people who add the last pick, or a pick on the same game, come one after the other. */
import {
  addGroupPick,
  groupLegOf,
  lockGroupParlay as lock,
  startGroupParlay,
  takeBackGroupPick as takeBack,
  type GroupChange,
  type GroupMoment,
  type GroupParlay,
  type WeekOfGroupParlays,
} from '../../../src/model/groupParlay.ts';
import type {Game, Market} from '../../../src/model/types.ts';
import {badRequest, Refusal} from '../refusal.ts';
import {
  isDocumentId,
  isRecord,
  readGames,
  readNewestWeek,
  type Server,
  type StoredProps,
  type StoredWeek,
} from '../server.ts';
import {isPropLeg, readSelection} from './slipInput.ts';

const groupParlaysOf = (server: Server, weekId: string) => server.firestore.doc('groupParlays/' + weekId);

/** A locked one never changes, so a bet on it needs no place in the bet's transaction. */
export async function readGroupParlay(server: Server, weekId: string, id: string): Promise<GroupParlay | null> {
  const stored = (await groupParlaysOf(server, weekId).get()).data() as WeekOfGroupParlays | undefined;
  return stored?.parlays.find((parlay) => parlay.id === id) ?? null;
}

async function changeGroupParlays(
  server: Server,
  memberId: string,
  week: StoredWeek,
  change: (parlays: readonly GroupParlay[], moment: GroupMoment) => GroupChange,
): Promise<GroupParlay | null> {
  const {firestore} = server;
  return firestore.runTransaction(async (transaction) => {
    const reference = groupParlaysOf(server, week.id);
    const [member, found] = await transaction.getAll(firestore.doc('members/' + memberId), reference);
    if (!member.exists) throw new Refusal('notAMember');
    const parlays = (found.data() as WeekOfGroupParlays | undefined)?.parlays ?? [];
    // a locked one stays whatever its games do
    const open = parlays.filter(({lockedAt}) => lockedAt === null);
    const gameIds = [...new Set(open.flatMap(({legs}) => legs.map(({gameId}) => gameId)))];
    const games = gameIds.length ? await transaction.getAll(...gameIds.map((id) => firestore.doc('games/' + id))) : [];
    const outcome = change(parlays, {
      week,
      games: games.flatMap((game) => (game.exists ? [game.data() as Game] : [])),
      now: server.now(),
    });
    if (!outcome.ok) throw new Refusal(outcome.code);
    const next: WeekOfGroupParlays = {weekId: week.id, parlays: outcome.parlays};
    if (JSON.stringify(next.parlays) !== JSON.stringify(parlays)) transaction.set(reference, next);
    return outcome.parlay;
  });
}

async function openWeek(server: Server): Promise<StoredWeek> {
  const week = await readNewestWeek(server);
  if (!week || week.status !== 'open' || server.now() >= week.bettingClosesAt) throw new Refusal('bettingClosed');
  return week;
}
function readId(input: unknown): string {
  const id = isRecord(input) ? input.groupParlayId : null;
  if (!isDocumentId(id)) throw badRequest('groupParlayId is missing');
  return id;
}

/** The pick's market. A prop comes from the stored copy: no chips ride on it yet, and a counted read is for a bet. */
async function readMarket(server: Server, game: Game, marketId: string): Promise<Market | undefined> {
  try {
    const markets = isPropLeg({marketId})
      ? ((await server.firestore.doc('props/' + game.id).get()).data() as StoredProps | undefined)?.markets
      : await server.feeds.gameOdds(game.league, game.id);
    return markets?.find(({id}) => id === marketId);
  } catch (error) {
    console.error(`Reading prices of game ${game.id} failed`, error);
    throw new Refusal('marketSuspended', {marketId});
  }
}

/** Starts one with this pick (no `groupParlayId`), adds it to one, or puts it in the place of the pick I had there. */
export async function addToGroupParlay(server: Server, memberId: string, input: unknown): Promise<GroupParlay | null> {
  const pick = readSelection(input);
  const isNew = isRecord(input) && (input.groupParlayId ?? null) === null;
  const id = isNew ? server.firestore.collection('groupParlays').doc().id : readId(input);
  const member = await server.firestore.doc('members/' + memberId).get();
  if (!member.exists) throw new Refusal('notAMember');
  const week = await openWeek(server);
  const [game] = await readGames(server, [pick.marketId.split(':')[0]]);
  const market = game?.state === 'scheduled' ? await readMarket(server, game, pick.marketId) : undefined;
  const read = groupLegOf(pick, {memberId, market, game, week, now: server.now()});
  if (!read.ok) throw new Refusal(read.code, {marketId: pick.marketId});
  const {leg} = read;
  return changeGroupParlays(server, memberId, week, (parlays, moment) =>
    (isNew ? startGroupParlay : addGroupPick)(parlays, {id, leg}, moment),
  );
}

export async function takeBackGroupPick(server: Server, memberId: string, input: unknown): Promise<GroupParlay | null> {
  const id = readId(input);
  return changeGroupParlays(server, memberId, await openWeek(server), (parlays, moment) =>
    takeBack(parlays, {id, memberId}, moment),
  );
}

export async function lockGroupParlay(server: Server, memberId: string, input: unknown): Promise<GroupParlay | null> {
  const id = readId(input);
  return changeGroupParlays(server, memberId, await openWeek(server), (parlays, moment) =>
    lock(parlays, {id, memberId}, moment),
  );
}
