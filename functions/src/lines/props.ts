/* A game's player props, read when someone needs them: opening the game (a copy up to 10 minutes old will do) or
   betting on one (a newer copy). One reader at a time per game, counted against the SportsGameOdds budget. */
import type {Game, Market} from '../../../src/model/types.ts';
import {isPropsReadCounted, PropsReadError, type PropsAnswer} from '../feedSource.ts';
import {carryOver} from '../feeds/index.ts';
import {badRequest, Refusal} from '../refusal.ts';
import {
  HOUR,
  isGameId,
  MINUTE,
  SECOND,
  readGames,
  serverNote,
  type Server,
  type StoredBoard,
  type StoredProps,
} from '../server.ts';
import {returnSgoEvents, sgoUseNote, spendSgoEvents, type SgoReader} from './sgoBudget.ts';

const BROWSING_MAXIMUM_AGE = 10 * MINUTE;
/** a pregame prop moves slowly, and a counted read per bet would empty the month */
const BET_MAXIMUM_AGE = {counted: 3 * MINUTE, free: 30 * SECOND};
/** how long a reader may hold the claim: a crashed one must not block the next */
const CLAIM_MS = 20 * SECOND;
/** the first read of a game finds its SportsGameOdds id by reading the games around the same time */
const SEARCH_EVENTS = 20;
/** a game that search did not find is not searched for again this long */
const SEARCH_AGAIN_MS = 3 * HOUR;

interface PropsNote {
  checkedAt: number;
  claimedUntil: number;
  sgoEventId: string | null;
  searchedAt: number;
}
const NO_NOTE: PropsNote = {checkedAt: 0, claimedUntil: 0, sgoEventId: null, searchedAt: 0};
type Claim = {state: 'fresh' | 'busy' | 'spent'} | {state: 'claimed'; note: PropsNote; maximumEvents: number};

const noteOf = (server: Server, gameId: string) => serverNote(server, 'props-' + gameId);
const propsOf = (server: Server, gameId: string) => server.firestore.doc('props/' + gameId);

async function claimRead(server: Server, game: Game, reader: SgoReader): Promise<Claim> {
  const {purpose} = reader;
  const isCounted = isPropsReadCounted(game.league);
  const maximumAge = purpose === 'browsing' ? BROWSING_MAXIMUM_AGE : BET_MAXIMUM_AGE[isCounted ? 'counted' : 'free'];
  return server.firestore.runTransaction(async (transaction): Promise<Claim> => {
    const [stored, use] = await transaction.getAll(noteOf(server, game.id), sgoUseNote(server));
    const now = server.now();
    const note = {...NO_NOTE, ...(stored.data() as Partial<PropsNote> | undefined)};
    if (now - note.checkedAt <= maximumAge) return {state: 'fresh'};
    if (note.claimedUntil > now) return {state: 'busy'};
    let maximumEvents = 0;
    if (isCounted) {
      if (!note.sgoEventId && now - note.searchedAt < SEARCH_AGAIN_MS) return {state: 'spent'};
      const wanted = note.sgoEventId ? 1 : SEARCH_EVENTS;
      maximumEvents = spendSgoEvents(transaction, use, {...reader, wanted, now});
      if (!maximumEvents) return {state: 'spent'};
    }
    transaction.set(stored.ref, {...note, claimedUntil: now + CLAIM_MS});
    return {state: 'claimed', note, maximumEvents};
  });
}

/** the fresh markets, plus the ones missing since the last read: those are locked, not gone */
export function mergeProps(before: readonly Market[], fresh: readonly Market[]): Market[] {
  const previous = new Map(before.map((market) => [market.id, market]));
  const missing = before.filter((market) => !fresh.some(({id}) => id === market.id));
  return [
    ...fresh.map((market) => carryOver(previous.get(market.id), market)),
    ...missing.map((market): Market => ({...market, status: 'suspended'})),
  ];
}

async function readAndStore(
  server: Server,
  game: Game,
  reader: SgoReader,
  claim: Claim & {state: 'claimed'},
): Promise<void> {
  const {league} = game;
  const isSearch = isPropsReadCounted(league) && !claim.note.sgoEventId;
  const board = isSearch ? await server.firestore.doc('boards/' + league).get() : null;
  const nearby = ((board?.data() as StoredBoard | undefined)?.games ?? []).filter(
    (other) => other.id !== game.id && Math.abs(other.startsAt - game.startsAt) <= 20 * MINUTE,
  );
  const {sgoEventId} = claim.note;
  const answer: PropsAnswer = await server.feeds
    .props({game, sgoEventId, gamesAround: [game, ...nearby], maximumEvents: claim.maximumEvents})
    .catch(async (error: unknown) => {
      if (error instanceof PropsReadError)
        await returnSgoEvents(server, claim.maximumEvents - error.events, error.events ? null : reader);
      throw error;
    });
  await returnSgoEvents(server, claim.maximumEvents - answer.events);

  const checkedAt = server.now();
  // the game itself is always noted, found or not, so that it is not read again at once
  const answers = answer.games.some(({gameId}) => gameId === game.id)
    ? answer.games
    : [...answer.games, {gameId: game.id, sgoEventId, markets: []}];
  const before = await server.firestore.getAll(...answers.map(({gameId}) => propsOf(server, gameId)));
  const batch = server.firestore.batch();
  answers.forEach(({gameId, sgoEventId: foundId, markets}, index) => {
    const stored = before[index].data() as StoredProps | undefined;
    const props: StoredProps = {gameId, markets: mergeProps(stored?.markets ?? [], markets), checkedAt};
    const note: PropsNote = {checkedAt, claimedUntil: 0, sgoEventId: foundId, searchedAt: isSearch ? checkedAt : 0};
    batch.set(propsOf(server, gameId), props).set(noteOf(server, gameId), note);
  });
  await batch.commit();
}

/** `openGame`: refreshes the game's props if the copy is too old. Says nothing back: the phone listens to them. */
export async function openGame(server: Server, memberId: string, input: unknown): Promise<void> {
  const gameId = (input as {gameId?: unknown} | null)?.gameId;
  if (!isGameId(gameId)) throw badRequest('gameId is not a game');
  const [member, [game]] = await Promise.all([
    server.firestore.doc('members/' + memberId).get(),
    readGames(server, [gameId]),
  ]);
  if (!member.exists) throw new Refusal('notAMember');
  if (!game || game.state !== 'scheduled' || server.now() >= game.startsAt) return;
  const reader: SgoReader = {memberId, purpose: 'browsing'};
  const claim = await claimRead(server, game, reader);
  if (claim.state === 'claimed') await readAndStore(server, game, reader, claim);
}

/** the props to check a bet against; null when they cannot be read fresh enough, which refuses the bet */
export async function propsForBet(server: Server, game: Game, memberId: string): Promise<Market[] | null> {
  const reader: SgoReader = {memberId, purpose: 'bet'};
  const giveUpAt = server.now() + 8 * SECOND;
  for (;;) {
    const claim = await claimRead(server, game, reader);
    if (claim.state === 'spent') return null;
    if (claim.state === 'claimed') await readAndStore(server, game, reader, claim);
    if (claim.state !== 'busy') break;
    if (server.now() >= giveUpAt) return null;
    await server.sleep(500);
  }
  return (await readStored(server, game.id))?.markets ?? null;
}

const readStored = async (server: Server, gameId: string) =>
  (await propsOf(server, gameId).get()).data() as StoredProps | undefined;

/** The props at the end of a hold. When a newer copy cannot be had, a recent one will do: the bet was placed on it, and
    whether it stands must not depend on who used up the reads meanwhile. */
export async function propsForHold(server: Server, game: Game, memberId: string): Promise<Market[] | null> {
  const fresh = await propsForBet(server, game, memberId);
  if (fresh) return fresh;
  const stored = await readStored(server, game.id);
  return stored && server.now() - stored.checkedAt <= BROWSING_MAXIMUM_AGE ? stored.markets : null;
}
