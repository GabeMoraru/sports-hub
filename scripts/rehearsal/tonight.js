// A dress rehearsal with tonight's real games: the real server in Firebase's emulators, the real built app in Chromium,
// one window for each person. Real ESPN prices and scores, made-up people, and nothing of the real project: guard.js lets
// the server reach ESPN and the emulators only (SportsGameOdds is refused, so football has no player props).
//
//   npm run rehearse:tonight -- ana ben cleo            a phone each; sign in with the emulator's made-up Google accounts
//   npm run rehearse:tonight -- ana --empty-day         on a Monday night, when betting would already be closed
//   … --headless --debug                                no windows; drive the phones over CDP on port 14222
//
// The three schedules run every minute as Cloud Scheduler runs them, and after each minute everyone's chips are added up
// again (audit.js). Ctrl+C ends it and forgets all of it. Needs Java 21 and `npx playwright install chromium`.
import {spawn} from 'node:child_process';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {build, preview} from 'vite';
import {auditChips} from './audit.js';

const root = fileURLToPath(new URL('../..', import.meta.url));
const CONFIG = 'firebase.rehearsal.json';
const {emulators} = JSON.parse(readFileSync(join(root, CONFIG), 'utf8'));
const hostOf = (name) => `127.0.0.1:${emulators[name].port}`;
const APP_PORT = 14173;
/** the app talks to emulators when its address ends in .local (src/kit/backend/firebase.ts), on their usual ports */
const APP_HOST = 'rehearsal.local';
const USUAL_PORTS = {auth: 9099, functions: 5001, firestore: 8080, database: 9000};
const SCHEDULES = ['refreshBoards', 'pollLive', 'runSeason'];

const flags = process.argv.slice(2).filter((one) => one.startsWith('--'));
const people = process.argv.slice(2).filter((one) => !one.startsWith('--'));
const today = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/New_York'}).format(Date.now() - 6 * 3_600_000);

function run(command, input, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, input, {cwd: root, stdio: 'inherit', ...options});
    child.on('exit', (code) => (code ? reject(new Error(`${command} ${input[0]} failed`)) : resolve()));
  });
}

async function startServer() {
  if (!existsSync(join(root, 'functions/node_modules'))) await run('npm', ['--prefix', 'functions', 'ci']);
  await run('npm', ['--prefix', 'functions', 'run', 'build']);
  // the emulator asks for every secret the functions name; this one is never sent anywhere
  const secrets = join(root, 'functions/.secret.local');
  if (!existsSync(secrets)) writeFileSync(secrets, 'SGO_API_KEY=rehearsal-never-sent\n');
  const guard = pathToFileURL(join(root, 'scripts/rehearsal/guard.js')).href;
  const emulatorsRun = ['--config', CONFIG, '--project', 'demo-sports-hub', '--only', Object.keys(USUAL_PORTS).join()];
  spawn('npx', ['--yes', 'firebase-tools@15.40.0', 'emulators:start', ...emulatorsRun], {
    cwd: root,
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_USE_ENV_PROXY: '1',
      NODE_OPTIONS: `--import ${guard}`,
      ...(flags.includes('--empty-day') && {REHEARSAL_EMPTY_DAY: today.replaceAll('-', '')}),
    },
  }).on('exit', (code) => process.exit(code ?? 0));
  const isUp = () =>
    fetch(`http://${hostOf('functions')}/`).then(
      () => true,
      () => false,
    );
  while (!(await isUp())) await new Promise((resolve) => setTimeout(resolve, 1000));
}

/** the production bundle, but for the switch that lets it look for emulators */
async function serveApp() {
  const outDir = join(tmpdir(), 'sports-hub-rehearsal');
  const define = {'import.meta.env.DEV': 'true'};
  await build({root, mode: 'test', logLevel: 'error', define, build: {outDir, emptyOutDir: true}});
  const server = {host: '127.0.0.1', port: APP_PORT, strictPort: true, allowedHosts: ['.local']};
  await preview({root, logLevel: 'warn', build: {outDir}, preview: server});
}

async function openPhones() {
  const ports = Object.entries(USUAL_PORTS).map(([name, port]) => `MAP ${APP_HOST}:${port} ${hostOf(name)}`);
  const browser = await chromium.launch({
    headless: flags.includes('--headless'),
    executablePath: process.env.CHROMIUM_PATH,
    args: [
      '--no-proxy-server',
      ...(flags.includes('--debug') ? ['--remote-debugging-port=14222'] : []),
      `--unsafely-treat-insecure-origin-as-secure=http://${APP_HOST}:${APP_PORT}`,
      `--host-resolver-rules=${[...ports, `MAP ${APP_HOST} 127.0.0.1`].join(', ')}`,
    ],
  });
  for (const name of people) {
    const context = await browser.newContext({viewport: {width: 402, height: 874}, hasTouch: true});
    const page = await context.newPage();
    page.on('pageerror', (error) => console.error(`${name}'s phone:`, error.message));
    await page.goto(`http://${APP_HOST}:${APP_PORT}/`);
  }
}

/** the emulator knows a schedule by a name of its own and only runs it when asked */
async function fire(name) {
  const address = `http://${hostOf('functions')}/functions/projects/demo-sports-hub/triggers/us-central1-${name}-0`;
  const headers = {
    'content-type': 'application/json',
    'x-cloudscheduler-jobname': name,
    'x-cloudscheduler-scheduletime': new Date().toISOString(),
  };
  const response = await fetch(address, {method: 'POST', headers, body: '{}'});
  if (!response.ok) console.error(`${name} answered ${response.status}`);
}

await startServer();
await serveApp();
await openPhones();
async function everyMinute() {
  // a live poll lasts most of the minute: the audit does not wait for it
  const [refreshed, , graded] = SCHEDULES.map((name) => fire(name).catch((error) => console.error(name, error)));
  await Promise.all([refreshed, graded]);
  const {isRight, lines} = await auditChips(hostOf('firestore'));
  console.log(new Date().toLocaleTimeString(), lines.join('\n  '));
  if (!isRight) console.error('THE CHIPS DO NOT ADD UP');
}
for (;;) {
  await everyMinute().catch((error) => console.error(error));
  await new Promise((resolve) => setTimeout(resolve, 60_000 - (Date.now() % 60_000)));
}
