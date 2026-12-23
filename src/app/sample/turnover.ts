/* Betting has just closed on a Monday night with everything the turnover can tell: a pick many share, a game that splits
   them and two All Ins, one of them long settled. And a quiet week of three with none of it. Also a bet of mine,
   just settled, that others tailed and faded. Shapes for state.ts. */
import {chipsAfter, sampleBet} from './bets.ts';
import {mondayNight} from './mondayNight.ts';
import {idOf, ME} from './people.ts';
import type {SampleState} from './state.ts';
import {MINUTE} from './world.ts';

export function turnover(state: SampleState) {
  mondayNight(state);
  const everyones = [...state.myBets, ...state.otherBets];
  for (const username of ['moose', 'BadBeatBarry']) {
    const riding = everyones.findLast((bet) => bet.memberId === idOf(username))!;
    const stake = riding.stake + chipsAfter(everyones, riding.memberId);
    Object.assign(riding, {stake, payout: Math.round((riding.payout / riding.stake) * stake), isAllIn: true});
    state.chips[riding.memberId] = chipsAfter(everyones, riding.memberId);
  }
}

export function turnoverQuiet(state: SampleState) {
  mondayNight(state);
  const {world, now} = state;
  state.members = [ME, idOf('zed'), idOf('moose')].map((id) => state.members.find((one) => one.id === id)!);
  state.standings = state.standings.filter(({memberId}) => state.members.some(({id}) => id === memberId));
  const bets = [
    sampleBet(world, now, ME, 'quiet', [['nfl-buf-kc:moneyline', 'home']], 150, 'open'),
    sampleBet(world, now, ME, 'quieter', [['nba-mia-mil:spread', 'home']], 100, 'won', {settledAgo: 40 * 60 * MINUTE}),
    sampleBet(world, now, idOf('zed'), 'quiet', [['nba-bos-ny:total', 'over']], 200, 'open'),
    sampleBet(world, now, idOf('moose'), 'quiet', [['mlb-tor-sea:total', 'over']], 75, 'lost'),
  ];
  state.myBets = bets.filter(({memberId}) => memberId === ME);
  state.otherBets = bets.filter(({memberId}) => memberId !== ME);
  for (const {id} of state.members) state.chips[id] = chipsAfter(bets, id);
}

/** my bet on the Lions, tailed from ChalkWitch; three ride with me and one goes against it */
export function followed(state: SampleState, status: 'won' | 'lost') {
  const {world, now} = state;
  const side = status === 'won' ? 'home' : 'away';
  const times = {placedAgo: 6 * 60 * MINUTE, settledAgo: 4 * MINUTE};
  const bet = (id: string, name: string, on: 'home' | 'away', stake: number) =>
    sampleBet(world, now, id, name, [['nfl-gb-det:spread', on]], stake, on === 'home' ? 'won' : 'lost', times);
  const theirs = {...bet(idOf('ChalkWitch'), 'first', side, 100), isShared: true};
  const mine = {...bet(ME, 'followed', side, 150), tailedBetId: theirs.id};
  const tails = ['moose', 'zed', 'NanaTakesUnder'].map((name) => ({
    ...bet(idOf(name), 'tail', side, 50),
    tailedBetId: mine.id,
  }));
  const fade = {...bet(idOf('HalftimeHero'), 'fade', side === 'home' ? 'away' : 'home', 75), fadedBetId: mine.id};
  state.myBets = [mine, ...state.myBets.filter((one) => one.status === 'open')];
  state.otherBets = [theirs, ...tails, fade, ...state.otherBets];
}
