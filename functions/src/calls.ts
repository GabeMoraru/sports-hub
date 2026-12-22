/* The one door for phones. Every call goes through a single function, so a flood fills one small instance and not one for
   each kind of call. */
import type {CallableRequest} from 'firebase-functions/https';
import {HttpsError} from 'firebase-functions/https';
import {createRateLimit} from './rateLimit.ts';
import {badRequest} from './refusal.ts';
import {MINUTE, SECOND, type Server} from './server.ts';

type Handler = (server: Server, uid: string, input: unknown, request: CallableRequest) => Promise<unknown>;
export interface Call {
  handler: Handler;
  allow: (uid: string, now: number) => void;
}
/** a signed-in caller is held to a number of these calls a minute and a day */
export const allowed = (perMinute: number, perDay: number, handler: Handler): Call => ({
  handler,
  allow: createRateLimit({perMinute, perDay}),
});

/** Answers {name, input}. Whoever is not signed in is turned away before anything is read. */
export function answerCalls(theServer: () => Server, calls: Readonly<Record<string, Call>>) {
  return async (request: CallableRequest): Promise<unknown> => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first');
    const {name, input} = (request.data ?? {}) as {name?: unknown; input?: unknown};
    if (typeof name !== 'string' || !Object.hasOwn(calls, name)) throw badRequest('There is no such call');
    if (JSON.stringify(input ?? null).length > 10_000) throw badRequest('That is too much');
    const {allow, handler} = calls[name];
    allow(request.auth.uid, Date.now());
    return handler(theServer(), request.auth.uid, input, request);
  };
}

/** a hundred friends all tapping at kick-off stay well under this */
export const MOST_REQUESTS_A_MINUTE = 600;
export const HELD_FOR = SECOND;

/** Google bills every request that reaches an instance, and refusing a stranger takes under a millisecond: thousands a
    second. Past the limit each request waits a second first, whatever it asks. It keeps its place meanwhile, so the
    instance takes no more than its `concurrency` a second, and Google turns the rest away without charging for them. */
export function holdBackFloods<Handle extends (...input: never[]) => unknown>(
  handle: Handle,
  now: () => number = Date.now,
  sleep = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)),
): Handle {
  let minute = 0;
  let requests = 0;
  // a proxy, because Firebase reads its settings from the function it is given
  return new Proxy(handle, {
    async apply(target, self, input) {
      const current = Math.floor(now() / MINUTE);
      if (current !== minute) [minute, requests] = [current, 0];
      requests++;
      if (requests > MOST_REQUESTS_A_MINUTE) await sleep(HELD_FOR);
      return Reflect.apply(target, self, input);
    },
  });
}
