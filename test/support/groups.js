// How CI (.github/workflows/ci.yml) splits the test files over its runners, which run side by side: each group gets a
// runner. Keep the jobs' CI times even (node --test prints each file's time) when adding a file or one gets slower: it is
// processor time that adds up, most of it in the three crawls, build.js, stage.js and turnover.js (3D in software).
// node test/support/groups.js 2/5    prints CI job 2's files, checking CI runs 5 jobs
// node test/support/groups.js quick  prints every file but the ones that visit every scene (npm run test:quick)
// A test file in no group, in two, or listed but gone fails every CI test job: a new file can't be skipped.
import {readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

/** the slow ones, which visit every scene: left out of `npm run test:quick` */
const CRAWLERS = ['test/taps.js', 'test/motion.js', 'test/mobile.js'];
const GROUPS = [
  ['test/taps.js', 'test/focus.js', 'test/table.js'],
  [
    'test/motion.js',
    'test/turnover.js',
    'test/gestures.js',
    'test/home.js',
    'test/connection.js',
    'test/stretch.js',
    'test/rail.js',
    'test/group-parlay.js',
  ],
  ['test/mobile.js', 'test/docs.js', 'test/history.js', 'test/contrast.js', 'test/plate.js', 'test/card.js'],
  [
    'test/build.js',
    'test/assets.js',
    'test/model.js',
    'test/model-bets.js',
    'test/model-reasons.js',
    'test/model-recap.js',
    'test/model-results.js',
    'test/model-turnover.js',
    'test/model-season.js',
    'test/model-plate.js',
    'test/model-rival.js',
    'test/model-home.js',
    'test/model-card.js',
    'test/model-progress.js',
    'test/model-adversary.js',
    'test/model-same-game.js',
    'test/model-group-parlay.js',
    'test/feeds.js',
    'test/feeds-sgo.js',
    'test/conventions.js',
    'test/push-key.js',
    'test/install.js',
    'test/store.js',
    'test/push.js',
  ],
  ['test/stage.js', 'test/welcome.js', 'test/recap.js', 'test/push-worker.js'],
];

const testDir = fileURLToPath(new URL('..', import.meta.url));
const files = readdirSync(testDir)
  .filter((name) => name.endsWith('.js'))
  .map((name) => 'test/' + name);
const listed = GROUPS.flat();
const problems = [
  ...files.filter((f) => !listed.includes(f)).map((f) => `${f} is in no CI group`),
  ...listed.filter((f) => !files.includes(f)).map((f) => `${f} is listed but does not exist`),
  ...listed.filter((f, i) => listed.indexOf(f) !== i).map((f) => `${f} is listed twice`),
];
if (problems.length) throw new Error('test/support/groups.js: ' + problems.join('; '));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [which = ''] = process.argv.slice(2);
  const [job, of] = which.split('/').map(Number);
  if (which === 'quick') console.log(listed.filter((f) => !CRAWLERS.includes(f)).join(' '));
  else if (of === GROUPS.length && GROUPS[job - 1]) console.log(GROUPS[job - 1].join(' '));
  else
    throw new Error(
      `usage: node test/support/groups.js <job>/${GROUPS.length} | quick (CI's matrix must list every job)`,
    );
}
