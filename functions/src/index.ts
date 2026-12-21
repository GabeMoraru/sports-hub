/* Every function the project runs. Only wiring here: what each does is in the folders beside this file, and what each
   may cost is worked out in BACKEND.md. */
import {initializeApp} from 'firebase-admin/app';
import {getDatabase} from 'firebase-admin/database';
import {getFirestore} from 'firebase-admin/firestore';
import {setGlobalOptions} from 'firebase-functions';
import {HttpsError, onCall, type CallableOptions, type CallableRequest} from 'firebase-functions/https';
import {defineInt, defineSecret, projectID} from 'firebase-functions/params';
import {onMessagePublished} from 'firebase-functions/pubsub';
import {onSchedule, type ScheduleOptions} from 'firebase-functions/scheduler';
import {answerOddsChange as answer, placeBet as place, shareBet as share} from './bets/placeBet.ts';
import {auditLiveBets, findOverdueGames, revealBets, settleDueGames} from './bets/settle.ts';
import {googleBilling, handleBudget, type BudgetNotification} from './billing.ts';
import {createBoardMemory, refreshBoards as refresh} from './lines/boards.ts';
import {openGame as open} from './lines/props.ts';
import {pollLive as poll} from './live/poll.ts';
import {changeUsername as rename, createProfile as join} from './members/profile.ts';
import {react as reactTo} from './members/react.ts';
import {createRateLimit} from './rateLimit.ts';
import {createRealFeeds} from './realFeeds.ts';
import {badRequest} from './refusal.ts';
import {HOUR, runAll, type Server} from './server.ts';
import {createWeekMemory, runWeeks} from './weeks/runWeeks.ts';

const sgoApiKey = defineSecret('SGO_API_KEY');
const maximumMembers = defineInt('MAX_MEMBERS', {
  default: 100,
  description: 'Sign-ups stop at this many members (open to anyone, so this bounds the bill).',
});

setGlobalOptions({region: 'us-central1', memory: '256MiB'});
initializeApp();

let server: Server | null = null;
/** made on the first call: deploying only loads this file */
const theServer = (): Server =>
  (server ??= {
    firestore: getFirestore(),
    realtime: getDatabase(),
    feeds: createRealFeeds({fetch, now: Date.now, sgoApiKey: () => sgoApiKey.value()}),
    now: Date.now,
    sleep: (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
  });

// ---- what the phone asks

type Handler<Answer> = (server: Server, uid: string, input: unknown, request: CallableRequest) => Promise<Answer>;
/** a signed-in caller, held to a number of calls a minute and a day; anyone else is turned away before anything is
    read. The days add up to about 2,000 calls per person. */
function callable<Answer>(perMinute: number, perDay: number, handler: Handler<Answer>, options: CallableOptions = {}) {
  const limit = createRateLimit({perMinute, perDay});
  // a whole CPU, so that a tap is answered quickly; one instance, so that a flood is held down (BACKEND.md)
  return onCall({cpu: 1, concurrency: 40, maxInstances: 1, timeoutSeconds: 60, ...options}, async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first');
    if (JSON.stringify(request.data ?? null).length > 10_000) throw badRequest('That is too much');
    limit(request.auth.uid, Date.now());
    return handler(theServer(), request.auth.uid, request.data, request);
  });
}

export const placeBet = callable(20, 300, place, {secrets: [sgoApiKey], maxInstances: 2});
export const answerOddsChange = callable(20, 200, answer);
export const shareBet = callable(20, 100, share);
export const react = callable(40, 500, reactTo);
export const openGame = callable(30, 500, open, {secrets: [sgoApiKey]});
export const createProfile = callable(5, 50, (hub, uid, input, request) => {
  const {picture, firebase} = request.auth?.token ?? {};
  const [googleId] = (firebase?.identities['google.com'] ?? []) as string[];
  return join(hub, {uid, photoUrl: picture, googleId: googleId ?? ''}, input, maximumMembers.value());
});
export const changeUsername = callable(5, 50, rename);

// ---- what runs by itself: three schedules, as many as Google Cloud Scheduler gives free

const EVERY_MINUTE: ScheduleOptions = {
  schedule: '* * * * *',
  timeZone: 'America/New_York',
  // a sixth of a CPU: these mostly wait for other servers, and waiting is billed too
  cpu: 'gcf_gen1',
  concurrency: 1,
  maxInstances: 1,
  retryCount: 0,
};

const boardMemory = createBoardMemory();
export const refreshBoards = onSchedule({...EVERY_MINUTE, timeoutSeconds: 120}, () =>
  refresh(theServer(), boardMemory),
);

// two instances, so that a run can take the lease over from the one that is finishing
export const pollLive = onSchedule(
  {...EVERY_MINUTE, maxInstances: 2, timeoutSeconds: 120, secrets: [sgoApiKey]},
  async ({jobName, scheduleTime}) => {
    await poll(theServer(), `${jobName ?? 'run'}@${scheduleTime}-${Math.random().toString(36).slice(2)}`);
  },
);

const weekMemory = createWeekMemory();
let overdueAt = 0;
export const runSeason = onSchedule({...EVERY_MINUTE, timeoutSeconds: 300}, async () => {
  const hub = theServer();
  // grading comes before the week's clock, so that a week never closes over a game graded in the same minute
  await runAll('Grading', [settleDueGames(hub), auditLiveBets(hub), revealBets(hub)]);
  if (Date.now() - overdueAt > HOUR) {
    await runAll('Finding overdue games', [findOverdueGames(hub)]);
    overdueAt = Date.now();
  }
  await runWeeks(hub, weekMemory);
});

// ---- the billing kill switch (billing.ts): the budget's notifications arrive on this topic

export const stopBilling = onMessagePublished(
  {topic: 'billing-alerts', cpu: 'gcf_gen1', concurrency: 1, maxInstances: 1, retry: true},
  async ({data: {message}}) => {
    let notification: BudgetNotification | null = null;
    try {
      notification = message.json as BudgetNotification;
    } catch {
      console.error('A budget notification that is not JSON');
    }
    await handleBudget(notification, Date.parse(message.publishTime), Date.now(), googleBilling(projectID.value()));
  },
);
