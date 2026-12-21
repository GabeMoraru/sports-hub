// The owner's way to put a final week right after a late correction: npm run correct-week -- <week, like s1-w3>
// Reads the week's games again and works out all that follows from them (functions/src/weeks/correctWeek.ts). Running it
// twice does no harm. Uses the Google account gcloud is signed in with (Cloud Shell is already). Never part of the app.
import {applicationDefault, initializeApp} from 'firebase-admin/app';
import {getDatabase} from 'firebase-admin/database';
import {getFirestore} from 'firebase-admin/firestore';
import {createRealFeeds} from '../src/realFeeds.ts';
import {correctWeek} from '../src/weeks/correctWeek.ts';

const projectId = 'sports-hub-club';
const weekId = process.argv[2];
if (!/^s\d+-w\d+$/.test(weekId ?? '')) throw new Error('Which week? npm run correct-week -- s1-w3');
// Google bills the lookups of a personal sign-in to a project it has to be told
process.env.GOOGLE_CLOUD_QUOTA_PROJECT ??= projectId;
const app = initializeApp({
  projectId,
  credential: applicationDefault(),
  databaseURL: `https://${projectId}-default-rtdb.firebaseio.com`,
});
const noKey = () => {
  throw new Error('Grading reads no counted feed');
};
const {unreadGames, changed} = await correctWeek(
  {
    firestore: getFirestore(app),
    realtime: getDatabase(app),
    now: Date.now,
    feeds: createRealFeeds({fetch, now: Date.now, sgoApiKey: noKey}),
    sleep: null,
  },
  weekId,
);
for (const {memberId, before, after} of changed) console.warn(`${memberId}: ${before} is now ${after} chips`);
if (!changed.length) console.warn('Every result stands');
if (unreadGames.length) console.warn(`Could not be read, left as they were: ${unreadGames.join(', ')}`);
process.exit(0);
