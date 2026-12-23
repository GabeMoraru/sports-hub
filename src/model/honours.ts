/* A member's season: profit by week, and the trophies its weeks and bets have earned. The server keeps each final week as
   a `WeekRecord` (history/{memberId}); the phone works out the week being played from its own bets. Both go through the
   same functions, so a trophy never depends on which of the two it came from. */
import {isUnsettled} from './limits.ts';
import {priceOf} from './odds.ts';
import {plateWinnerOf, type PlateRow} from './plate.ts';
import {championOf, isCountedWeek, REGULAR_WEEKS} from './season.ts';
import {ledgerFor, summarizeWeek, type WeekSummary} from './settlement.ts';
import type {FollowRecord} from './follows.ts';
import type {WeekRecap} from './recap.ts';
import type {RivalRecord} from './rival.ts';
import type {AmericanPrice, Bet, PlayoffMatch, Week, WeekResult} from './types.ts';

/** a win at this price or longer is a longshot */
export const LONGSHOT_PRICE = 500;
/** a parlay of this many winning legs is one to keep */
export const PARLAY_TROPHY_LEGS = 3;

/** a week so far, chips on open bets left out: they are neither won nor lost yet */
export function settledWeek(
  memberId: string,
  weekId: string,
  bets: readonly Bet[],
  /** left out for a week whose closing the phone no longer knows: what counted there is in the server's record */
  bettingClosesAt = Infinity,
): WeekSummary {
  const settled = bets.filter((bet) => !isUnsettled(bet));
  return summarizeWeek(
    memberId,
    weekId,
    bettingClosesAt,
    settled,
    settled.flatMap((bet) => ledgerFor(bet, [], 0)),
  );
}

// ---- winners worth keeping

/** what is kept of a winning bet: enough for its trophy long after the bet itself has left the phone */
export interface KeptBet {
  id: string;
  /** "Chiefs -3.5", one for each leg that won */
  picks: string[];
  /** "NE @ KC", the first of them */
  gameLabel: string;
  stake: number;
  payout: number;
  /** what it was paid at: pushed and voided legs drop out */
  price: AmericanPrice;
  isAllIn: boolean;
  placedAt: number;
}
export const profitOfKept = ({payout, stake}: KeptBet) => payout - stake;

function keep(bet: Bet): KeptBet[] {
  const won = bet.legs.filter((leg) => leg.result === 'won');
  if (bet.status !== 'won' || bet.isPractice || !won.length) return [];
  const {id, stake, payout, isAllIn, placedAt} = bet;
  const price = priceOf(bet, won);
  return [
    {id, picks: won.map((leg) => leg.label), gameLabel: won[0].gameLabel, stake, payout, price, isAllIn, placedAt},
  ];
}

/** the winner each trophy goes to. The best of every week's best is the season's best, so weeks can be kept alone. */
function trophyBets(kept: readonly KeptBet[]) {
  const byProfit = [...kept].sort((a, b) => profitOfKept(b) - profitOfKept(a) || b.placedAt - a.placedAt);
  const top = (some: KeptBet[], measure: (one: KeptBet) => number): KeptBet | null =>
    some.sort((a, b) => measure(b) - measure(a))[0] ?? null;
  return {
    best: byProfit[0] ?? null,
    longshot: top(
      byProfit.filter(({price}) => price >= LONGSHOT_PRICE),
      ({price}) => price,
    ),
    parlay: top(
      byProfit.filter(({picks}) => picks.length >= PARLAY_TROPHY_LEGS),
      ({picks}) => picks.length,
    ),
    allIn: byProfit.find(({isAllIn}) => isAllIn) ?? null,
  };
}
const worthKeeping = (kept: readonly KeptBet[]) => [
  ...new Set(Object.values(trophyBets(kept)).filter((one) => one !== null)),
];

// ---- what is stored

/** one member's week, in final numbers */
export interface WeekRecord {
  number: number;
  profit: number;
  settledBets: number;
  isCounted: boolean;
  wins: number;
  losses: number;
  pushes: number;
  kept: KeptBet[];
  /** the week told to them (recap.ts); weeks from before recaps were kept have none */
  recap?: WeekRecap;
  /** whoever they were drawn against, and how that one's week went (rival.ts); missing without one */
  rivals?: RivalRecord[];
  /** their picks on the week's cards (dailyCard.ts); left out when none was decided */
  card?: {right: number; wrong: number; isBestEye: boolean};
  /** their settled bets on others' picks, and how often theirs were tailed (follows.ts); older weeks have neither */
  follows?: FollowRecord[];
  timesTailed?: number;
}
/** how a finished season went for one member */
export interface SeasonEnd {
  /** among those who played; null: sat it out */
  rank: number | null;
  members: number;
  isInPlayoffs: boolean;
  championId: string | null;
  /** who won the Plate (plate.ts); null: nobody. Seasons from before it have none */
  plateWinnerId?: string | null;
}
export interface SeasonRecord {
  /** by week number */
  weeks: Record<string, WeekRecord>;
  /** null while it is being played */
  end: SeasonEnd | null;
}
/** history/{memberId} */
export interface MemberHistory {
  memberId: string;
  seasons: Record<string, SeasonRecord>;
}

/** `bets`: the member's bets of that week, in any order */
export function weekRecord(
  number: number,
  {profit, settledBets, isCounted}: Pick<WeekResult, 'profit' | 'settledBets' | 'isCounted'>,
  bets: readonly Bet[],
): WeekRecord {
  const count = (status: Bet['status']) => bets.filter((bet) => bet.status === status && !bet.isPractice).length;
  return {
    number,
    profit,
    settledBets,
    isCounted,
    wins: count('won'),
    losses: count('lost'),
    pushes: count('push'),
    kept: worthKeeping(bets.flatMap(keep)),
  };
}

const isInBracket = (memberId: string, bracket: readonly PlayoffMatch[]) =>
  bracket.some((match) => match.higherSeedId === memberId || match.lowerSeedId === memberId);

/** `ranked`: the members who played, best first */
export function seasonEnd(
  memberId: string,
  ranked: readonly string[],
  bracket: readonly PlayoffMatch[],
  plate: readonly PlateRow[] = [],
): SeasonEnd {
  return {
    rank: ranked.indexOf(memberId) + 1 || null,
    members: ranked.length,
    isInPlayoffs: isInBracket(memberId, bracket),
    championId: championOf(bracket),
    plateWinnerId: plateWinnerOf(plate, bracket),
  };
}

// ---- a season, week by week

export interface SeasonWeek extends Omit<WeekRecord, 'profit'> {
  weekId: string;
  when: 'past' | 'now' | 'ahead';
  /** null: not played yet, not known, or held back (`isHeld`) */
  profit: number | null;
  /** it has results the member has not seen yet */
  isHeld: boolean;
}
export interface SeasonView {
  memberId: string;
  week: Pick<Week, 'id' | 'seasonId' | 'number' | 'bettingClosesAt'> & Partial<Pick<Week, 'status'>>;
  /** newest first */
  bets: readonly Bet[];
  /** false: older bets of the season may be missing, so the week of the oldest one is unknown rather than wrong */
  isWhole: boolean;
  /** the final weeks as the server keeps them; they win over what the bets say */
  stored?: SeasonRecord['weeks'];
  /** results not seen yet: nothing here may give them away */
  unseenIds?: readonly string[];
}

/** Every week of the season, played or not. */
export function seasonWeeks({memberId, week, bets, isWhole, stored = {}, unseenIds = []}: SeasonView): SeasonWeek[] {
  const numberOf = (weekId: string) => Number(weekId.slice(weekId.lastIndexOf('-w') + 2));
  const oldest = bets.at(-1);
  const firstWhole = isWhole ? 1 : oldest ? numberOf(oldest.weekId) + 1 : Infinity;
  return Array.from({length: Math.max(REGULAR_WEEKS, week.number)}, (_, index): SeasonWeek => {
    const number = index + 1;
    const isNow = number === week.number && week.status !== 'final';
    const when = isNow ? 'now' : number <= week.number ? 'past' : 'ahead';
    const weekId = number === week.number ? week.id : `${week.seasonId}-w${number}`;
    const own = bets.filter((bet) => bet.weekId === weekId);
    const seen = own.filter((bet) => !unseenIds.includes(bet.id));
    const record = (some: readonly Bet[]) => {
      const summary = settledWeek(memberId, weekId, some, weekId === week.id ? week.bettingClosesAt : undefined);
      return weekRecord(number, {...summary, isCounted: isCountedWeek(summary)}, some);
    };
    const known = stored[number] ?? (when !== 'ahead' && number >= firstWhole ? record(own) : null);
    if (!known) return {...record([]), weekId, when, isHeld: false, profit: null};
    if (seen.length === own.length) return {...known, weekId, when, isHeld: false};
    const kept = known.kept.filter((one) => !unseenIds.includes(one.id));
    return {...record(seen), kept, weekId, when, isHeld: true, profit: null};
  });
}

export function betRecord(weeks: readonly SeasonWeek[]): {wins: number; losses: number; pushes: number} {
  const total = (key: 'wins' | 'losses' | 'pushes') => weeks.reduce((sum, week) => sum + week[key], 0);
  return {wins: total('wins'), losses: total('losses'), pushes: total('pushes')};
}

export type HonourKind = 'champion' | 'plate' | 'playoffs' | 'bestWeek' | 'longshot' | 'parlay' | 'allIn';
export interface Honour {
  kind: HonourKind;
  isEarned: boolean;
  /** the bet that earned it, if a bet did */
  bet: KeptBet | null;
  /** the week that earned it, if a week did */
  week: Pick<WeekRecord, 'number' | 'profit' | 'settledBets'> | null;
}

export interface PlayoffHonours {
  isInPlayoffs: boolean;
  isChampion: boolean;
  /** 'won', or playing for it; null: the cup is still what there is to win */
  plate: 'won' | 'contends' | null;
}
/** what the playoffs came to for a member, from the live bracket */
export const playoffHonours = (
  memberId: string,
  bracket: readonly PlayoffMatch[],
  plate: readonly PlateRow[] = [],
): PlayoffHonours => ({
  isInPlayoffs: isInBracket(memberId, bracket),
  isChampion: championOf(bracket) === memberId,
  plate:
    plateWinnerOf(plate, bracket) === memberId
      ? 'won'
      : !championOf(bracket) && plate.some((row) => row.memberId === memberId)
        ? 'contends'
        : null,
});

/** A season's trophies, in the order they stand in the case, earned or not. The last place is the cup's or the Plate's:
    nobody can win both. */
export function seasonHonours(
  weeks: readonly (Omit<WeekRecord, 'profit'> & {profit: number | null; when?: SeasonWeek['when']})[],
  {isInPlayoffs, isChampion, plate}: PlayoffHonours,
): Honour[] {
  const {longshot, parlay, allIn} = trophyBets(weeks.flatMap(({kept}) => kept));
  const [best] = weeks
    .flatMap(({number, settledBets, profit, isCounted, when = 'past'}) =>
      when === 'past' && isCounted && profit !== null && profit > 0 ? [{number, settledBets, profit}] : [],
    )
    .sort((a, b) => b.profit - a.profit);
  const honour = (kind: HonourKind, isEarned: boolean, of: Partial<Honour> = {}): Honour => ({
    kind,
    isEarned,
    bet: null,
    week: null,
    ...of,
  });
  return [
    honour('bestWeek', !!best, {week: best ?? null}),
    honour('longshot', !!longshot, {bet: longshot}),
    honour('parlay', !!parlay, {bet: parlay}),
    honour('allIn', !!allIn, {bet: allIn}),
    honour('playoffs', isInPlayoffs),
    plate ? honour('plate', plate === 'won') : honour('champion', isChampion),
  ];
}

// ---- seasons gone by

/** the hardest to come by first: a past season stands in the case as the first of these it earned */
const RAREST_FIRST: readonly HonourKind[] = [
  'champion',
  'plate',
  'playoffs',
  'allIn',
  'longshot',
  'parlay',
  'bestWeek',
];

export interface PastSeason {
  seasonId: string;
  number: number;
  end: SeasonEnd;
  /** earned ones only, the rarest first */
  honours: Honour[];
}

/** the finished seasons a member played in, newest first */
export function pastSeasons(history: MemberHistory | null, currentSeasonId: string | null): PastSeason[] {
  return Object.entries(history?.seasons ?? {})
    .flatMap(([seasonId, {weeks, end}]): PastSeason[] => {
      if (!end || end.rank === null || seasonId === currentSeasonId) return [];
      const {isInPlayoffs, championId, plateWinnerId} = end;
      const isChampion = championId === history!.memberId;
      const plate = plateWinnerId === history!.memberId ? 'won' : null;
      const honours = seasonHonours(Object.values(weeks), {isInPlayoffs, isChampion, plate})
        .filter(({isEarned}) => isEarned)
        .sort((a, b) => RAREST_FIRST.indexOf(a.kind) - RAREST_FIRST.indexOf(b.kind));
      return [{seasonId, number: Number(seasonId.replace(/\D/g, '')), end, honours}];
    })
    .sort((a, b) => b.number - a.number);
}
