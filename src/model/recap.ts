/* A final week told to each member: how they finished and whom they beat, their best bet and their worst beat, the bet
   that swung it, what it did to their season, who won, and the pick everyone shared. The server works it out once, as it
   writes the results, and keeps it in the member's history: the phone reads nothing more to show it. Only what every
   member may see by then is in it. src/model/recapWords.ts says it. */
import type {SeasonEnd} from './honours.ts';
import {countedOn, WEEKLY_BANKROLL} from './limits.ts';
import {parlayPrice} from './odds.ts';
import {scoringUnit, statNoun} from './labels.ts';
import type {PlateRow} from './plate.ts';
import {betReason} from './reasons.ts';
import {legMargin, propMargin} from './settlement.ts';
import type {AmericanPrice, Bet, BetLeg, Game, PlayoffMatch, Standing, Team, Tier, WeekResult} from './types.ts';

export type RecapTeam = Pick<Team, 'abbreviation' | 'color' | 'alternateColor'>;

export interface RecapBet {
  id: string;
  /** one for each leg */
  picks: string[];
  /** "NE @ KC", the first of them */
  gameLabel: string;
  price: AmericanPrice;
  stake: number;
  /** what it paid, or would have, stake included */
  payout: number;
  isAllIn: boolean;
  /** "Lions by 7, and you needed 4" */
  reason: string;
  /** the team backed, when it is about one */
  team: RecapTeam | null;
  /** a lost one that nearly won: "half a point", "one rebound", "one leg" */
  missedBy: string | null;
}
export interface RecapSwing {
  bet: Pick<RecapBet, 'id' | 'picks' | 'price'>;
  isWon: boolean;
  /** where I would have finished had it gone the other way */
  otherPlace: number;
  /** chips after each settled bet, from the start of the week; `at`: the one this bet made */
  bankroll: number[];
  at: number;
}
export interface RecapStory {
  /** "the Chiefs", "the over in NE @ KC" */
  what: string;
  gameLabel: string;
  team: RecapTeam | null;
  /** who had it, of all who bet */
  backers: number;
  bettors: number;
  /** for how many of them it came in, and for how many it went down; the rest got their chips back */
  won: number;
  lost: number;
  isMine: boolean;
}
export interface RecapMatch {
  opponentId: string;
  isWon: boolean;
  profit: number;
  opponentProfit: number;
  /** rounds still to come after this one: 0 is the final */
  roundsLeft: number;
}
export interface WeekRecap {
  /** by profit among the weeks that counted; null: mine did not */
  place: number | null;
  isTied: boolean;
  profit: number;
  record: Pick<WeekResult, 'wins' | 'losses' | 'ties'>;
  settledBets: number;
  /** as `WeekSummary.countingChips` */
  countingChips: number;
  /** every counted profit, best first */
  field: number[];
  /** just behind me, nearest first, and just ahead */
  beat: string[];
  ahead: {memberId: string; chips: number} | null;
  best: RecapBet | null;
  worst: RecapBet | null;
  swing: RecapSwing | null;
  /** null in the playoffs, and with nobody to be ranked against */
  season: {rank: number; previousRank: number | null; members: number; isInPlayoffPosition: boolean} | null;
  match: RecapMatch | null;
  /** my place for the Plate, for someone who was out of the bracket already; weeks from before there was one have none.
      `isOver`: it is won */
  plate?: {rank: number; previousRank: number | null; members: number; isOver: boolean} | null;
  /** what the season is worth as it stands, or was in the end; null when the tier stays. Left out by a late correction, so
      that the one kept with the week stands: tiers stay as they were given */
  tier?: {from: Tier; to: Tier; isFinal: boolean} | null;
  winner: {memberId: string; profit: number; pick: string | null; price: AmericanPrice | null} | null;
  story: RecapStory | null;
}

/** names said before "and 7 more" */
const NAMES_SAID = 2;
/** fewer than this many on one pick, or this share of everyone who bet, is no story */
const STORY_BACKERS = 3;
const STORY_SHARE = 0.25;
const MOST_POINTS = 48;

/** Map.groupBy, which the oldest iPhones the app runs on do not have */
function groupBy<Item>(items: readonly Item[], keyOf: (item: Item) => string): Map<string, Item[]> {
  const groups = new Map<string, Item[]>();
  for (const item of items) groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]);
  return groups;
}

const isDecided = (bet: Bet) => !bet.isPractice && bet.legs.length > 0 && ['won', 'lost', 'push'].includes(bet.status);
const profitOf = ({status, payout, stake}: Bet) => (status === 'won' ? payout - stake : status === 'lost' ? -stake : 0);

type GameById = (id: string) => Game | null;

const recapTeam = ({abbreviation, color, alternateColor}: Team): RecapTeam => ({abbreviation, color, alternateColor});
function teamOf(leg: BetLeg, gameById: GameById): Team | null {
  const game = gameById(leg.gameId);
  if (!game || (leg.marketKind !== 'moneyline' && leg.marketKind !== 'spread')) return null;
  return leg.side === 'home' ? game.home : game.away;
}

/** what a lost bet that nearly won was short of; null for any other */
function missedBy(bet: Bet, gameById: GameById): string | null {
  const lost = bet.legs.filter((leg) => leg.result === 'lost');
  if (bet.status !== 'lost' || lost.length !== 1 || bet.legs.some((leg) => leg.result === 'open')) return null;
  if (bet.legs.length > 1) return bet.legs.filter((leg) => leg.result === 'won').length > 1 ? 'one leg' : null;
  const [leg] = lost;
  // losing a game by one is how a moneyline loses, not a number that was missed
  if (leg.marketKind === 'moneyline' || leg.line === null || leg.prop?.stat === 'anytimeTouchdown') return null;
  if (leg.prop) {
    const margin = leg.statValue === undefined ? 0 : propMargin(leg, leg.statValue);
    return margin < 0 && margin >= -1 ? `one ${statNoun(leg.prop.stat, 1)}` : null;
  }
  const game = gameById(leg.gameId);
  const margin = game && legMargin(leg, {...game, players: null});
  if (margin === -0.5) return `half a ${scoringUnit(leg)}`;
  return margin === -1 ? `one ${scoringUnit(leg)}` : null;
}

function recapBet(bet: Bet, gameById: GameById): RecapBet {
  const paid = bet.legs.filter(({result}) => bet.status !== 'won' || result === 'won');
  const legs = paid.length ? paid : bet.legs;
  const team = legs.length === 1 ? teamOf(legs[0], gameById) : null;
  return {
    id: bet.id,
    picks: legs.map(({label}) => label),
    gameLabel: legs[0].gameLabel,
    price: parlayPrice(legs.map(({price}) => price)),
    stake: bet.stake,
    payout: bet.payout,
    isAllIn: bet.isAllIn,
    reason: betReason(bet, gameById),
    team: team && recapTeam(team),
    missedBy: missedBy(bet, gameById),
  };
}

/** the win that made the most, and the loss that hurt the most: the one that came nearest, then the dearest */
function bestAndWorst(bets: readonly Bet[], gameById: GameById) {
  const won = bets.filter(({status}) => status === 'won').sort((a, b) => profitOf(b) - profitOf(a));
  const missed = (bet: Bet) => bet.payout - bet.stake;
  const lost = bets
    .filter(({status}) => status === 'lost')
    .map((bet) => ({bet, isNear: missedBy(bet, gameById) !== null}))
    .sort((a, b) =>
      a.isNear && b.isNear
        ? missed(b.bet) - missed(a.bet)
        : Number(b.isNear) - Number(a.isNear) || b.bet.stake - a.bet.stake,
    );
  return {
    best: won.length ? recapBet(won[0], gameById) : null,
    worst: lost.length ? recapBet(lost[0].bet, gameById) : null,
  };
}

const placeAmong = (profit: number, others: readonly number[]) => 1 + others.filter((other) => other > profit).length;

/** the bet whose other ending would have moved my place the most; null when none would */
function swingOf(bets: readonly Bet[], profit: number, others: readonly number[]): RecapSwing | null {
  const place = placeAmong(profit, others);
  const inOrder = bets.toSorted((a, b) => (a.settledAt ?? 0) - (b.settledAt ?? 0) || (a.id < b.id ? -1 : 1));
  const turned = inOrder
    .map((bet, at) => {
      const change = bet.status === 'won' ? -bet.payout : bet.status === 'lost' ? bet.payout : 0;
      return {bet, at: at + 1, otherPlace: placeAmong(profit + change, others)};
    })
    .filter(({otherPlace}) => otherPlace !== place)
    .sort((a, b) => Math.abs(b.otherPlace - place) - Math.abs(a.otherPlace - place) || b.bet.payout - a.bet.payout);
  if (!turned.length) return null;
  const [{bet, at, otherPlace}] = turned;
  let chips = WEEKLY_BANKROLL;
  const bankroll = [chips, ...inOrder.map((one) => (chips += profitOf(one)))];
  // a week of very many bets: the stretch around this one
  const from = Math.max(0, Math.min(at - MOST_POINTS / 2, bankroll.length - MOST_POINTS));
  const picks = bet.legs.map(({label}) => label);
  return {
    bet: {id: bet.id, picks, price: parlayPrice(bet.legs.map(({price}) => price))},
    isWon: bet.status === 'won',
    otherPlace,
    bankroll: bankroll.slice(from, from + MOST_POINTS),
    at: at - from,
  };
}

/** what several people can be on together, whatever line each of them took */
function questionOf({gameId, marketKind, side, prop}: BetLeg): string {
  if (prop) return [gameId, prop.playerId, prop.stat, side === 'under' ? 'under' : 'over'].join();
  return [gameId, marketKind === 'total' ? 'total' : 'winner', side].join();
}

/** the pick the most members were on, singles and parlays alike */
function commonPick(bets: readonly Bet[], gameById: GameById) {
  const picks = bets.flatMap((bet) => bet.legs.map((leg) => ({memberId: bet.memberId, leg})));
  const backersOf = (some: typeof picks) => new Set(some.map(({memberId}) => memberId)).size;
  const [shared] = [...groupBy(picks, ({leg}) => questionOf(leg)).entries()]
    .map(([question, some]) => ({question, some, backers: backersOf(some)}))
    .sort((a, b) => b.backers - a.backers || b.some.length - a.some.length || (a.question < b.question ? -1 : 1));
  const bettors = backersOf(picks);
  if (!shared || shared.backers < Math.max(STORY_BACKERS, bettors * STORY_SHARE)) return null;
  // someone with two bets on it counts once, by the first of them that was decided
  const byMember = groupBy(shared.some, ({memberId}) => memberId);
  const results = [...byMember.values()].map((own) => own.find(({leg}) => /won|lost/.test(leg.result))?.leg.result);
  const {leg} = shared.some[0];
  const team = teamOf(leg, gameById);
  const story: Omit<RecapStory, 'isMine'> = {
    // each of them had a line of their own, so a total is said without one
    what: team ? `the ${team.name}` : leg.prop ? leg.label : `the ${leg.side} in ${leg.gameLabel}`,
    gameLabel: leg.gameLabel,
    team: team && recapTeam(team),
    backers: shared.backers,
    bettors,
    won: results.filter((result) => result === 'won').length,
    lost: results.filter((result) => result === 'lost').length,
  };
  return (memberId: string): RecapStory => ({...story, isMine: byMember.has(memberId)});
}

function matchOf(memberId: string, bracket: readonly PlayoffMatch[], round: number): RecapMatch | null {
  const match = bracket.find((one) => one.round === round && [one.higherSeedId, one.lowerSeedId].includes(memberId));
  if (!match?.higherSeedId || !match.lowerSeedId || !match.winnerId) return null;
  const isHigher = match.higherSeedId === memberId;
  const [mine, theirs] = [match.higherSeedProfit ?? 0, match.lowerSeedProfit ?? 0];
  return {
    opponentId: isHigher ? match.lowerSeedId : match.higherSeedId,
    isWon: match.winnerId === memberId,
    profit: isHigher ? mine : theirs,
    opponentProfit: isHigher ? theirs : mine,
    roundsLeft: Math.max(...bracket.map((one) => one.round)) - round,
  };
}

export interface RecapInputs {
  bettingClosesAt: number;
  /** everyone's bets of the week, closed out */
  bets: readonly Bet[];
  results: readonly WeekResult[];
  /** the games they were on, as far as they are known */
  games: readonly Game[];
  /** after this week; `playoffRound`: null in the regular season */
  standings: readonly Standing[];
  bracket: readonly PlayoffMatch[];
  plate?: readonly PlateRow[];
  playoffRound: number | null;
  /** each member's tier, and what it becomes should the season end here; left out for a week looked at again later */
  tiers?: readonly {id: string; from: Tier; to: Tier}[];
  isSeasonOver: boolean;
}

function plateOf(memberId: string, {plate = [], isSeasonOver}: RecapInputs): WeekRecap['plate'] {
  const row = plate.find((one) => one.memberId === memberId);
  if (!row?.place) return null;
  const members = plate.filter(({place}) => place !== null).length;
  return {rank: row.place, previousRank: row.previousPlace, members, isOver: isSeasonOver};
}

/** One recap for each result, by member. */
export function weekRecaps(inputs: RecapInputs): Map<string, WeekRecap> {
  const {results, standings, bracket, playoffRound, tiers, isSeasonOver} = inputs;
  const games = new Map(inputs.games.map((game) => [game.id, game]));
  const gameById: GameById = (id) => games.get(id) ?? null;
  const decided = inputs.bets.filter(isDecided);
  const betsOf = groupBy(decided, ({memberId}) => memberId);
  const allBetsOf = groupBy(inputs.bets, ({memberId}) => memberId);
  const counted = results.filter(({isCounted}) => isCounted).toSorted((a, b) => b.profit - a.profit);
  const field = counted.map(({profit}) => profit);
  const storyFor = commonPick(decided, gameById);
  const [first] = counted;
  const winning = first && bestAndWorst(betsOf.get(first.memberId) ?? [], gameById).best;
  const winner = first
    ? {
        memberId: first.memberId,
        profit: first.profit,
        pick: winning ? (winning.picks.length > 1 ? `${winning.picks.length}-leg parlay` : winning.picks[0]) : null,
        price: winning?.price ?? null,
      }
    : null;
  const someoneHasPlayed = standings.some(({wins, losses, ties}) => wins + losses + ties > 0);

  return new Map(
    results.map((result): [string, WeekRecap] => {
      const {memberId, profit, isCounted, settledBets, wins, losses, ties} = result;
      const own = betsOf.get(memberId) ?? [];
      const others = counted.filter((one) => one.memberId !== memberId);
      const ahead = others.filter((one) => one.profit > profit).at(-1);
      const standing = standings.find((one) => one.memberId === memberId);
      const tier = tiers?.find(({id}) => id === memberId);
      const match = playoffRound === null ? null : matchOf(memberId, bracket, playoffRound);
      const recap: WeekRecap = {
        place: isCounted ? placeAmong(profit, field) : null,
        isTied: isCounted && others.some((one) => one.profit === profit),
        profit,
        record: {wins, losses, ties},
        settledBets,
        countingChips: countedOn(allBetsOf.get(memberId) ?? [], inputs.bettingClosesAt).countingChips,
        field,
        beat: isCounted
          ? others
              .filter((one) => one.profit < profit)
              .slice(0, NAMES_SAID)
              .map((one) => one.memberId)
          : [],
        ahead: isCounted && ahead ? {memberId: ahead.memberId, chips: ahead.profit - profit} : null,
        ...bestAndWorst(own, gameById),
        swing: isCounted
          ? swingOf(
              own,
              profit,
              others.map((one) => one.profit),
            )
          : null,
        season:
          playoffRound === null && standing && someoneHasPlayed && standings.length > 1
            ? {
                rank: standing.rank,
                previousRank: standing.previousRank,
                members: standings.length,
                isInPlayoffPosition: standing.isInPlayoffPosition,
              }
            : null,
        match,
        // the week that put them out is told as that
        plate: match || playoffRound === null ? null : plateOf(memberId, inputs),
        winner,
        story: storyFor?.(memberId) ?? null,
      };
      if (tiers)
        recap.tier = tier && tier.from !== tier.to ? {from: tier.from, to: tier.to, isFinal: isSeasonOver} : null;
      return [memberId, recap];
    }),
  );
}

// ---- finding them again

type SeasonsWithWeeks = Record<
  string,
  {weeks: Record<string, {number: number; recap?: WeekRecap}>; end: SeasonEnd | null}
>;
export interface KeptRecap {
  seasonId: string;
  number: number;
  recap: WeekRecap;
}
const seasonNumber = (seasonId: string) => Number(seasonId.replace(/\D/g, '')) || 0;

/** the newest final week a history tells of. `currentSeasonId` stands after any other. */
export function newestWeek<Kept extends {number: number}>(
  seasons: Readonly<Record<string, {weeks: Readonly<Record<string, Kept>>}>>,
  currentSeasonId: string,
): {seasonId: string; week: Kept} | null {
  const byAge = (seasonId: string) => (seasonId === currentSeasonId ? Infinity : seasonNumber(seasonId));
  const [newest] = Object.entries(seasons)
    .flatMap(([seasonId, {weeks}]) => Object.values(weeks).map((week) => ({seasonId, week})))
    .sort((a, b) =>
      a.seasonId === b.seasonId ? b.week.number - a.week.number : byAge(b.seasonId) - byAge(a.seasonId),
    );
  return newest ?? null;
}
/** that week's recap, if it has one */
export function newestRecap(seasons: SeasonsWithWeeks, currentSeasonId: string): KeptRecap | null {
  const newest = newestWeek(seasons, currentSeasonId);
  if (!newest?.week.recap) return null;
  return {seasonId: newest.seasonId, number: newest.week.number, recap: newest.week.recap};
}
