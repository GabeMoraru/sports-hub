/* live/{gameId}/players: how the players that members bet on are doing, from the box score. A game's prop bets are all
   placed before it starts, so who to follow is looked up once a game, not once a minute. */
import {isUnsettled} from '../../../src/model/limits.ts';
import type {Game, PlayerStats, PropStat} from '../../../src/model/types.ts';
import {MINUTE, readAll, SECOND, type Server, type StoredBet} from '../server.ts';

export interface PropSubjectKey {
  playerId: string;
  stat: PropStat;
}
export type PlayersNow = Record<string, PlayerStats>;

/** what a run remembers between its rounds */
export interface PropMemory {
  subjects: Map<string, PropSubjectKey[]>;
  readAt: Map<string, number>;
  written: Map<string, PlayersNow>;
}
export const createPropMemory = (): PropMemory => ({subjects: new Map(), readAt: new Map(), written: new Map()});

/** the box score moves slower than the price: every third round */
const BOX_SCORE_EVERY = 25 * SECOND;
/** what one round may spend on it: the next one starts on time, and the games left out come first in it */
const LONGEST = 4 * SECOND;
/** by now every bet placed before the start is stored */
const BETS_ARE_IN_AFTER = 2 * MINUTE;

interface StoredSubjects {
  isComplete: boolean;
  /** `<playerId>:<stat>`; the Realtime Database drops an empty list */
  subjects?: string[];
}

async function subjectsOf(server: Server, game: Game, memory: PropMemory): Promise<PropSubjectKey[]> {
  const known = memory.subjects.get(game.id);
  if (known) return known;
  const note = server.realtime.ref('server/propSubjects/' + game.id);
  const stored = (await note.get()).val() as StoredSubjects | null;
  let keys = Object.values(stored?.subjects ?? {});
  if (!stored?.isComplete) {
    const bets = await readAll<StoredBet>(
      server.firestore.collection('bets').where('gameIds', 'array-contains', game.id),
    );
    const props = bets.filter(isUnsettled).flatMap(({legs}) => legs.filter(({gameId}) => gameId === game.id));
    keys = [...new Set(props.flatMap(({prop}) => (prop ? [`${prop.playerId}:${prop.stat}`] : [])))];
    const fresh: StoredSubjects = {isComplete: server.now() - game.startsAt >= BETS_ARE_IN_AFTER, subjects: keys};
    await note.set(fresh);
  }
  const subjects = keys.map((key) => {
    const [playerId, stat] = key.split(':');
    return {playerId, stat: stat as PropStat};
  });
  memory.subjects.set(game.id, subjects);
  return subjects;
}

/** only the numbers somebody bet on; one that is not known is left out */
function followed(subjects: readonly PropSubjectKey[], players: PlayersNow): PlayersNow {
  const now: PlayersNow = {};
  for (const {playerId, stat} of subjects) {
    const value = players[playerId]?.[stat];
    if (value !== undefined) (now[playerId] ??= {})[stat] = value;
  }
  return now;
}

async function followGame(server: Server, game: Game, memory: PropMemory): Promise<void> {
  const subjects = await subjectsOf(server, game, memory);
  if (!subjects.length) return;
  const isEnding = game.state !== 'live';
  if (!isEnding && server.now() - (memory.readAt.get(game.id) ?? 0) < BOX_SCORE_EVERY) return;
  memory.readAt.set(game.id, server.now());
  const playerIds = [...new Set(subjects.map(({playerId}) => playerId))];
  const now = followed(subjects, await server.feeds.playerStats(game, playerIds));
  const before = memory.written.get(game.id) ?? {};
  const changes: Record<string, PlayerStats> = {};
  for (const [playerId, stats] of Object.entries(now))
    if (JSON.stringify(stats) !== JSON.stringify(before[playerId])) changes[playerId] = stats;
  if (Object.keys(changes).length) await server.realtime.ref(`live/${game.id}/players`).update(changes);
  memory.written.set(game.id, {...before, ...now});
  if (isEnding) await server.realtime.ref('server/propSubjects/' + game.id).remove();
}

/** After the prices and the holds, one game at a time: a slow box score never keeps a bet waiting. */
export async function followProps(server: Server, games: readonly Game[], memory: PropMemory): Promise<void> {
  const startedAt = server.now();
  const lastRead = ({id}: Game) => memory.readAt.get(id) ?? 0;
  for (const game of games.toSorted((a, b) => lastRead(a) - lastRead(b))) {
    if (server.now() - startedAt >= LONGEST) return;
    try {
      await followGame(server, game, memory);
    } catch (error) {
      console.error(`Following the props of game ${game.id} failed`, error);
    }
  }
}
