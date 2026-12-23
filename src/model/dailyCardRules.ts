/* The rules of today's card (dailyCard.ts), as the server and the sample run them: which games are on it, when picks lock,
   how it is graded, and what the week and the runs come to. Everything is worked out again from the cards themselves, so a
   corrected score needs no step of its own. */
import {isCleanCard, isDecided} from './dailyCard.ts';
import type {CardGame, CardResult, CardRow, CardRun, CardSide, DailyCard} from './dailyCard.ts';
import {fairChance} from './odds.ts';
import {gradeLeg} from './settlement.ts';
import type {Game, League, Market} from './types.ts';
import type {SportsDay} from './week.ts';

export const MOST_CARD_GAMES = 5;
export const FEWEST_CARD_GAMES = 3;
/** a game that starts sooner leaves nobody the time to pick it */
const TIME_TO_PICK_MS = 60 * 60 * 1000;
/** without a spread, a favorite with a better chance than this is no question */
const CLOSE_FAVORITE_CHANCE = 0.6;
/** How far results land from the spread, in points (one standard deviation): what makes 3 points in the NFL and 3 in the
    NBA comparable. Baseball's run line is 1.5 whoever plays, so there it is the moneyline or nothing. */
const SPREAD_DEVIATION: Partial<Record<League, number>> = {nfl: 13.5, ncaaf: 16, nba: 12, ncaab: 11};
/** the normal curve's height at its middle: turns deviations near zero into a chance */
const CHANCE_PER_DEVIATION = 0.4;

interface Candidate {
  game: Game;
  homeLine: number | null;
  canPush: boolean;
  /** how far the favorite's chance is from even */
  unevenness: number;
}

function candidateOf(game: Game, markets: readonly Market[]): Candidate[] {
  const posted = (kind: Market['kind']) => {
    const market = markets.find(
      (one) => one.gameId === game.id && one.kind === kind && one.phase === 'pregame' && one.status === 'open',
    );
    const home = market?.selections.find(({side}) => side === 'home');
    const away = market?.selections.find(({side}) => side === 'away');
    return home && away ? {home, away} : null;
  };
  const deviation = SPREAD_DEVIATION[game.league];
  const homeLine = deviation ? (posted('spread')?.home.line ?? null) : null;
  if (deviation && homeLine !== null)
    return [
      {
        game,
        homeLine,
        canPush: Number.isInteger(homeLine),
        unevenness: (Math.abs(homeLine) / deviation) * CHANCE_PER_DEVIATION,
      },
    ];
  const moneyline = posted('moneyline');
  if (!moneyline) return [];
  const unevenness = Math.abs(fairChance(moneyline.home.price, moneyline.away.price) - 0.5);
  return unevenness <= CLOSE_FAVORITE_CHANCE - 0.5 ? [{game, homeLine: null, canPush: false, unevenness}] : [];
}

const byStart = (a: Pick<CardGame, 'startsAt' | 'gameId'>, b: Pick<CardGame, 'startsAt' | 'gameId'>) =>
  a.startsAt - b.startsAt || Number(a.gameId > b.gameId) - Number(a.gameId < b.gameId);

/** The day's card: each league's closest game first, then the closest of the rest, half-point lines before whole ones.
    Empty when there are too few. */
export function chooseCardGames(
  games: readonly Game[],
  markets: readonly Market[],
  day: Pick<SportsDay, 'endsAt'>,
  now: number,
): CardGame[] {
  const candidates = games
    .filter(({state, startsAt}) => state === 'scheduled' && startsAt >= now + TIME_TO_PICK_MS && startsAt < day.endsAt)
    .flatMap((game) => candidateOf(game, markets))
    .sort(
      (a, b) =>
        Number(a.canPush) - Number(b.canPush) ||
        a.unevenness - b.unevenness ||
        a.game.startsAt - b.game.startsAt ||
        Number(a.game.id > b.game.id) - Number(a.game.id < b.game.id),
    );
  if (candidates.length < FEWEST_CARD_GAMES) return [];
  const closestOfLeague = candidates.filter(
    ({game}, index) => candidates.findIndex((one) => one.game.league === game.league) === index,
  );
  return [...new Set([...closestOfLeague, ...candidates])]
    .slice(0, MOST_CARD_GAMES)
    .map(({game, homeLine}): CardGame => ({
      gameId: game.id,
      league: game.league,
      startsAt: game.startsAt,
      away: game.away,
      home: game.home,
      homeLine,
      result: 'open',
      score: null,
      takers: null,
    }))
    .sort(byStart);
}

/** may a side still be picked? Once picks are public they are locked for good, whatever happens to the start */
export const isPickOpen = ({takers}: Pick<CardGame, 'takers'>, game: Pick<Game, 'state' | 'startsAt'>, now: number) =>
  !takers && game.state === 'scheduled' && game.startsAt > now;

const RESULTS = {won: 'home', lost: 'away', push: 'off', void: 'off', open: 'open'} as const;
function resultOf({homeLine}: CardGame, game: Game, endsAt: number): CardResult {
  // moved to another day: not today's question any more
  if (game.state === 'scheduled' && game.startsAt >= endsAt) return 'off';
  const pick = {
    marketKind: homeLine === null ? 'moneyline' : 'spread',
    side: 'home',
    line: homeLine,
    prop: null,
  } as const;
  return RESULTS[gradeLeg(pick, {...game, players: null})];
}

/** The card with its games as they stand: starts that moved, picks made public, results. `sidesByMember`: everyone's
    picks. A game nobody knows any more stays as it was. */
export function cardAsGamesStand(
  card: DailyCard,
  games: ReadonlyMap<string, Game>,
  sidesByMember: ReadonlyMap<string, Readonly<Record<string, CardSide>>>,
  now: number,
): DailyCard {
  const next = card.games.map((one): CardGame => {
    const game = games.get(one.gameId);
    if (!game) return one;
    const result = resultOf(one, game, card.endsAt);
    const {homeScore, awayScore} = game;
    const score =
      game.state === 'final' && homeScore !== null && awayScore !== null ? {away: awayScore, home: homeScore} : null;
    if (one.takers) return {...one, result, score};
    const isLocked = result !== 'off' && !isPickOpen(one, game, now);
    const takersOf = (side: CardSide) =>
      [...sidesByMember].flatMap(([memberId, sides]) => (sides[one.gameId] === side ? [memberId] : [])).sort();
    const takers = isLocked ? {home: takersOf('home'), away: takersOf('away')} : null;
    // one that is off keeps its place on the card
    const startsAt = result === 'off' ? one.startsAt : game.startsAt;
    return {...one, startsAt, result, score, takers};
  });
  return {...card, games: next.sort(byStart)};
}

/** the week is over: what never finished comes off its card */
export const closedCard = (card: DailyCard): DailyCard => ({
  ...card,
  games: card.games.map((game) => (game.result === 'open' ? {...game, result: 'off'} : game)),
});

/** A week of cards played through: everyone's row, and on each card the run they came in with. A day somebody did not
    play, or a pick not decided yet, leaves their run alone. */
export function playCards(
  cards: readonly DailyCard[],
  carried: readonly CardRun[],
): {cards: DailyCard[]; rows: CardRow[]} {
  const rows = new Map(
    carried.map(({memberId, run, bestRun}) => [memberId, {memberId, run, bestRun, right: 0, wrong: 0}]),
  );
  const inOrder = cards.toSorted((a, b) => Number(a.id > b.id) - Number(a.id < b.id));
  const played = inOrder.map((card): DailyCard => {
    const takers = card.games.flatMap((game) => (game.takers ? [...game.takers.home, ...game.takers.away] : []));
    const runsBefore = Object.fromEntries([...new Set(takers)].map((id) => [id, rows.get(id)?.run ?? 0]));
    for (const game of card.games.filter(isDecided))
      for (const side of ['home', 'away'] as const)
        for (const memberId of game.takers?.[side] ?? []) {
          const row = rows.get(memberId) ?? {memberId, run: 0, bestRun: 0, right: 0, wrong: 0};
          const isRight = side === game.result;
          const run = isRight ? row.run + 1 : 0;
          rows.set(memberId, {
            memberId,
            run,
            bestRun: Math.max(row.bestRun, run),
            right: row.right + Number(isRight),
            wrong: row.wrong + Number(!isRight),
          });
        }
    return {...card, runsBefore};
  });
  return {cards: played, rows: [...rows.values()]};
}

/** who had every game right, for the feed */
export const cleanCardsOn = (card: DailyCard): string[] =>
  Object.keys(card.runsBefore).filter((memberId) => isCleanCard(card, memberId));

export interface PlacedCardRow extends CardRow {
  place: number;
  isTied: boolean;
}
/** The week's table: most right, then the higher share right; the rest is a tie. Only who had a pick decided. */
export function cardStandings(rows: readonly CardRow[]): PlacedCardRow[] {
  const shareOf = ({right, wrong}: CardRow) => right / (right + wrong);
  const compare = (a: CardRow, b: CardRow) => b.right - a.right || shareOf(b) - shareOf(a);
  const played = rows
    .filter(({right, wrong}) => right + wrong > 0)
    .toSorted((a, b) => compare(a, b) || Number(a.memberId > b.memberId) - Number(a.memberId < b.memberId));
  return played.map((row) => ({
    ...row,
    place: played.findIndex((other) => compare(other, row) === 0) + 1,
    isTied: played.some((other) => other !== row && compare(other, row) === 0),
  }));
}

/** the week's best eye: more than one when they tie */
export const bestEyes = (rows: readonly CardRow[]): PlacedCardRow[] =>
  cardStandings(rows).filter(({place, right}) => place === 1 && right > 0);
