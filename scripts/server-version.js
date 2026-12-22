// The version of the server a site was published with: a fingerprint of all that `npm run deploy:server` puts beside the
// site (the bundled functions, their packages, the rules and indexes). It stands in the site as server-version.txt, so a
// merge that changes the server is noticed: the site then waits for the server (.github/workflows/deploy-site.yml).
// node scripts/server-version.js stamp  writes it into dist/
// node scripts/server-version.js check  fails when the live site's server is another one than this checkout's
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import appConfig from '../app.config.ts';

const FILE = 'server-version.txt';
const SERVER_FILES = [
  'functions/lib/index.js',
  'functions/package.json',
  'functions/package-lock.json',
  'firestore.rules',
  'firestore.indexes.json',
  'database.rules.json',
];
const root = fileURLToPath(new URL('..', import.meta.url));

const command = process.argv[2];
if (command !== 'stamp' && command !== 'check') throw new Error('usage: node scripts/server-version.js stamp | check');
execFileSync('npm', ['--prefix', 'functions', 'run', 'build'], {cwd: root, stdio: 'ignore'});
const hash = createHash('sha256');
for (const file of SERVER_FILES)
  hash
    .update(file + '\0')
    .update(readFileSync(root + file))
    .update('\0');
const version = hash.digest('hex');

if (command === 'stamp') writeFileSync(root + 'dist/' + FILE, version);
else {
  const response = await fetch(new URL(FILE, appConfig.siteUrl), {cache: 'no-store'});
  if (!response.ok) throw new Error(`${appConfig.siteUrl} answered ${response.status}`);
  // a site published before there was a version answers with its page
  if ((await response.text()).trim() !== version) {
    const annotation = process.env.GITHUB_ACTIONS ? '::error title=The server goes first::' : '';
    console.error(
      annotation +
        'The site was not published: main has a newer server than the live one. npm run deploy:server puts out both.',
    );
    process.exitCode = 1;
  }
}
