/* Rival of the week: who is drawn against whom as a week opens, and how it came out. For pride only: it never touches chips,
   odds or the standings. The running series is the head-to-head record the season keeps anyway. */
import type {MemberHistory, WeekRecord} from './honours.ts';
import type {HeadToHead, Member, Pairing, PlayoffMatch, Standing, Week, WeekResult} from './types.ts';

/** how many places down the list a rival is looked for before last week's is drawn again */
const NEIGHBOURS = 4;
const REMATCH_COST = 1000;

/** the same letters always give the same number: a draw that a second run repeats */
function drawNumber(text: string): number {
  let hash = 0x811c9dc5;
  for (const letter of text) hash = Math.imul(hash ^ letter.charCodeAt(0), 0x01000193) >>> 0;
  return hash;
}

export interface PairingInputs {
  week: Pick<Week, 'id' | 'number'>;
  members: readonly Pick<Member, 'id' | 'joinedAt'>[];
  /** the season's, best first or not */
  standings: readonly Pick<Standing, 'memberId' | 'rank'>[];
  bracket: readonly PlayoffMatch[];
  /** the week before this one; null before the first */
  lastWeek: Pick<Week, 'opensAt' | 'pairings'> | null;
  /** of the last two weeks */
  recentResults: readonly Pick<WeekResult, 'memberId' | 'settledBets'>[];
}

/**
 * Neighbours in the standings, as close as they come, and not last week's rivals when anyone else is near; one group of
 * three when the count is odd. Only members with a settled bet in the last two weeks, or who joined since last week
 * opened: nobody draws an empty account. The first week of a season is a draw. In the playoffs only those out of the
 * bracket: the others have a match.
 */
export function pairRivals({week, members, standings, bracket, lastWeek, recentResults}: PairingInputs): Pairing[] {
  const hasPlayed = new Set(recentResults.filter(({settledBets}) => settledBets > 0).map(({memberId}) => memberId));
  const isInBracket = new Set(
    bracket.filter(({winnerId}) => winnerId === null).flatMap((match) => [match.higherSeedId, match.lowerSeedId]),
  );
  const rankOf = (memberId: string) =>
    week.number === 1 ? 0 : (standings.find((one) => one.memberId === memberId)?.rank ?? Infinity);
  const ordered = members
    .filter(
      ({id, joinedAt}) => !isInBracket.has(id) && (!lastWeek || joinedAt >= lastWeek.opensAt || hasPlayed.has(id)),
    )
    .map(({id}) => ({id, rank: rankOf(id), draw: drawNumber(`${week.id} ${id}`)}))
    .sort((a, b) => (a.rank === b.rank ? a.draw - b.draw || (a.id < b.id ? -1 : 1) : a.rank - b.rank))
    .map(({id}) => id);
  if (ordered.length < 2) return [];

  const placeOf = new Map(ordered.map((id, index) => [id, index]));
  const metLastWeek = (lastWeek?.pairings ?? []).map(({memberIds}) => new Set(memberIds));
  const costOf = (group: readonly string[]) => {
    const distance = placeOf.get(group.at(-1)!)! - placeOf.get(group[0])!;
    const rematches = metLastWeek.filter((met) => group.filter((id) => met.has(id)).length > 1).length;
    return distance ** 2 + rematches * REMATCH_COST;
  };
  type Draw = {cost: number; groups: string[][]};
  const known = new Map<string, Draw>();
  /** the cheapest way to pair up everyone who is left; the first member left is always in the next group */
  function cheapest(left: readonly string[]): Draw {
    if (!left.length) return {cost: 0, groups: []};
    const key = left.join(' ');
    const found = known.get(key);
    if (found) return found;
    const [first, ...others] = left;
    const near = others.slice(0, NEIGHBOURS);
    const groups = near.map((id) => [first, id]);
    if (left.length % 2)
      near.forEach((id, index) => groups.push(...near.slice(index + 1).map((third) => [first, id, third])));
    let best: Draw = {cost: Infinity, groups: []};
    for (const group of groups) {
      // nobody is left over alone
      if (left.length - group.length === 1) continue;
      const rest = cheapest(left.filter((id) => !group.includes(id)));
      const cost = costOf(group) + rest.cost;
      if (cost < best.cost) best = {cost, groups: [group, ...rest.groups]};
    }
    known.set(key, best);
    return best;
  }
  return cheapest(ordered).groups.map((memberIds) => ({memberIds}));
}

/** who a member is drawn against: one, two in a group of three, or nobody */
export const rivalsOf = (pairings: readonly Pairing[] | undefined, memberId: string): string[] =>
  pairings?.find(({memberIds}) => memberIds.includes(memberId))?.memberIds.filter((id) => id !== memberId) ?? [];

// ---- how it came out

type RivalWeek = Pick<WeekResult, 'profit' | 'isCounted'>;
/** a rival's final week, kept with the member's own (`WeekRecord.rivals`) */
export interface RivalRecord extends RivalWeek {
  memberId: string;
}
export type RivalOutcome = 'won' | 'lost' | 'tied';

/** a week that counts beats one that does not, as in the playoffs; then the profit; a tie is a tie */
export function rivalOutcome(mine: RivalWeek, theirs: RivalWeek): RivalOutcome {
  const lead = Number(mine.isCounted) - Number(theirs.isCounted) || mine.profit - theirs.profit;
  return lead > 0 ? 'won' : lead < 0 ? 'lost' : 'tied';
}

/** for a member's history: the weeks of whoever they were drawn against, and is still here */
export const rivalRecords = (
  week: Pick<Week, 'pairings'>,
  memberId: string,
  results: readonly WeekResult[],
): RivalRecord[] =>
  rivalsOf(week.pairings, memberId).flatMap((id) => {
    const result = results.find((one) => one.memberId === id);
    return result ? [{memberId: id, profit: result.profit, isCounted: result.isCounted}] : [];
  });

type Series = Pick<HeadToHead, 'wins' | 'losses' | 'ties'>;
/** The series as it was before a week that is in it now. Only weeks both counted are. */
export function seriesBefore(now: Series, mine: RivalWeek, theirs: RivalWeek): Series {
  const {wins, losses, ties} = now;
  if (!mine.isCounted || !theirs.isCounted) return {wins, losses, ties};
  const key = ({won: 'wins', lost: 'losses', tied: 'ties'} as const)[rivalOutcome(mine, theirs)];
  return {wins, losses, ties, [key]: Math.max(0, now[key] - 1)};
}
/** did this week put me ahead in a series I was not leading? A first meeting turns nothing. */
export const isSeriesTurned = (before: Series, now: Series) =>
  before.wins + before.losses + before.ties > 0 && before.wins <= before.losses && now.wins > now.losses;

export interface RivalMeeting {
  seasonId: string;
  number: number;
  mine: RivalWeek;
  theirs: RivalRecord;
}
/** the weeks a history tells of in which these two were rivals, in the order the seasons and weeks stand in it */
export const rivalMeetings = ({seasons}: MemberHistory, rivalId: string): RivalMeeting[] =>
  Object.entries(seasons).flatMap(([seasonId, {weeks}]) =>
    Object.values(weeks).flatMap(({number, profit, isCounted, rivals = []}: WeekRecord) =>
      rivals
        .filter(({memberId}) => memberId === rivalId)
        .map((theirs) => ({seasonId, number, mine: {profit, isCounted}, theirs})),
    ),
  );
