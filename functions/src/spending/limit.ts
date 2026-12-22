/* The most a month may cost. The owner can raise it in the Firebase console, in server/spending, even while the billing
   is cut and nothing can be deployed (BACKEND.md). */
import {DISCONNECT_AT_DOLLARS} from '../billing.ts';
import {SECOND, serverNote, type Server} from '../server.ts';

/** a slip of the finger (500 for 5.00) is not a limit */
const HIGHEST_LIMIT = 100;

export async function readSpendingLimit(server: Server): Promise<number> {
  const timer = new AbortController();
  try {
    // a database that does not answer must not hold up the kill switch
    const note = await Promise.race([
      serverNote(server, 'spending').get(),
      new Promise<null>((resolve) => {
        const timeout = setTimeout(() => resolve(null), 5 * SECOND);
        timer.signal.addEventListener('abort', () => clearTimeout(timeout));
      }),
    ]);
    const limit: unknown = note?.get('limitDollars');
    if (typeof limit === 'number' && limit > 0 && limit <= HIGHEST_LIMIT) return limit;
  } catch (error) {
    console.error('The spending limit could not be read', error);
  } finally {
    timer.abort();
  }
  return DISCONNECT_AT_DOLLARS;
}

/** for the owner to read afterwards, with the limit there to raise */
export async function noteBillingCut(server: Server, why: string, limitDollars: number): Promise<void> {
  await serverNote(server, 'spending').set({cutAt: server.now(), why, limitDollars}, {merge: true});
}
