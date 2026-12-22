/* A sample game's clock: what fans would read, a step at a time. */
import type {League} from '../../model/types.ts';

export interface Clock {
  period: number;
  seconds: number;
  /** ticks of halftime left */
  break: number;
}

const PERIODS: Record<League, [count: number, seconds: number]> = {
  nfl: [4, 900],
  ncaaf: [4, 900],
  nba: [4, 720],
  ncaab: [2, 1200],
  // half innings
  mlb: [18, 90],
};
const BREAK_TICKS = 6;
const STEP_SECONDS = 15;

export function readClock(league: League, label: string): Clock {
  if (label === 'Halftime') return {period: PERIODS[league][0] / 2, seconds: 0, break: BREAK_TICKS};
  const inning = /^(Top|Bot) (\d+)/.exec(label);
  if (inning)
    return {period: Number(inning[2]) * 2 - (inning[1] === 'Top' ? 1 : 0), seconds: PERIODS[league][1], break: 0};
  const found = /(\d+) (\d+):(\d+)/.exec(label.replace('Q', 'Q ').replace('H', 'H '));
  if (!found) return {period: 1, seconds: PERIODS[league][1], break: 0};
  return {period: Number(found[1]), seconds: Number(found[2]) * 60 + Number(found[3]), break: 0};
}

export function labelOf(league: League, {period, seconds, break: rest}: Clock): string {
  if (rest) return 'Halftime';
  const [count] = PERIODS[league];
  if (league === 'mlb') {
    const inning = Math.ceil(period / 2);
    return `${period % 2 ? 'Top' : 'Bot'} ${inning}${['th', 'st', 'nd', 'rd'][inning] ?? 'th'}`;
  }
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return `${count === 2 ? 'H' : 'Q'}${period} ${time}`;
}

/** the next moment, or null when the game is over */
export function stepClock(league: League, clock: Clock): Clock | null {
  const [count, length] = PERIODS[league];
  if (clock.break) {
    const rest = clock.break - 1;
    return rest ? {...clock, break: rest} : {period: clock.period + 1, seconds: length, break: 0};
  }
  if (clock.seconds > STEP_SECONDS) return {...clock, seconds: clock.seconds - STEP_SECONDS};
  if (clock.period >= count) return null;
  if (league !== 'mlb' && clock.period === count / 2) return {...clock, seconds: 0, break: BREAK_TICKS};
  return {period: clock.period + 1, seconds: length, break: 0};
}
