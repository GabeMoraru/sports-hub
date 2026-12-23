/* The turnover: betting has closed and everyone's bets are public at once. What the show tells, worked out from what one
   member may see: whose slips lie on the table, then at most four pictures, each only when the week has it. Practice bets,
   and bets that never stood, are left out; a member without any other is simply not there. */
import {teamInLabel} from './betWords.ts';
import {areOpposite, isStanding, isUnsettled} from './limits.ts';
import {questionOf} from './recap.ts';
import type {WeekRow} from './table.ts';
import type {BetLeg} from './types.ts';
import type {PublicBet} from './visibility.ts';

export interface TurnoverSlip {
  betId: string;
  memberId: string;
  chips: number;
  /** "Chiefs -3.5", "3-leg parlay" */
  pick: string;
}
/** someone on a pick, by their biggest bet on it; `chips`: all they have on it */
export type Backer = Omit<TurnoverSlip, 'pick'>;
export interface PickBacked {
  /** "the Chiefs", "the over", "Jalen Brunson 25+ Points" */
  what: string;
  /** "NE @ KC" */
  gameLabel: string;
  /** the most chips first */
  backers: Backer[];
}
export type TurnoverPlace = Pick<WeekRow, 'memberId' | 'isTied'> & {place: number; profit: number};

export type TurnoverBeat =
  | {kind: 'turn'; members: number; bets: number; chips: number}
  | ({kind: 'shared'; bettors: number; outcome: 'open' | 'won' | 'lost' | 'mixed'} & PickBacked)
  /** one game still to be decided, and the two sides of it: the bigger one first */
  | {kind: 'split'; sides: [PickBacked, PickBacked]}
  /** the biggest first */
  | {kind: 'allIns'; allIns: TurnoverSlip[]}
  /** first place first; `open`: bets that can still change it */
  | {kind: 'places'; places: TurnoverPlace[]; open: number};
export type BeatOf<Kind extends TurnoverBeat['kind']> = Extract<TurnoverBeat, {kind: Kind}>;

export interface Turnover {
  /** everyone with a bet, in an order that says nothing; each one's biggest bet first */
  stacks: {memberId: string; slips: TurnoverSlip[]}[];
  beats: TurnoverBeat[];
}

type ShownBet = PublicBet & {stake: number};
interface BackedLeg {
  bet: ShownBet;
  leg: BetLeg;
}
const byText = (a: string, b: string) => (a < b ? -1 : Number(a > b));
const sumOf = (some: readonly {chips: number}[]) => some.reduce((sum, {chips}) => sum + chips, 0);
const slipOf = ({id, memberId, stake, legs}: ShownBet): TurnoverSlip => ({
  betId: id,
  memberId,
  chips: stake,
  pick: legs.length > 1 ? `${legs.length}-leg parlay` : legs[0].label,
});

function backed(picks: readonly BackedLeg[]): PickBacked {
  const {leg} = picks[0];
  const backers = [...Map.groupBy(picks, ({bet}) => bet.memberId)].map(([memberId, own]): Backer => {
    const stakes = own.map(({bet}) => bet).sort((a, b) => b.stake - a.stake || byText(a.id, b.id));
    return {betId: stakes[0].id, memberId, chips: stakes.reduce((sum, {stake}) => sum + stake, 0)};
  });
  return {
    // each had a line of their own, so a team or a total is said without one
    what: leg.prop ? leg.label : leg.marketKind === 'total' ? `the ${leg.side}` : `the ${teamInLabel(leg)}`,
    gameLabel: leg.gameLabel,
    backers: backers.sort((a, b) => b.chips - a.chips || byText(a.memberId, b.memberId)),
  };
}
/** the picks people are on together, whatever line each took; a parlay is on every one of its own */
const picksOf = (bets: readonly ShownBet[]) =>
  [
    ...Map.groupBy(
      bets.flatMap((bet) => bet.legs.filter(({result}) => result !== 'void').map((leg) => ({bet, leg}))),
      ({leg}) => questionOf(leg),
    ),
  ]
    .sort(([a], [b]) => byText(a, b))
    .map(([, picks]) => ({picks, ...backed(picks)}));

/** the most people, then the most chips */
function sharedBeat(bets: readonly ShownBet[]): TurnoverBeat | null {
  const [top] = picksOf(bets).sort(
    (a, b) => b.backers.length - a.backers.length || sumOf(b.backers) - sumOf(a.backers),
  );
  if (!top || top.backers.length < 2) return null;
  const {picks, ...pick} = top;
  const results = new Set(picks.map(({leg}) => leg.result));
  const [only] = results;
  const outcome = results.has('open')
    ? 'open'
    : results.size === 1 && only !== 'push'
      ? (only as 'won' | 'lost')
      : 'mixed';
  return {kind: 'shared', ...pick, outcome, bettors: new Set(bets.map(({memberId}) => memberId)).size};
}

/** the most people on its smaller side, then the most chips. Only what can still go either way divides anyone. */
function splitBeat(bets: readonly ShownBet[]): TurnoverBeat | null {
  const open = picksOf(bets.filter(isUnsettled)).filter(({picks}) => picks.some(({leg}) => leg.result === 'open'));
  const pairs = open.flatMap((one, index) =>
    open
      .slice(index + 1)
      .filter((other) => areOpposite(one.picks[0].leg, other.picks[0].leg))
      .map((other) => {
        const sides = [one, other].sort(
          (a, b) => b.backers.length - a.backers.length || sumOf(b.backers) - sumOf(a.backers),
        );
        return {sides, chips: sumOf(one.backers) + sumOf(other.backers)};
      }),
  );
  const [top] = pairs.sort(
    (a, b) =>
      b.sides[1].backers.length - a.sides[1].backers.length ||
      b.sides[0].backers.length - a.sides[0].backers.length ||
      b.chips - a.chips,
  );
  if (!top) return null;
  const [first, second] = top.sides.map(({picks: _picks, ...side}): PickBacked => side);
  return {kind: 'split', sides: [first, second]};
}

/** `rows`: the closed week's table. Null when there is nothing to turn over. */
export function turnoverOf(weekId: string, bets: readonly PublicBet[], rows: readonly WeekRow[]): Turnover | null {
  const shown = bets.filter(
    (bet): bet is ShownBet => bet.weekId === weekId && !bet.isPractice && isStanding(bet) && bet.stake !== null,
  );
  if (!shown.length) return null;
  const slips = shown.map(slipOf).sort((a, b) => b.chips - a.chips || byText(a.betId, b.betId));
  const stacks = [...Map.groupBy(slips, ({memberId}) => memberId)]
    .sort(([a], [b]) => byText(a, b))
    .map(([memberId, own]) => ({memberId, slips: own}));

  const allIns = shown.filter(({isAllIn}) => isAllIn).map(({id}) => slips.find(({betId}) => betId === id)!);
  const places = rows.flatMap(({memberId, place, isTied, profit}) =>
    place === null || profit === null ? [] : [{memberId, place, isTied, profit}],
  );
  const beats: (TurnoverBeat | null)[] = [
    {kind: 'turn', members: stacks.length, bets: shown.length, chips: sumOf(slips)},
    sharedBeat(shown),
    splitBeat(shown),
    allIns.length ? {kind: 'allIns', allIns: allIns.sort((a, b) => b.chips - a.chips)} : null,
    // a beat about my rival of the week belongs here: after what everyone shares, before the places
    places.length ? {kind: 'places', places, open: shown.filter(isUnsettled).length} : null,
  ];
  return {stacks, beats: beats.filter((beat) => beat !== null)};
}
