/* Every function the project runs. Only wiring here: what each does is in the folders beside this file, and what each
   may cost is worked out in BACKEND.md. */
import {initializeApp} from 'firebase-admin/app';
import {getDatabase} from 'firebase-admin/database';
import {getFirestore} from 'firebase-admin/firestore';
import {setGlobalOptions} from 'firebase-functions';
import {onCall} from 'firebase-functions/https';
import {defineInt, defineSecret, projectID} from 'firebase-functions/params';
import {onMessagePublished} from 'firebase-functions/pubsub';
import {onSchedule, type ScheduleOptions} from 'firebase-functions/scheduler';
import {answerOddsChange as answer, placeBet as place, shareBet as share} from './bets/placeBet.ts';
import {auditLiveBets, findOverdueGames, revealBets, settleDueGames} from './bets/settle.ts';
import {googleBilling, handleBudget, type BudgetNotification} from './billing.ts';
import {allowed, answerCalls, holdBackFloods} from './calls.ts';
import {createBoardMemory, refreshBoards as refresh} from './lines/boards.ts';
import {openGame as open} from './lines/props.ts';
import {pollLive as poll} from './live/poll.ts';
import {changeUsername as rename, createProfile as join} from './members/profile.ts';
import {react as reactTo} from './members/react.ts';
import {removePushDevice, savePushDevice, sendTestPush} from './push/devices.ts';
import {sendWaiting} from './push/queue.ts';
import {createPush} from './push/sender.ts';
import {createRealFeeds} from './realFeeds.ts';
import {HOUR, runAll, type Server} from './server.ts';
import {noteBillingCut, readSpendingLimit} from './spending/limit.ts';
import {googleMonitoring} from './spending/monitoring.ts';
import {createUsageBreaker, reviewUsage, type UsageBreaker} from './spending/usageBreaker.ts';
import {createWeekMemory, runWeeks} from './weeks/runWeeks.ts';

const sgoApiKey = defineSecret('SGO_API_KEY');
/** made by scripts/deploy-server.js, never replaced. Only the functions that name it below can send. */
const pushPrivateKey = defineSecret('PUSH_PRIVATE_KEY');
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
    push: createPush(process.env[pushPrivateKey.name], fetch),
  });

// ---- what the phone asks

// the days add up to about 2,000 calls per person
const CALLS = {
  placeBet: allowed(20, 300, place),
  answerOddsChange: allowed(20, 200, answer),
  shareBet: allowed(20, 100, share),
  react: allowed(40, 500, reactTo),
  openGame: allowed(30, 500, open),
  createProfile: allowed(5, 50, (hub, uid, input, request) => {
    const {picture, firebase} = request.auth?.token ?? {};
    const [googleId] = (firebase?.identities['google.com'] ?? []) as string[];
    return join(hub, {uid, photoUrl: picture, googleId: googleId ?? ''}, input, maximumMembers.value());
  }),
  changeUsername: allowed(5, 50, rename),
  savePushDevice: allowed(10, 60, savePushDevice),
  removePushDevice: allowed(10, 60, removePushDevice),
  sendTestPush: allowed(3, 20, sendTestPush),
};
/** all of them, by name. A whole CPU, so that a tap is answered quickly; one instance, so that a flood is held down
    (BACKEND.md). Its name is in the log filter of scripts/deploy-server.js. */
export const call = holdBackFloods(
  onCall(
    {cpu: 1, concurrency: 40, maxInstances: 1, timeoutSeconds: 60, secrets: [sgoApiKey, pushPrivateKey]},
    answerCalls(theServer, CALLS),
  ),
);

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
let usageBreaker: UsageBreaker | null = null;
export const refreshBoards = onSchedule({...EVERY_MINUTE, timeoutSeconds: 120}, async () => {
  usageBreaker ??= createUsageBreaker(googleBilling(projectID.value()), googleMonitoring(projectID.value()));
  // side by side: a feed that hangs never holds up the fast kill switch
  await runAll('The minute', [reviewUsage(theServer(), usageBreaker), refresh(theServer(), boardMemory)]);
});

// two instances, so that a run can take the lease over from the one that is finishing
export const pollLive = onSchedule(
  {...EVERY_MINUTE, maxInstances: 2, timeoutSeconds: 120, secrets: [sgoApiKey, pushPrivateKey]},
  async ({jobName, scheduleTime}) => {
    await poll(theServer(), `${jobName ?? 'run'}@${scheduleTime}-${Math.random().toString(36).slice(2)}`);
  },
);

const weekMemory = createWeekMemory();
let overdueAt = 0;
export const runSeason = onSchedule({...EVERY_MINUTE, timeoutSeconds: 300, secrets: [pushPrivateKey]}, async () => {
  const hub = theServer();
  // grading comes before the week's clock, so that a week never closes over a game graded in the same minute
  await runAll('Grading', [settleDueGames(hub), auditLiveBets(hub), revealBets(hub)]);
  if (Date.now() - overdueAt > HOUR) {
    await runAll('Finding overdue games', [findOverdueGames(hub)]);
    overdueAt = Date.now();
  }
  try {
    await runWeeks(hub, weekMemory);
  } finally {
    // last, so that it can hold up nothing
    await sendWaiting(hub);
  }
});

// ---- the slow billing kill switch (billing.ts): the budget's notifications arrive on this topic

export const stopBilling = onMessagePublished(
  {topic: 'billing-alerts', cpu: 'gcf_gen1', concurrency: 1, maxInstances: 1, retry: true},
  async ({data: {message}}) => {
    let notification: BudgetNotification | null = null;
    try {
      notification = message.json as BudgetNotification;
    } catch {
      console.error('A budget notification that is not JSON');
    }
    const hub = theServer();
    const limit = await readSpendingLimit(hub);
    const billing = googleBilling(projectID.value());
    const {outcome, why} = await handleBudget(notification, Date.parse(message.publishTime), hub.now(), billing, limit);
    if (outcome === 'disconnected') await noteBillingCut(hub, why, limit);
  },
);
