/* The Firestore emulator takes seconds over two transactions that touch the same collection, which Google's does not:
   wherever this file is imported they wait for each other's end, unless real crowding is what is being tested. */
import {Firestore} from 'firebase-admin/firestore';

export const crowding = {isReal: false};

type RunTransaction = (this: Firestore, ...input: unknown[]) => Promise<unknown>;
const prototype = Firestore.prototype as unknown as {runTransaction: RunTransaction};
const original = prototype.runTransaction;
if (typeof original !== 'function') throw new Error('The Admin SDK has no runTransaction any more');
let lastTransaction: Promise<unknown> = Promise.resolve();
prototype.runTransaction = function (...input) {
  const run = () => original.apply(this, input);
  const answer = crowding.isReal ? run() : lastTransaction.then(run, run);
  lastTransaction = answer.catch(() => {});
  return answer;
};

/** runs `race` with real crowding: for tests of what two requests at once can do to each other */
export async function atOnce<Outcome>(race: () => Promise<Outcome>): Promise<Outcome> {
  crowding.isReal = true;
  try {
    return await race();
  } finally {
    crowding.isReal = false;
  }
}
