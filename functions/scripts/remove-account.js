// The owner's way to take someone out: npm run remove-account -- <username> [--keep-out]
// With --keep-out the same Google account cannot sign up again.
// Uses the Google account gcloud is signed in with (Cloud Shell is already). Never part of the app.
import {applicationDefault, initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getDatabase} from 'firebase-admin/database';
import {getFirestore} from 'firebase-admin/firestore';
import {createInterface} from 'node:readline/promises';
import {findAccount, removeAccount} from '../src/members/removeAccount.ts';

const projectId = 'sports-hub-club';
const isKeptOut = process.argv.includes('--keep-out');
const username = process.argv.slice(2).find((argument) => argument !== '--keep-out');
if (!username) throw new Error('Whose? npm run remove-account -- <username> [--keep-out]');
// Google bills the lookups of a personal sign-in to a project it has to be told
process.env.GOOGLE_CLOUD_QUOTA_PROJECT ??= projectId;
const app = initializeApp({
  projectId,
  credential: applicationDefault(),
  databaseURL: `https://${projectId}-default-rtdb.firebaseio.com`,
});
const server = {
  firestore: getFirestore(app),
  realtime: getDatabase(app),
  now: Date.now,
  feeds: null,
  sleep: null,
};
const member = await findAccount(server, username);
const who = member ? `${member.username}, here since ${new Date(member.joinedAt).toDateString()}` : username;
const prompt = createInterface({input: process.stdin, output: process.stdout});
const answer = await prompt.question(
  `Remove ${who}, with every bet of theirs${isKeptOut ? ', and keep them out' : ''}? This cannot be undone. Type the name: `,
);
prompt.close();
if (answer.trim().toLowerCase() !== username.toLowerCase()) throw new Error('Nothing was removed');
await removeAccount(server, getAuth(app), username, {isKeptOut});
console.warn(`${username} is gone`);
process.exit(0);
