/* The sample's group parlays, by the rules the server uses, and the friends who add to them: somebody puts a pick on every
   few moments, a friend who started one locks it once I am on it, and those with a pick on a locked one bet it. */
import {
  addGroupPick,
  groupLegOf,
  groupStage,
  lockGroupParlay,
  startGroupParlay,
  starterOf,
  takeBackGroupPick,
  type GroupChange,
  type GroupLeg,
  type GroupMoment,
  type GroupParlay,
} from '../../model/groupParlay.ts';
import {sharedBetItem} from '../../model/feed.ts';
import type {Bet, SelectionSide} from '../../model/types.ts';
import {CallError, type GroupPickInput} from '../hubSource.ts';
import {legFor, sampleBet, type Picks} from './bets.ts';
import {newsOf} from './feed.ts';
import {idOf, ME} from './people.ts';
import {seededRandom} from './random.ts';
import type {SampleState} from './state.ts';
import {MINUTE, type SampleWorld} from './world.ts';

/** who put what on, in order */
type Added = [username: string, marketId: string, side: SelectionSide][];
const HOUR = 60 * MINUTE;

function parlayOf(world: SampleWorld, now: number, id: string, added: Added, lockedAgo: number | null): GroupParlay {
  const legs = added.map(([username, marketId, side], index): GroupLeg => ({
    ...legFor(world, marketId, side),
    memberId: idOf(username),
    pickedAt: now - 2 * HOUR + index * 9 * MINUTE,
  }));
  return {id, legs, startedAt: legs[0].pickedAt, lockedAt: lockedAgo === null ? null : now - lockedAgo};
}

const MOOSES: Added = [
  ['moose', 'nba-mia-mil:total', 'over'],
  ['zed', 'nfl-dal-phi:moneyline', 'home'],
];
/** moose's, two picks in, with room for mine */
export const someoneElses = (world: SampleWorld, now: number) => [parlayOf(world, now, 'group-moose', MOOSES, null)];

const MINE: Added = [
  ['CouchCommish', 'nfl-sf-sea:spread', 'home'],
  ['ChalkWitch', 'ncaaf-uga-tex:moneyline', 'home'],
  ['HalftimeHero', 'nba-mia-mil:playerProp:deshawn-orr:points:30.5', 'over'],
  ['PushPrincess', 'mlb-nyy-lad:total', 'under'],
];
/** games that are over, for one that has been settled */
const PLAYED: Added = [
  ['CouchCommish', 'nfl-gb-det:spread', 'home'],
  ['ChalkWitch', 'mlb-atl-chc:moneyline', 'away'],
  ['HalftimeHero', 'nfl-buf-kc:total', 'over'],
];

export function groupParlayScenario(state: SampleState, what: 'mine' | 'locked' | 'placed' | 'won' | 'lost') {
  const {world, now} = state;
  const isSettled = what === 'won' || what === 'lost';
  const added = isSettled ? PLAYED : what === 'mine' ? MINE.slice(0, 3) : MINE;
  const parlay = parlayOf(world, now, 'group-mine', added, what === 'mine' ? null : HOUR);
  state.groupParlays = [parlay];
  const bet = (memberId: string, stake: number, status: Bet['status'], settledAgo: number): Bet => {
    const picks = parlay.legs.map(({marketId, side}): Picks[number] => [marketId, side]);
    const made = sampleBet(world, now, memberId, 'group', picks, stake, status, {
      shared: true,
      placedAgo: 50 * MINUTE,
      settledAgo,
    });
    // one leg sank it, and the others came in
    if (status === 'lost') made.legs = made.legs.map((leg, index) => ({...leg, result: index ? 'won' : 'lost'}));
    return {...made, groupParlay: {id: parlay.id, pickedBy: parlay.legs.map((leg) => leg.memberId)}};
  };
  const [, second, third] = parlay.legs.map(({memberId}) => memberId);
  const status = isSettled ? what : 'open';
  const theirs = (isSettled ? [second, third] : what === 'mine' ? [] : [second]).map((id) =>
    bet(id, 60, status, MINUTE),
  );
  state.otherBets.push(...theirs);
  if (isSettled || what === 'placed')
    state.myBets = [bet(ME, 50, status, MINUTE), ...state.myBets.filter((one) => one.status === 'open')];
  state.feed.unshift(
    ...newsOf([...theirs, ...state.myBets.slice(0, isSettled ? 1 : 0)], state.chips, now - MINUTE, false),
  );
}

/** a friend's turn comes at every so many of the sample's ticks */
const TICKS_A_MOVE = 3;
/** they leave room for me */
const FRIENDS_STOP_AT = 5;

export function createGroupPlay(state: SampleState, publish: () => void) {
  // dice of its own: the season's fall the same with or without it
  const random = seededRandom(23);
  const {world} = state;
  let ticks = 0;
  let made = 0;
  const moment = (): GroupMoment => ({week: state.week, games: [...world.games.values()], now: Date.now()});
  function apply(change: GroupChange): GroupParlay | null {
    if (!change.ok) throw new CallError(change.code);
    state.groupParlays = change.parlays;
    publish();
    return change.parlay;
  }
  function add(memberId: string, {groupParlayId, marketId, side}: GroupPickInput) {
    const market = world.markets.get(marketId);
    const game = market && world.games.get(market.gameId);
    const read = groupLegOf({marketId, side}, {memberId, market, game, week: state.week, now: Date.now()});
    if (!read.ok) throw new CallError(read.code);
    const {leg} = read;
    return apply(
      groupParlayId === null
        ? startGroupParlay(state.groupParlays, {id: `group-${++made}`, leg}, moment())
        : addGroupPick(state.groupParlays, {id: groupParlayId, leg}, moment()),
    );
  }
  const lock = (memberId: string, id: string) => apply(lockGroupParlay(state.groupParlays, {id, memberId}, moment()));
  const hasIt = (memberId: string, id: string) =>
    [...state.otherBets, ...state.myBets].some((bet) => bet.memberId === memberId && bet.groupParlay?.id === id);

  /** one of them adds a pick on a game nobody has */
  function addSomeones(parlay: GroupParlay) {
    const taken = parlay.legs.map(({gameId}) => gameId);
    const on = parlay.legs.map(({memberId}) => memberId);
    const free = [...world.markets.values()].filter(
      ({id, gameId, kind, phase, status}) =>
        phase === 'pregame' &&
        status === 'open' &&
        kind !== 'playerProp' &&
        !taken.includes(gameId) &&
        world.games.get(gameId)?.state === 'scheduled' &&
        !id.startsWith('nba-den-lal'),
    );
    const friends = state.members.filter(({id}) => id !== ME && !on.includes(id));
    if (!free.length || !friends.length) return;
    const market = random.pick(free);
    add(random.pick(friends).id, {
      groupParlayId: parlay.id,
      marketId: market.id,
      side: random.pick(market.selections).side,
    });
  }
  function bet(parlay: GroupParlay, memberId: string) {
    const picks = parlay.legs.map(({marketId, side}): Picks[number] => [marketId, side]);
    const placed: Bet = {
      ...sampleBet(world, Date.now(), memberId, 'group-' + parlay.id, picks, 50, 'open', {shared: true, placedAgo: 0}),
      groupParlay: {id: parlay.id, pickedBy: parlay.legs.map((leg) => leg.memberId)},
    };
    state.otherBets.push(placed);
    state.feed.unshift(sharedBetItem(placed, Date.now())!);
    publish();
  }
  return {
    add,
    lock,
    takeBack: (id: string) => apply(takeBackGroupPick(state.groupParlays, {id, memberId: ME}, moment())),
    friendsMove() {
      if (++ticks % TICKS_A_MOVE || state.week.status !== 'open') return;
      for (const parlay of state.groupParlays) {
        const stage = groupStage(parlay, moment());
        const isMineToo = parlay.legs.some(({memberId}) => memberId === ME);
        if (stage === 'open' && isMineToo && parlay.legs.length >= 4 && starterOf(parlay) !== ME)
          lock(starterOf(parlay), parlay.id);
        else if (stage === 'open' && parlay.legs.length < FRIENDS_STOP_AT) addSomeones(parlay);
        else if (stage === 'locked') {
          const next = parlay.legs.find(({memberId}) => memberId !== ME && !hasIt(memberId, parlay.id));
          if (next) bet(parlay, next.memberId);
        }
      }
    },
  };
}
