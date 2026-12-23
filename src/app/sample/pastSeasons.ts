/* The sample's history/{memberId} documents: this season's final weeks and the two seasons before it. Mine come from my
   earlier bets (history.ts); the others' are made up from the same bets, shifted so that no two look alike. */
import {followRecords} from '../../model/follows.ts';
import {settledWeek, weekRecord} from '../../model/honours.ts';
import type {KeptBet, MemberHistory, SeasonEnd, WeekRecord} from '../../model/honours.ts';
import {isCountedWeek} from '../../model/season.ts';
import type {Bet, Member, Standing} from '../../model/types.ts';
import {idOf, ME} from './people.ts';
import {PLATE_HOLDER} from './plate.ts';
import {myRecap} from './recaps.ts';

const WEEKS = [1, 2, 3, 4, 5];

/** what an earlier season keeps of a winner, under a name of its own */
const olderKeep = (bet: KeptBet, seasonId: string): KeptBet => ({...bet, id: bet.id + '-' + seasonId});

function recordsOf(earlier: readonly Bet[]): Record<string, WeekRecord> {
  return Object.fromEntries(
    WEEKS.map((number) => {
      const weekId = 'sample-w' + number;
      const bets = earlier.filter((bet) => bet.weekId === weekId);
      const summary = settledWeek(ME, weekId, bets);
      return [
        number,
        {
          ...weekRecord(number, {...summary, isCounted: isCountedWeek(summary)}, bets),
          follows: followRecords(bets),
          timesTailed: number % 3,
        },
      ];
    }),
  );
}

/** the same weeks in another order, a little better or worse; every third keeps no winner worth a trophy */
function shifted(records: Record<string, WeekRecord>, by: number): Record<string, WeekRecord> {
  const all = Object.values(records);
  return Object.fromEntries(
    all.map((_, index) => {
      const from = all[(index + by) % all.length];
      const kept = by % 3 === 2 ? [] : from.kept;
      return [index + 1, {...from, number: index + 1, profit: from.profit + ((by * 53) % 9) * 15 - 60, kept}];
    }),
  );
}

/** my weeks of this season, each with its recap */
function withRecaps(
  records: Record<string, WeekRecord>,
  ...from: [readonly Member[], readonly Bet[], readonly Standing[]]
) {
  return Object.fromEntries(
    Object.values(records).map((week) => {
      const recap = myRecap(week.number, ...from);
      return [week.number, recap ? {...week, recap} : week];
    }),
  );
}

export function memberHistories(
  members: readonly Member[],
  earlier: readonly Bet[],
  standings: readonly Standing[],
): Record<string, MemberHistory> {
  const mine = recordsOf(earlier);
  const champions = {s2: idOf('ChalkWitch'), s1: ME};
  // the one of the season before this one is whose name is on the nameplate now
  const plateWinnerId = PLATE_HOLDER;
  const end = (index: number, championId: string, memberId: string): SeasonEnd => {
    const rank = memberId === championId ? 1 : 2 + ((index * 5 + 8) % (members.length - 1));
    return {rank, members: members.length, isInPlayoffs: rank <= 4, championId, plateWinnerId};
  };
  return Object.fromEntries(
    members.map(({id: memberId}, index) => {
      const weeks = memberId === ME ? mine : shifted(mine, index + 1);
      const past = (Object.entries(champions) as ['s1' | 's2', string][]).map(([seasonId, championId], turn) => {
        const older = Object.values(shifted(weeks, turn + 1)).map((week) => ({
          ...week,
          kept: week.kept.map((bet) => olderKeep(bet, seasonId)),
        }));
        const byNumber = Object.fromEntries(older.map((week) => [week.number, week]));
        return [seasonId, {weeks: byNumber, end: end(index + turn, championId, memberId)}];
      });
      return [
        memberId,
        {
          memberId,
          seasons: {
            ...Object.fromEntries(past),
            sample: {weeks: memberId === ME ? withRecaps(weeks, members, earlier, standings) : weeks, end: null},
          },
        },
      ];
    }),
  );
}
