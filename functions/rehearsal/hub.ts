/* The server as it runs in a rehearsal: the real handlers over the emulators, a scripted world and its clock. A minute
   can come twice at once, in another order, or be cut off halfway. */
import {createBoardMemory, refreshBoards} from '../src/lines/boards.ts';
import {pollLive} from '../src/live/poll.ts';
import {MINUTE, type Server} from '../src/server.ts';
import {createSeasonMemory, runSeasonMinute} from '../src/weeks/seasonMinute.ts';
import {doomedFirestore, firestore, isKilled, killAfter, realtime, revive} from './emulators.ts';
import {crowding} from '../test/support/crowding.ts';
import type {World} from './world.ts';

/** what the server complained about: the rehearsal decides which of it was to be expected */
export const complaints: string[] = [];
console.error = (...said: unknown[]) => void complaints.push(said.map((one) => String(one)).join(' '));

export function createHub(world: World) {
  const server: Server = {
    firestore,
    realtime,
    feeds: world.feeds,
    now: () => world.now,
    sleep: async (milliseconds) => void (world.now += milliseconds),
  };
  const doomed: Server = {...server, firestore: doomedFirestore};
  // the warm instance's memories; a new instance starts with none
  let boards = createBoardMemory();
  let season = createSeasonMemory();
  let runs = 0;
  let ticks = 0;
  let kills = 0;

  const jobs = [
    () => refreshBoards(server, boards),
    () => pollLive(server, 'run-' + ++runs),
    () => runSeasonMinute(server, season),
  ];
  const doomedJobs = [
    () => refreshBoards(doomed, createBoardMemory()),
    () => pollLive(doomed, 'doomed-' + ++runs),
    () => runSeasonMinute(doomed, createSeasonMemory()),
  ];

  /** a run that fails is a line in the log, and the next minute's business */
  const run = (index: number) => jobs[index]().catch((error: unknown) => console.error('A run failed', error));

  /** The three schedules' minute. `isRough`: with everything that can go wrong between Google and the server. */
  async function minute({isRough = true} = {}): Promise<void> {
    ticks++;
    const first = isRough ? ticks % 3 : 0;
    const inOrder = [0, 1, 2].map((index) => (index + first) % 3);
    if (isRough && ticks % 4 === 0) {
      // the process dies after some of its writes; Google starts another the next minute
      killAfter(Math.floor(ticks / 4) % 7);
      for (const index of inOrder) await doomedJobs[index]().catch(() => {});
      if (isKilled()) kills++;
      revive();
      world.now += MINUTE;
    }
    if (isRough && ticks % 11 === 0) {
      boards = createBoardMemory();
      season = createSeasonMemory();
    }
    crowding.isReal = isRough && ticks % 200 === 1;
    for (const index of inOrder) {
      const isTwice = isRough && ticks % 9 === 1;
      await Promise.all(isTwice ? [run(index), run(index)] : [run(index)]);
    }
    crowding.isReal = false;
  }
  const poll = () => pollLive(server, 'run-' + ++runs);
  return {server, minute, poll, counts: () => ({ticks, kills})};
}
export type Hub = ReturnType<typeof createHub>;
