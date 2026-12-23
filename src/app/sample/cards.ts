/* The sample's daily cards: yesterday's, which is over and waits to be read, today's, and a few older ones that only the
   week's table knows. Graded and counted by the same rules as the server's. */
import type {CardGame, CardRow, CardRun, CardSide, CardTable, DailyCard} from '../../model/dailyCard.ts';
import {cardAsGamesStand, chooseCardGames, playCards} from '../../model/dailyCardRules.ts';
import type {Game, Week} from '../../model/types.ts';
import {idOf, ME} from './people.ts';
import {seededRandom} from './random.ts';
import {onTheHalfHour, type SampleWorld} from './world.ts';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
type Sides = Record<string, CardSide>;

export interface SampleCards {
  /** the week's, the oldest first */
  cards: DailyCard[];
  /** by member */
  sides: Record<string, Sides>;
  carried: CardRun[];
  rows: CardRow[];
}
export type CardShape = 'underWay' | 'fresh' | 'clean' | 'none';

/** the games on today's card: one over, one live, three to come */
const TODAY = ['nfl-gb-det', 'nfl-buf-kc', 'nba-den-lal', 'ncaab-duke-unc', 'mlb-nyy-lad'];
const MY_SIDES: Sides = {'nfl-gb-det': 'home', 'nfl-buf-kc': 'away', 'nba-den-lal': 'home'};
/** yesterday's, with the home side's line and the scores, and my side of each */
const YESTERDAY: [gameId: string, homeLine: number | null, away: number, home: number, mine: CardSide][] = [
  ['nba-mia-mil', -6.5, 101, 118, 'home'],
  ['ncaab-ku-uk', 2.5, 71, 74, 'home'],
  ['nba-bos-ny', -1.5, 112, 104, 'home'],
  ['nfl-sf-sea', 1.5, 20, 23, 'home'],
  ['mlb-tor-sea', null, 6, 2, 'away'],
];
const CARRIED: [username: string, run: number, bestRun: number][] = [
  ['CouchCommish', 2, 8],
  ['moose', 4, 11],
  ['NanaTakesUnder', 1, 6],
  ['zed', 0, 5],
];

const dayId = (at: number) => new Date(at).toISOString().slice(0, 10);

export function buildCards(
  shape: CardShape,
  {world, members, week, now}: {world: SampleWorld; members: readonly {id: string}[]; week: Week; now: number},
): SampleCards {
  const random = seededRandom(11);
  const here = members.map(({id}) => id);
  const carried = CARRIED.map(([username, run, bestRun]) => ({memberId: idOf(username), run, bestRun})).filter(
    ({memberId}) => here.includes(memberId),
  );
  const made: SampleCards = {cards: [], sides: Object.fromEntries(here.map((id) => [id, {}])), carried, rows: []};
  if (shape === 'none') return made;

  const postedOn = (at: number, games: CardGame[]): DailyCard => ({
    ...{id: dayId(at), weekId: week.id, postedAt: at, endsAt: at + DAY, games, runsBefore: {}},
  });
  const cardGame = ({id: gameId, league, startsAt, away, home}: Game, homeLine: number | null): CardGame => ({
    ...{gameId, league, startsAt, away, home, homeLine, result: 'open', score: null, takers: null},
  });
  const others = here.filter((id) => id !== ME);
  const everyonePicks = (games: readonly CardGame[]) => {
    for (const id of others.filter(() => random.chance(0.75)))
      for (const {gameId} of games) if (random.chance(0.92)) made.sides[id][gameId] = random.pick(['home', 'away']);
  };

  if (shape !== 'fresh')
    for (const daysAgo of [3, 2, 1]) {
      const finals = YESTERDAY.map(([gameId, homeLine, awayScore, homeScore, mine], index): [Game, number | null] => {
        const id = `${gameId}-${daysAgo}`;
        const startsAt = onTheHalfHour(now - daysAgo * DAY + (index - 2) * HOUR);
        // the third is a miss, unless the card is clean
        if (daysAgo === 1 && here.includes(ME)) made.sides[ME][id] = shape === 'clean' && index === 2 ? 'away' : mine;
        return [{...world.games.get(gameId)!, id, startsAt, state: 'final', awayScore, homeScore}, homeLine];
      });
      const games = finals.map(([game, homeLine]) => cardGame(game, homeLine));
      everyonePicks(games);
      // somebody is on a long run
      if (here.includes(idOf('ParlayPenguin')))
        for (const {gameId, homeLine, score} of finals.map(([game, line]) => ({
          ...{gameId: game.id, homeLine: line ?? 0, score: game.homeScore! - game.awayScore!},
        })))
          made.sides[idOf('ParlayPenguin')][gameId] = score + homeLine > 0 ? 'home' : 'away';
      const posted = postedOn(now - daysAgo * DAY, games);
      const byId = new Map(finals.map(([game]) => [game.id, game]));
      made.cards.push(cardAsGamesStand(posted, byId, new Map(Object.entries(made.sides)), now));
    }

  const today =
    shape === 'fresh'
      ? chooseCardGames([...world.games.values()], [...world.markets.values()], {endsAt: now + 14 * HOUR}, now)
      : TODAY.map((id) => cardGame(world.games.get(id)!, homeLineOf(world, id)));
  everyonePicks(today);
  if (shape !== 'fresh' && here.includes(ME)) Object.assign(made.sides[ME], MY_SIDES);
  // it ends tomorrow morning, whatever the hour now
  made.cards.push({...postedOn(now - 6 * HOUR, today), id: dayId(now), endsAt: now + 16 * HOUR});
  return followSampleCards(made, world, now);
}

/** a half-point line is what a card would rather have */
function homeLineOf(world: SampleWorld, gameId: string): number | null {
  const line = world.markets.get(gameId + ':spread')?.selections.find(({side}) => side === 'home')?.line ?? null;
  if (line === null || gameId.startsWith('mlb')) return null;
  return Number.isInteger(line) ? line - 0.5 : line;
}

/** the cards with the sample's games as they stand now */
export function followSampleCards(before: SampleCards, world: SampleWorld, now: number): SampleCards {
  const sides = new Map(Object.entries(before.sides));
  const standing = before.cards.map((card) => cardAsGamesStand(card, world.games, sides, now));
  return {...before, ...playCards(standing, before.carried)};
}

export const sampleCardTable = ({carried, rows}: SampleCards, week: Week): CardTable => ({
  ...{weekId: week.id, opensAt: week.opensAt, isFinal: false, rows, carried},
});
