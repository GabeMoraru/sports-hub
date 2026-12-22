// How CI (.github/workflows/ci.yml) splits the test files over its runners, which run side by side: each group gets a
// runner. The two tap crawlers (taps.js, motion.js) are the slowest, so each is split over CRAWL_SHARDS runners of its
// own (each crawls its share with CRAWL_PAGES pages at once); the rest share runners. Keep the jobs' CI times even
// (node --test prints each file's time) when adding a file or one gets slower.
// node test/support/groups.js 2/7        prints CI job 2's files, checking CI runs 7 jobs
// node test/support/groups.js shard 2/7  prints its CRAWL_SHARD (empty for a job that is not a crawler's)
// node test/support/groups.js quick      prints every file but the crawlers (npm run test:quick)
// A test file in no group, in two, or listed but gone fails every CI test job: a new file can't be skipped.
import {readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

/** the slow crawlers: left out of `npm run test:quick` */
export const CRAWLERS = ['test/taps.js', 'test/motion.js'];
export const GROUPS = [
  ['test/taps.js'],
  ['test/motion.js'],
  [
    'test/build.js',
    'test/stage.js',
    'test/assets.js',
    'test/model.js',
    'test/model-bets.js',
    'test/model-reasons.js',
    'test/model-recap.js',
    'test/model-results.js',
    'test/model-season.js',
    'test/model-plate.js',
    'test/model-progress.js',
    'test/model-adversary.js',
    'test/feeds.js',
    'test/feeds-sgo.js',
    'test/conventions.js',
    'test/push-key.js',
  ],
  ['test/docs.js', 'test/history.js', 'test/stretch.js'],
  [
    'test/mobile.js',
    'test/install.js',
    'test/store.js',
    'test/connection.js',
    'test/focus.js',
    'test/contrast.js',
    'test/welcome.js',
    'test/table.js',
    'test/plate.js',
    'test/home.js',
    'test/recap.js',
    'test/push.js',
    'test/push-worker.js',
  ],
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

/** CI's jobs: each crawler group split over CRAWL_SHARDS runners (CRAWL_SHARD=k/n), every other group on one */
export const CRAWL_SHARDS = 2;
export const JOBS = GROUPS.flatMap((groupFiles) =>
  groupFiles.some((f) => CRAWLERS.includes(f))
    ? Array.from({length: CRAWL_SHARDS}, (_, k) => ({files: groupFiles, shard: `${k + 1}/${CRAWL_SHARDS}`}))
    : [{files: groupFiles, shard: ''}],
);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [which = '', jobArgument = ''] = process.argv.slice(2);
  const parse = (value) =>
    value
      .match(/^(\d+)\/(\d+)$/)
      ?.slice(1)
      .map(Number) ?? [];
  const [job, of] = parse(which === 'shard' ? jobArgument : which);
  const known = job && of === JOBS.length && JOBS[job - 1];
  if (which === 'quick') console.log(listed.filter((f) => !CRAWLERS.includes(f)).join(' '));
  else if (which === 'shard' && known) console.log(JOBS[job - 1].shard);
  else if (known) console.log(JOBS[job - 1].files.join(' '));
  else
    throw new Error(
      `usage: node test/support/groups.js [shard] <job>/${JOBS.length} | quick (CI's matrix must list every job)`,
    );
}
