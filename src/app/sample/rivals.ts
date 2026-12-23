/* The sample's rivals: this week's as the server would draw them, and mine of the weeks behind us, in both histories. */
import {pairRivals} from '../../model/rival.ts';
import {idOf, ME} from './people.ts';
import type {SampleState} from './state.ts';

/** by week of this season */
const MY_RIVALS: Record<number, string> = {
  1: 'ChalkWitch',
  2: 'moose',
  3: 'Underdog_Deluxe1',
  4: 'ChalkWitch',
  5: 'moose',
};
const LAST_WEEK = 5;

export function drawRivals(state: SampleState) {
  const {week, members, standings, bracket, histories} = state;
  for (const [number, username] of Object.entries(MY_RIVALS)) {
    const rivalId = idOf(username);
    const mine = histories[ME]?.seasons.sample?.weeks[number];
    const theirs = histories[rivalId]?.seasons.sample?.weeks[number];
    if (!mine || !theirs) continue;
    // made from my own weeks (pastSeasons.ts): two that came out the same would be level
    if (theirs.profit === mine.profit) theirs.profit -= 115;
    mine.rivals = [{memberId: rivalId, profit: theirs.profit, isCounted: theirs.isCounted}];
    theirs.rivals = [{memberId: ME, profit: mine.profit, isCounted: mine.isCounted}];
  }
  week.pairings = pairRivals({
    week,
    members,
    standings,
    bracket,
    lastWeek: {opensAt: 0, pairings: [{memberIds: [ME, idOf(MY_RIVALS[LAST_WEEK])]}]},
    recentResults: [],
  });
}
