/* The season: seven all-play weeks, standings, playoffs, tiers and rivals. */
import {BETS_FOR_A_COUNTED_WEEK} from './limits.ts';
import type {WeekSummary} from './settlement.ts';
import type {PlayoffMatch, Standing, Tier, WeekResult} from './types.ts';

export const REGULAR_WEEKS = 7;
const FORFEIT_SHARE = 0.4;

type Record3 = Pick<WeekResult, 'wins' | 'losses' | 'ties'>;

/** 40% of the week's games, ties as halves, rounded down so that sitting out never pays more than 40% */
function forfeitRecord(games: number): Record3 {
  const halfWins = Math.floor(games * FORFEIT_SHARE * 2 + 1e-9);
  const wins = Math.floor(halfWins / 2);
  const ties = halfWins % 2;
  return {wins, losses: games - wins - ties, ties};
}

const points = ({wins, ties}: Record3) => wins + ties / 2;

/**
 * Everyone against everyone, by the week's profit. One summary per member who could play, zeros for one who did not.
 * A week that counts beats every week that does not. A short week (some bets, under five) gets the 40% record or what
 * its profit really earned, whichever is worse: otherwise losing everything on one bet, or stopping at four when behind,
 * would be a free 40%.
 */
export function playWeek(weekId: string, summaries: readonly WeekSummary[]): WeekResult[] {
  const isCounted = (summary: WeekSummary) => summary.settledBets >= BETS_FOR_A_COUNTED_WEEK;
  return summaries.map((mine) => {
    const others = summaries.filter((other) => other.memberId !== mine.memberId);
    const against = (beats: (other: WeekSummary) => number): Record3 => {
      const outcomes = others.map(beats);
      return {
        wins: outcomes.filter((outcome) => outcome > 0).length,
        losses: outcomes.filter((outcome) => outcome < 0).length,
        ties: outcomes.filter((outcome) => outcome === 0).length,
      };
    };
    let record = against((other) => (isCounted(other) ? mine.profit - other.profit : 1));
    if (!isCounted(mine)) {
      const forfeit = forfeitRecord(others.length);
      const earned = against((other) => mine.profit - other.profit);
      record = mine.settledBets > 0 && points(earned) < points(forfeit) ? earned : forfeit;
    }
    const {memberId, profit, settledBets} = mine;
    return {memberId, weekId, profit, settledBets, isCounted: isCounted(mine), ...record};
  });
}

export function playoffSize(members: number): number {
  if (members < 4) return members < 2 ? 0 : 2;
  return members < 16 ? 4 : 8;
}

/** share of games won, a tie as half */
export function winShare(record: Record3): number {
  const games = record.wins + record.losses + record.ties;
  return games === 0 ? 0 : points(record) / games;
}

/**
 * Ranks members on the finished regular weeks: win share, then total profit, then best single week, then the better rank
 * last week, then id (so the order never flickers). A week from before a member joined counts as a missed one.
 */
export function rankStandings(
  memberIds: readonly string[],
  results: readonly WeekResult[],
  previous: readonly Standing[] = [],
): Standing[] {
  const gamesByWeek = new Map<string, number>();
  for (const {weekId, wins, losses, ties} of results) gamesByWeek.set(weekId, wins + losses + ties);
  const previousRanks = new Map(previous.map(({memberId, rank}) => [memberId, rank]));
  const rows = memberIds.map((memberId) => {
    const own = results.filter((result) => result.memberId === memberId);
    const played = new Set(own.map(({weekId}) => weekId));
    const missed = [...gamesByWeek].filter(([weekId]) => !played.has(weekId)).map(([, games]) => forfeitRecord(games));
    const weeks: Record3[] = [...own, ...missed];
    const total = (key: keyof Record3) => weeks.reduce((sum, week) => sum + week[key], 0);
    const record = {wins: total('wins'), losses: total('losses'), ties: total('ties')};
    return {
      memberId,
      ...record,
      share: winShare(record),
      totalProfit: own.reduce((sum, {profit}) => sum + profit, 0),
      bestWeek: Math.max(...own.map(({profit}) => profit), missed.length || !own.length ? 0 : -Infinity),
      previousRank: previousRanks.get(memberId) ?? null,
    };
  });
  rows.sort(
    (a, b) =>
      b.share - a.share ||
      b.totalProfit - a.totalProfit ||
      b.bestWeek - a.bestWeek ||
      (a.previousRank ?? Infinity) - (b.previousRank ?? Infinity) ||
      (a.memberId < b.memberId ? -1 : 1),
  );
  const cut = playoffSize(memberIds.length);
  return rows.map(({memberId, wins, losses, ties, totalProfit, previousRank}, index) => ({
    memberId,
    rank: index + 1,
    previousRank,
    wins,
    losses,
    ties,
    totalProfit,
    isInPlayoffPosition: index < cut,
  }));
}

// ---- playoffs

/** seeds by bracket position, so that 1 and 2 can only meet in the final: 1-8, 4-5, 2-7, 3-6 */
const SEED_ORDER: Record<number, number[]> = {0: [], 2: [1, 2], 4: [1, 4, 2, 3], 8: [1, 8, 4, 5, 2, 7, 3, 6]};

/** `seeds`: the qualified members, best first. Later rounds start empty. */
export function createBracket(seasonId: string, seeds: readonly string[]): PlayoffMatch[] {
  const order = SEED_ORDER[seeds.length];
  if (!order) throw new Error(`No bracket for ${seeds.length} members`);
  const matches: PlayoffMatch[] = [];
  for (let round = 1, size = seeds.length / 2; size >= 1; round++, size /= 2)
    for (let index = 0; index < size; index++)
      matches.push({
        id: `${seasonId}-r${round}-m${index + 1}`,
        round,
        higherSeedId: round === 1 ? seeds[order[index * 2] - 1] : null,
        lowerSeedId: round === 1 ? seeds[order[index * 2 + 1] - 1] : null,
        higherSeedProfit: null,
        lowerSeedProfit: null,
        winnerId: null,
      });
  return matches;
}

/**
 * Fills in a round from its week's results and moves the winners on. A week that counts beats one that does not (a
 * high seed cannot win by sitting still); then the profit decides, and a tie goes to the higher seed. Running it again
 * with corrected results replaces the round.
 */
export function playRound(
  bracket: readonly PlayoffMatch[],
  seeds: readonly string[],
  round: number,
  results: readonly WeekResult[],
): PlayoffMatch[] {
  const resultOf = (memberId: string | null) => results.find((result) => result.memberId === memberId);
  const played = bracket.map((match): PlayoffMatch => {
    if (match.round !== round) return match;
    if (!match.higherSeedId || !match.lowerSeedId) throw new Error(`Round ${round} has no players yet`);
    const higher = resultOf(match.higherSeedId);
    const lower = resultOf(match.lowerSeedId);
    const countedGap = Number(higher?.isCounted ?? false) - Number(lower?.isCounted ?? false);
    const isUpset = countedGap < 0 || (countedGap === 0 && (lower?.profit ?? 0) > (higher?.profit ?? 0));
    return {
      ...match,
      higherSeedProfit: higher?.profit ?? 0,
      lowerSeedProfit: lower?.profit ?? 0,
      winnerId: isUpset ? match.lowerSeedId : match.higherSeedId,
    };
  });
  const winners = played.filter((match) => match.round === round).map((match) => match.winnerId as string);
  let position = 0;
  return played.map((match) => {
    if (match.round !== round + 1) return match;
    const pair = winners.slice(position, (position += 2)).sort((a, b) => seeds.indexOf(a) - seeds.indexOf(b));
    return {
      ...match,
      higherSeedId: pair[0],
      lowerSeedId: pair[1],
      higherSeedProfit: null,
      lowerSeedProfit: null,
      winnerId: null,
    };
  });
}

export function championOf(bracket: readonly PlayoffMatch[]): string | null {
  const lastRound = Math.max(0, ...bracket.map(({round}) => round));
  return bracket.find(({round}) => round === lastRound)?.winnerId ?? null;
}

// ---- tiers

export const TIERS: readonly Tier[] = ['bronze', 'silver', 'gold', 'platinum', 'diamond'];

/** the tier a finish is worth: the champion and the top tenth, the top quarter, half, three quarters, the rest */
export function tierForFinish(rank: number, members: number, isChampion: boolean): Tier {
  const place = rank / members;
  if (isChampion || rank === 1 || place <= 0.1) return 'diamond';
  if (place <= 0.25) return 'platinum';
  if (place <= 0.5) return 'gold';
  return place <= 0.75 ? 'silver' : 'bronze';
}

/** One step a season toward the tier the finish was worth, up or down. `finish` null: sat the season out, one down. */
export function nextTier(
  current: Tier,
  finish: {rank: number; members: number; isChampion: boolean; countedWeeks: number} | null,
): Tier {
  const from = TIERS.indexOf(current);
  const isSeasonPlayed = finish !== null && finish.countedWeeks > 0;
  const target = isSeasonPlayed ? TIERS.indexOf(tierForFinish(finish.rank, finish.members, finish.isChampion)) : 0;
  return TIERS[from + Math.sign(target - from)];
}
