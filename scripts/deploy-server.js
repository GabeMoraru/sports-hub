// npm run deploy:server: sets up everything BACKEND.md does not ask the owner to click, then deploys. Safe to run again:
// each step looks before it makes anything. Needs gcloud, signed in as the project's owner (Cloud Shell has both).
import {execFileSync, spawnSync} from 'node:child_process';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {ensurePushKey} from './push-key.js';

const PROJECT = 'sports-hub-club';
const REGION = 'us-central1';
const DATABASE = PROJECT + '-default-rtdb';
const TOPIC = 'billing-alerts';
const BUDGET = 'Sports Hub limit';
/** the same number as DISCONNECT_AT_DOLLARS in functions/src/billing.ts */
const BUDGET_AMOUNT = 5;
/** Google's own hard caps, one for each name it bills functions under. They count the free allowance as spent (up to
    about $6), and pausing the functions also stops the kill switches: high enough that those always act first. */
const SPEND_CAP_AMOUNT = 15;
const SPEND_CAPS = {'Cloud Run': '152E-C115-5142', 'Cloud Run functions': '29E7-DA93-CA13'};
const root = fileURLToPath(new URL('..', import.meta.url));

/** said again at the end, where they are not scrolled away */
const warnings = [];
const step = (text) => console.log('\n== ' + text);
function run(command, args, {isQuiet = false} = {}) {
  return execFileSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    stdio: isQuiet ? ['ignore', 'pipe', 'pipe'] : ['inherit', 'inherit', 'inherit'],
  });
}
/** true when the command succeeds: "is it there already?" */
const isOk = (command, args) => spawnSync(command, args, {cwd: root, stdio: 'ignore'}).status === 0;
const gcloud = (...args) => run('gcloud', [...args, '--project', PROJECT, '--quiet']);
const ask = (...args) => run('gcloud', [...args, '--project', PROJECT, '--quiet'], {isQuiet: true}).trim();
const has = (...args) => isOk('gcloud', [...args, '--project', PROJECT, '--quiet']);
const FIREBASE = ['--yes', 'firebase-tools@15.40.0'];
const firebase = (...args) => run('npx', [...FIREBASE, ...args, '--project', PROJECT]);

step('Who is signed in');
if (!isOk('gcloud', ['--version'])) throw new Error('gcloud is missing: run this in https://shell.cloud.google.com');
if (!has('projects', 'describe', PROJECT))
  throw new Error(`This Google account cannot see ${PROJECT}: gcloud auth login`);
if (!isOk('npx', [...FIREBASE, 'apps:list', '--project', PROJECT]))
  run('npx', [...FIREBASE, 'login', '--no-localhost', '--reauth']);
const projectNumber = ask('projects', 'describe', PROJECT, '--format=value(projectNumber)');

step('The Google services it uses');
const services =
  'cloudfunctions run cloudbuild artifactregistry eventarc pubsub cloudscheduler secretmanager firestore ' +
  'firebasedatabase firebaserules firebasehosting identitytoolkit cloudbilling billingbudgets cloudresourcemanager ' +
  // the account the functions run as, the usage counts, the log filter
  'compute monitoring logging';
gcloud('services', 'enable', ...services.split(' ').map((name) => name + '.googleapis.com'));

step('The databases');
if (!has('firestore', 'databases', 'describe', '--database=(default)'))
  gcloud('firestore', 'databases', 'create', '--database=(default)', '--location=' + REGION);
const token = run('gcloud', ['auth', 'print-access-token'], {isQuiet: true}).trim();
const instances = `https://firebasedatabase.googleapis.com/v1beta/projects/${projectNumber}/locations/${REGION}/instances`;
const headers = {authorization: 'Bearer ' + token, 'content-type': 'application/json', 'x-goog-user-project': PROJECT};
if (!(await fetch(`${instances}/${DATABASE}`, {headers})).ok) {
  const created = await fetch(`${instances}?databaseId=${DATABASE}`, {
    method: 'POST',
    headers,
    body: JSON.stringify({type: 'DEFAULT_DATABASE'}),
  });
  if (!created.ok) throw new Error('The Realtime Database could not be made: ' + (await created.text()));
}

step('The SportsGameOdds key');
if (!has('secrets', 'versions', 'access', 'latest', '--secret=SGO_API_KEY')) {
  console.log('Paste the key and press return. It stays hidden, and goes to Google Secret Manager only.');
  firebase('functions:secrets:set', 'SGO_API_KEY');
}

step('The key for notifications');
const isPushKeyNew = ensurePushKey((args, input) =>
  execFileSync('gcloud', [...args, '--project', PROJECT, '--quiet'], {
    cwd: root,
    encoding: 'utf8',
    input: input ?? '',
    stdio: 'pipe',
  }),
);
console.log(isPushKeyNew ? 'Made, and kept in Google Secret Manager only.' : 'There already: it stays as it is.');

step('The sign-in settings of the app');
const configPath = root + 'app.config.ts';
const config = readFileSync(configPath, 'utf8');
if (/apiKey: ''/.test(config)) {
  const listApps = () =>
    JSON.parse(run('npx', [...FIREBASE, 'apps:list', 'WEB', '--json', '--project', PROJECT], {isQuiet: true})).result;
  if (!listApps().length) firebase('apps:create', 'WEB', 'Sports Hub');
  const {appId} = listApps()[0];
  const answer = run('npx', [...FIREBASE, 'apps:sdkconfig', 'WEB', appId, '--json', '--project', PROJECT], {
    isQuiet: true,
  });
  const {apiKey} = JSON.parse(answer).result.sdkConfig;
  const line = `firebase: {
    apiKey: '${apiKey}',
    authDomain: '${PROJECT}.web.app',
    projectId: '${PROJECT}',
    appId: '${appId}',
    databaseURL: 'https://${DATABASE}.firebaseio.com',
  },`;
  const filled = config.replace(/firebase: \{apiKey: ''.*\},/, line);
  if (filled === config) throw new Error('app.config.ts has changed shape: fill in its firebase settings by hand');
  writeFileSync(configPath, filled);
  console.log(`These belong in the repository too (they are not secret). Send them to Claude:\n\n  ${line}\n`);
}

step('Building');
const environment = root + `functions/.env.${PROJECT}`;
if (!existsSync(environment)) writeFileSync(environment, 'MAX_MEMBERS=100\n');
if (!existsSync(root + 'node_modules')) run('npm', ['ci']);
run('npm', ['ci', '--prefix', 'functions']);
run('npm', ['run', 'build']);
run('node', ['scripts/server-version.js', 'stamp']);

step('The billing limit');
if (!has('pubsub', 'topics', 'describe', TOPIC)) gcloud('pubsub', 'topics', 'create', TOPIC);
const serviceAccount = `serviceAccount:${projectNumber}-compute@developer.gserviceaccount.com`;
// what the functions run as: the last three let the kill switches read the usage, and see and cut the billing
for (const role of [
  'datastore.user',
  'firebasedatabase.admin',
  'eventarc.eventReceiver',
  'run.invoker',
  'cloudbuild.builds.builder',
  'monitoring.viewer',
  'browser',
  'billing.projectManager',
])
  ask(
    'projects',
    'add-iam-policy-binding',
    PROJECT,
    `--member=${serviceAccount}`,
    `--role=roles/${role}`,
    '--condition=None',
  );
const billingAccount = ask('billing', 'projects', 'describe', PROJECT, '--format=value(billingAccountName)').replace(
  'billingAccounts/',
  '',
);
if (!billingAccount) throw new Error('No billing account is linked: Firebase console, Upgrade to Blaze');
const budgets = ask('billing', 'budgets', 'list', '--billing-account=' + billingAccount, '--format=value(displayName)');
if (!budgets.split('\n').includes(BUDGET))
  gcloud(
    'billing',
    'budgets',
    'create',
    '--billing-account=' + billingAccount,
    '--display-name=' + BUDGET,
    '--budget-amount=' + BUDGET_AMOUNT,
    `--filter-projects=projects/${PROJECT}`,
    '--threshold-rule=percent=0.2',
    '--threshold-rule=percent=1.0',
    `--notifications-rule-pubsub-topic=projects/${PROJECT}/topics/${TOPIC}`,
  );
// gcloud has no words for a spend cap yet. https://docs.cloud.google.com/billing/docs/how-to/budget-api-spend-cap
const budgetsAddress = `https://billingbudgets.googleapis.com/v1/billingAccounts/${billingAccount}/budgets`;
// a list Google refuses to show leaves none known: making one then says why
const {budgets: storedBudgets = []} = await (await fetch(budgetsAddress + '?pageSize=100', {headers})).json();
for (const [service, id] of Object.entries(SPEND_CAPS)) {
  // whoever made it: the Firebase console makes its own, and Google takes one cap for each service
  const known = storedBudgets.find(
    ({spendCap, budgetFilter}) =>
      spendCap &&
      budgetFilter.projects?.includes('projects/' + projectNumber) &&
      budgetFilter.services?.includes('services/' + id),
  );
  if (known) {
    const dollars = Number(known.amount.specifiedAmount?.units ?? 0);
    if (dollars < SPEND_CAP_AMOUNT)
      warnings.push(
        `The spend cap on ${service} is $${dollars}: under $${SPEND_CAP_AMOUNT} it can act before the limit.`,
      );
    continue;
  }
  const displayName = `${BUDGET}: ${service} cap`;
  const created = await fetch(budgetsAddress, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      displayName,
      budgetFilter: {
        projects: ['projects/' + PROJECT],
        services: ['services/' + id],
        creditTypesTreatment: 'EXCLUDE_ALL_CREDITS',
        calendarPeriod: 'MONTH',
      },
      amount: {specifiedAmount: {units: String(SPEND_CAP_AMOUNT)}},
      thresholdRules: [{thresholdPercent: 0.5}, {thresholdPercent: 0.8}, {thresholdPercent: 1}],
      notificationsRule: {enableProjectLevelRecipients: true},
      spendCap: {inputState: 'CONFIGURED'},
    }),
  });
  // the usage breaker and the budget above are the limit; this only backs them up, so without it the app still goes out
  if (!created.ok) warnings.push(`Google refused its extra spend cap on ${service}: ` + (await created.text()));
}

step('The log filter');
// A stranger's call writes about 1.5 KB of log, and calls Google turns away at the door write too: at $0.50 a GB a flood
// of them would cost more than the calls. What the function itself reports as an error is still kept.
const isServer = 'resource.type="cloud_run_revision"';
const isCall = 'resource.labels.service_name="call"';
const refusals = [
  'labels."firebase-log-type"="callable-request-verification"',
  ...['Request has', 'Request body', 'Request is missing body', 'Invalid request', 'Failed to validate'].flatMap(
    (start) => [`textPayload=~"^${start}"`, `jsonPayload.message=~"^${start}"`],
  ),
];
const exclusions = {
  'requests-from-outside': `${isServer} AND log_id("run.googleapis.com/requests") AND (${isCall} OR httpRequest.status=(401 OR 403 OR 429))`,
  'refused-calls': `${isServer} AND ${isCall} AND (${refusals.join(' OR ')})`,
};
const knownExclusions = ask('logging', 'sinks', 'describe', '_Default', '--format=value(exclusions[].name)').split(
  /[;,\s]+/,
);
for (const [name, filter] of Object.entries(exclusions)) {
  const flag = knownExclusions.includes(name) ? '--update-exclusion' : '--add-exclusion';
  // ^|^ makes the separator a bar, so that a filter may hold commas
  gcloud('logging', 'sinks', 'update', '_Default', `${flag}=^|^name=${name}|filter=${filter}`);
}

step('Deploying');
const deploy = () =>
  isOkLoud('npx', [
    ...FIREBASE,
    'deploy',
    '--only',
    'firestore,database,functions,hosting',
    '--force',
    '--project',
    PROJECT,
  ]);
function isOkLoud(command, args) {
  return spawnSync(command, args, {cwd: root, stdio: 'inherit'}).status === 0;
}
if (!deploy()) {
  // the first deploy of a new project often fails while Google hands out its own permissions
  console.log('\nTrying once more in two minutes: a new project needs a moment.');
  await new Promise((resolve) => setTimeout(resolve, 120_000));
  if (!deploy()) throw new Error('The deploy failed: send Claude the lines above');
}
for (const warning of warnings) console.log('\nSend this to Claude (the $5 limit itself is on): ' + warning);
console.log(`\nDone: https://${PROJECT}.web.app`);
