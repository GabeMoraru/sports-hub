/* The season: seven all-play weeks, standings, head-to-head records, playoffs and tiers. */
import {BETS_FOR_A_COUNTED_WEEK, CHIPS_FOR_A_COUNTED_WEEK} from './limits.ts';
import type {WeekSummary} from './settlement.ts';
import type {HeadToHead, PlayoffMatch, Standing, Tier, Week, WeekResult} from './types.ts';

export const REGULAR_WEEKS = 7;
/** what a missed week is worth, and the most a short one can be */
export const FORFEIT_SHARE = 0.4;

type Record3 = Pick<WeekResult, 'wins' | 'losses' | 'ties'>;

/** 40% of the week's games as a record, ties as halves, rounded down. Rankings use the exact 40% (`weekShare`). */
function forfeitRecord(games: number): Record3 {
  const halfWins = Math.floor(games * FORFEIT_SHARE * 2 + 1e-9);
  const wins = Math.floor(halfWins / 2);
  const ties = halfWins % 2;
  return {wins, losses: games - wins - ties, ties};
}

const gamesIn = ({wins, losses, ties}: Record3) => wins + losses + ties;

/** share of games won, a tie as half */
export function winShare(record: Record3): number {
  const games = gamesIn(record);
  return games === 0 ? 0 : (record.wins + record.ties / 2) / games;
}

/** what a week adds to the season: its win share, and never more than 40% when it does not count */
export function weekShare(result: Record3 & Pick<WeekResult, 'isCounted' | 'settledBets'>): number {
  if (result.isCounted) return winShare(result);
  const isMissed = result.settledBets === 0 || gamesIn(result) === 0;
  return isMissed ? FORFEIT_SHARE : Math.min(FORFEIT_SHARE, winShare(result));
}

type CountedOn = Pick<WeekSummary, 'settledBets' | 'countingChips'>;
/** enough bets, and enough chips that count, for the week to count */
export function isCountedWeek({settledBets, countingChips}: CountedOn): boolean {
  return settledBets >= BETS_FOR_A_COUNTED_WEEK && countingChips >= CHIPS_FOR_A_COUNTED_WEEK;
}

/**
 * Everyone against everyone whose week counts, by the week's profit. One summary per member, zeros for one who did not
 * play. Weeks that do not count are nobody's opponent, so empty accounts cannot pad a record.
 * A missed week is a 40% record. A short one (some bets, but under five or under 600 chips that count) gets 40% or what
 * its profit really earned, whichever is worse: otherwise losing everything on one bet, or stopping at four when behind, would be a free 40%.
 */
export function playWeek(weekId: string, summaries: readonly WeekSummary[]): WeekResult[] {
  const field = summaries.filter(isCountedWeek);
  return summaries.map((mine) => {
    const {memberId, profit, settledBets} = mine;
    const opponents = field.filter((other) => other.memberId !== memberId);
    const countIf = (test: (gap: number) => boolean) => opponents.filter((other) => test(profit - other.profit)).length;
    let record: Record3 = {
      wins: countIf((gap) => gap > 0),
      losses: countIf((gap) => gap < 0),
      ties: countIf((gap) => gap === 0),
    };
    // the only one who played wins the week by forfeit
    if (isCountedWeek(mine) && opponents.length === 0) record = {wins: 1, losses: 0, ties: 0};
    const isForfeit = !isCountedWeek(mine) && (settledBets === 0 || winShare(record) > FORFEIT_SHARE);
    if (isForfeit) record = forfeitRecord(opponents.length);
    return {memberId, weekId, profit, settledBets, isCounted: isCountedWeek(mine), ...record};
  });
}

export function playoffSize(members: number): number {
  if (members < 4) return members < 2 ? 0 : 2;
  return members < 16 ? 4 : 8;
}

/** counted weeks a member needs by the end of the regular season to be in the playoffs */
export const COUNTED_WEEKS_FOR_PLAYOFFS = 4;

/**
 * What is left of the season for someone who joined during this week: the weeks already gone (each a missed one), and
 * whether enough are left to make the playoffs. Null for a member from before it. Once betting has closed, the week they
 * joined in is gone too.
 */
export function seasonLeftFor(
  joinedAt: number,
  week: Pick<Week, 'number' | 'stage' | 'opensAt' | 'bettingClosesAt'>,
): {missedWeeks: number; weeksLeft: number; canMakePlayoffs: boolean} | null {
  if (joinedAt < week.opensAt) return null;
  const isWeekGone = joinedAt >= week.bettingClosesAt;
  const missedWeeks = week.stage === 'playoffs' ? REGULAR_WEEKS : week.number - 1 + Number(isWeekGone);
  const weeksLeft = REGULAR_WEEKS - missedWeeks;
  return {missedWeeks, weeksLeft, canMakePlayoffs: weeksLeft >= COUNTED_WEEKS_FOR_PLAYOFFS};
}

/**
 * Ranks members on the finished regular weeks: average weekly win share, then total profit, then best single week, then
 * the better rank last week, then id (so the order never flickers). Every week weighs the same however many played it.
 * A week from before a member joined is a missed one. Only members who have played set the size of the playoffs.
 * After the last regular week, the members in playoff position are the seeds, in order.
 */
export function rankStandings(
  memberIds: readonly string[],
  results: readonly WeekResult[],
  previous: readonly Standing[] = [],
): Standing[] {
  const fieldByWeek = new Map<string, number>();
  for (const {weekId, isCounted} of results)
    fieldByWeek.set(weekId, (fieldByWeek.get(weekId) ?? 0) + Number(isCounted));
  const weeksPlayed = fieldByWeek.size;
  const previousRanks = new Map(previous.map(({memberId, rank}) => [memberId, rank]));
  const rows = memberIds.map((memberId) => {
    const own = results.filter((result) => result.memberId === memberId);
    const ownWeeks = new Set(own.map(({weekId}) => weekId));
    const missed = [...fieldByWeek]
      .filter(([weekId]) => !ownWeeks.has(weekId))
      .map(([, field]) => forfeitRecord(field));
    const total = (key: keyof Record3) => [...own, ...missed].reduce((sum, week) => sum + week[key], 0);
    const shares = own.reduce((sum, week) => sum + weekShare(week), 0) + missed.length * FORFEIT_SHARE;
    const counted = own.filter((week) => week.isCounted);
    return {
      memberId,
      wins: total('wins'),
      losses: total('losses'),
      ties: total('ties'),
      // whole numbers, so that equal averages compare equal
      share: Math.round(shares * 1e9),
      totalProfit: own.reduce((sum, {profit}) => sum + profit, 0),
      bestWeek: Math.max(-Infinity, ...counted.map(({profit}) => profit)),
      countedWeeks: counted.length,
      previousRank: previousRanks.get(memberId) ?? null,
    };
  });
  rows.sort(
    (a, b) =>
      b.share - a.share ||
      b.totalProfit - a.totalProfit ||
      (b.bestWeek === a.bestWeek ? 0 : b.bestWeek - a.bestWeek) ||
      (a.previousRank ?? memberIds.length + 1) - (b.previousRank ?? memberIds.length + 1) ||
      (a.memberId < b.memberId ? -1 : 1),
  );
  const weeksLeft = Math.max(0, REGULAR_WEEKS - weeksPlayed);
  const canQualify = rows.filter((row) => row.countedWeeks + weeksLeft >= COUNTED_WEEKS_FOR_PLAYOFFS);
  const active = weeksPlayed === 0 ? rows : rows.filter((row) => row.countedWeeks > 0);
  const seats = Math.min(playoffSize(active.length), largestBracket(canQualify.length));
  const inPosition = new Set(canQualify.slice(0, seats).map(({memberId}) => memberId));
  return rows.map(({memberId, wins, losses, ties, share, totalProfit, previousRank}, index) => ({
    memberId,
    rank: index + 1,
    previousRank,
    wins,
    losses,
    ties,
    weekShares: share / 1e9,
    totalProfit,
    isInPlayoffPosition: inPosition.has(memberId),
  }));
}

/** two members' record against each other over the weeks both counted: the higher weekly profit wins the week */
export function headToHead(memberId: string, opponentId: string, results: readonly WeekResult[]): HeadToHead {
  const countedProfits = (id: string) =>
    new Map(results.filter((r) => r.memberId === id && r.isCounted).map((r) => [r.weekId, r.profit]));
  const theirs = countedProfits(opponentId);
  const record = {wins: 0, losses: 0, ties: 0};
  for (const [weekId, profit] of countedProfits(memberId)) {
    const theirProfit = theirs.get(weekId);
    if (theirProfit === undefined) continue;
    record[profit > theirProfit ? 'wins' : profit < theirProfit ? 'losses' : 'ties']++;
  }
  return {memberId, opponentId, ...record};
}

/** One member's record against each other member, from a season's stored records: a pair is there once, either way round
    (or both ways, in a season stored before that). */
export function headToHeadOf(memberId: string, stored: readonly HeadToHead[]): HeadToHead[] {
  const own = stored.filter((record) => record.memberId === memberId);
  const isKnown = new Set(own.map(({opponentId}) => opponentId));
  const turned = stored
    .filter((record) => record.opponentId === memberId && !isKnown.has(record.memberId))
    .map((record) => ({
      memberId,
      opponentId: record.memberId,
      wins: record.losses,
      losses: record.wins,
      ties: record.ties,
    }));
  return [...own, ...turned];
}

// ---- playoffs

/** seeds by bracket position, so that 1 and 2 can only meet in the final: 1-8, 4-5, 2-7, 3-6 */
const SEED_ORDER: Record<number, number[]> = {0: [], 2: [1, 2], 4: [1, 4, 2, 3], 8: [1, 8, 4, 5, 2, 7, 3, 6]};

const largestBracket = (members: number) => (members >= 8 ? 8 : members >= 4 ? 4 : members >= 2 ? 2 : 0);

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

/** `members`: only those with a counted week, so empty accounts lift nobody. The champion and the top tenth, then the top quarter, half, three quarters, the rest */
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
