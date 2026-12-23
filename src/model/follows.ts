/* Tails and fades after the fact: how my bets on another member's picks went, and how often a member was tailed. Counts
   only, never chips. The server keeps them with each final week (history/{memberId}); the phone adds the week being
   played from the bets it holds. */
import type {MemberHistory, WeekRecord} from './honours.ts';
import {isStanding} from './limits.ts';
import type {Bet} from './types.ts';
import type {PublicBet} from './visibility.ts';

export interface Tally {
  wins: number;
  losses: number;
  pushes: number;
}
/** a week's settled bets on one member's picks */
export interface FollowRecord {
  memberId: string;
  tailed: Tally;
  faded: Tally;
}
type FollowingBet = Pick<Bet, 'tailedBetId' | 'fadedBetId' | 'status'>;

/** whose bet it is: every bet's id begins with its bettor (`betIdOf` in betting.ts) */
export const bettorOf = (betId: string) => betId.slice(0, betId.indexOf('.'));

const emptyRecord = (memberId: string): FollowRecord => ({
  memberId,
  tailed: {wins: 0, losses: 0, pushes: 0},
  faded: {wins: 0, losses: 0, pushes: 0},
});
const COUNTED_AS: Partial<Record<Bet['status'], keyof Tally>> = {won: 'wins', lost: 'losses', push: 'pushes'};

/** one record a member followed. Practice bets are tracked, never counted. */
export function followRecords(bets: readonly (FollowingBet & Pick<Bet, 'isPractice'>)[]): FollowRecord[] {
  const records = new Map<string, FollowRecord>();
  for (const {tailedBetId, fadedBetId, status, isPractice} of bets) {
    const followedBetId = tailedBetId ?? fadedBetId;
    const result = COUNTED_AS[status];
    if (!followedBetId || !result || isPractice) continue;
    const memberId = bettorOf(followedBetId);
    const record = records.get(memberId) ?? emptyRecord(memberId);
    record[tailedBetId ? 'tailed' : 'faded'][result]++;
    records.set(memberId, record);
  }
  return [...records.values()];
}

/** How many of these bets tail a pick of this member's. Practice bets are in it: before betting closes nobody may learn
    which ones they are, and a count that fell as it closes would say so. */
export const timesTailedIn = (bets: readonly FollowingBet[], memberId: string) =>
  bets.filter(
    ({tailedBetId, status}) =>
      !!tailedBetId && bettorOf(tailedBetId) === memberId && (status === 'open' || status in COUNTED_AS),
  ).length;

export interface Followers {
  /** member ids, whoever followed first */
  tailed: string[];
  faded: string[];
}
/** who tailed or faded this bet. `others`: every bet of the other members that is public by now */
export function followersOf(betId: string, others: readonly PublicBet[]): Followers {
  const inOrder = others.filter(isStanding).sort((a, b) => a.placedAt - b.placedAt);
  const membersWith = (link: 'tailedBetId' | 'fadedBetId') => [
    ...new Set(inOrder.filter((one) => one[link] === betId).map(({memberId}) => memberId)),
  ];
  return {tailed: membersWith('tailedBetId'), faded: membersWith('fadedBetId')};
}

export interface SeasonFollows {
  seasonId: string;
  history: MemberHistory | null;
  /** my bets on this phone, any week */
  bets: readonly Bet[];
  /** results not seen yet: left out until they are */
  unseenIds: readonly string[];
}
/** My season's bets on one member's picks. A final week comes from its record; one without, or with results I have not
    seen, from the bets I have. */
export function seasonFollowRecord(
  memberId: string,
  {seasonId, history, bets, unseenIds}: SeasonFollows,
): Pick<FollowRecord, 'tailed' | 'faded'> {
  const weekIdOf = ({number}: Pick<WeekRecord, 'number'>) => `${seasonId}-w${number}`;
  const unseenWeeks = bets.filter(({id}) => unseenIds.includes(id)).map(({weekId}) => weekId);
  const recorded = Object.values(history?.seasons[seasonId]?.weeks ?? {}).filter(
    (week) => week.follows && !unseenWeeks.includes(weekIdOf(week)),
  );
  const recordedWeeks = recorded.map(weekIdOf);
  const others = bets.filter(
    ({id, weekId}) => weekId.startsWith(seasonId + '-w') && !recordedWeeks.includes(weekId) && !unseenIds.includes(id),
  );
  const total = emptyRecord(memberId);
  for (const record of [...recorded.flatMap(({follows}) => follows ?? []), ...followRecords(others)]) {
    if (record.memberId !== memberId) continue;
    for (const way of ['tailed', 'faded'] as const)
      for (const result of ['wins', 'losses', 'pushes'] as const) total[way][result] += record[way][result];
  }
  return {tailed: total.tailed, faded: total.faded};
}

// ---- group parlays: here and not in groupParlay.ts, whose rules only its own screens load

/** who had this group parlay, from the bets one may see. A held or refused bet never was one. */
export const holdersOf = (
  groupParlayId: string,
  bets: readonly Pick<Bet, 'memberId' | 'groupParlay' | 'status'>[],
): string[] => [
  ...new Set(
    bets
      .filter(({groupParlay, status}) => groupParlay?.id === groupParlayId && status !== 'rejected')
      .map(({memberId}) => memberId),
  ),
];
