/* What runs every minute for the bets and the week (index.ts): grading, today's card, then the week's clock. */
import {auditLiveBets, findOverdueGames, revealBets, settleDueGames} from '../bets/settle.ts';
import {createCardMemory, runCards, type CardMemory} from '../cards/followCards.ts';
import {forgetOldLiveGames} from '../live/poll.ts';
import {HOUR, runAll, type Server} from '../server.ts';
import {createWeekMemory, runWeeks, type WeekMemory} from './runWeeks.ts';

/** what the one warm instance remembers between runs */
export interface SeasonMemory {
  week: WeekMemory;
  cards: CardMemory;
  overdueAt: number;
}
export const createSeasonMemory = (): SeasonMemory => ({
  week: createWeekMemory(),
  cards: createCardMemory(),
  overdueAt: 0,
});

export async function runSeasonMinute(server: Server, memory: SeasonMemory): Promise<void> {
  // grading comes before the week's clock, so that a week never closes over a game graded in the same minute
  await runAll('Grading', [settleDueGames(server), auditLiveBets(server), revealBets(server)]);
  await runAll("Today's card", [runCards(server, memory.cards)]);
  if (server.now() - memory.overdueAt > HOUR) {
    await runAll('The hourly look', [findOverdueGames(server), forgetOldLiveGames(server)]);
    memory.overdueAt = server.now();
  }
  await runWeeks(server, memory.week);
}
