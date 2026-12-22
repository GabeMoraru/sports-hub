/* What someone who joins in the middle of a week or a season is told, in one line. The rule is seasonLeftFor's. */
import {WEEKLY_BANKROLL} from '../../../model/limits.ts';
import {FORFEIT_SHARE, REGULAR_WEEKS, seasonLeftFor} from '../../../model/season.ts';
import type {Week} from '../../../model/types.ts';
import {dayAndTime} from './times.ts';

const CHIPS = WEEKLY_BANKROLL.toLocaleString('en-US');
const MISSED = `a ${FORFEIT_SHARE * 100}% record`;
/** from Friday evening on, a newcomer wonders whether it is worth starting */
const LATE_IN_THE_WEEK = 3 * 24 * 60 * 60_000;

/** null: nothing to tell. `isJustNow`: signing up this minute, when what is left of the week is news too */
export function joiningWords(week: Week, joinedAt: number | undefined, {isJustNow = false} = {}): string | null {
  const left = joinedAt === undefined ? null : seasonLeftFor(joinedAt, week);
  if (!left || joinedAt === undefined) return null;
  const {missedWeeks, weeksLeft, canMakePlayoffs} = left;
  if (week.stage === 'playoffs')
    return `This season’s playoffs started without you. You still get ${CHIPS} chips a week, and the next season starts everyone level.`;
  if (!canMakePlayoffs)
    return `You joined in week ${week.number} of ${REGULAR_WEEKS}, too late for this season’s playoffs. The next season starts everyone level.`;
  const missed =
    missedWeeks === 1
      ? `Week 1 is gone and goes down as ${MISSED}.`
      : `You missed ${missedWeeks} weeks, each ${MISSED}.`;
  const isEveryWeekNeeded = !seasonLeftFor(joinedAt, {...week, number: week.number + 1})?.canMakePlayoffs;
  if (missedWeeks)
    return `${missed} ${isEveryWeekNeeded ? `All ${weeksLeft} weeks left have to count for the playoffs.` : 'You can still make the playoffs.'}`;
  if (isJustNow && week.bettingClosesAt - joinedAt < LATE_IN_THE_WEEK)
    return `You’re not too late: it’s the same ${CHIPS} everyone got, and you have until ${dayAndTime(week.bettingClosesAt)} to bet it.`;
  return null;
}
