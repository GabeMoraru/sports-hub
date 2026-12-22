// Run in Node. The docs agents read name only things that exist, so a rename that leaves a doc behind fails here.
// In every root *.md (CLAUDE.md, CLAUDE-KIT.md, README.md, PRODUCT.md, DESIGN.md, BACKEND.md, …), a backticked
// - `name.ext` must match a tracked file (a path suffix, so `kit/motion.ts` and `motion.ts` both pass),
// - `dir/` must be a tracked folder,
// - identifier (`openSheet`, `pace.scale`, `persisted()`) must appear as a word in the code.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';

// a tracked file just deleted is still listed until the commit (create-app deletes the starter)
const tracked = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], {encoding: 'utf8'})
  .split('\n')
  .filter((path) => path && existsSync(path));
const docs = tracked.filter((path) => /^[^/]+\.md$/.test(path));
assert.ok(docs.includes('CLAUDE.md') && docs.includes('CLAUDE-KIT.md'), `expected the agent docs, found ${docs}`);
const code = tracked.filter((path) =>
  /^(src|functions|test|public|scripts|brand|\.github|\.claude)\/.*\.(ts|js|mjs|svelte|css|json|yml|html|svg)$|^[^/]+\.(js|ts|json|html|rules)$/.test(
    path,
  ),
);
const codeWords = new Set(code.flatMap((path) => readFileSync(path, 'utf8').match(/[A-Za-z_$][\w$-]*/g) || []));

const missing = [];
for (const doc of docs)
  for (const [, span] of readFileSync(doc, 'utf8').matchAll(/`([^`\n]+)`/g)) {
    const file = span.match(/^[^\s*<>]+\.(?:ts|js|mjs|svelte|css|json|yml|md|html|svg|png|webmanifest|rules)$/);
    if (file) {
      if (span.startsWith('.') && !/^\.(github|claude)\//.test(span)) continue; // `.svelte.ts`
      if (!tracked.some((path) => path === span || path.endsWith(`/${span}`))) missing.push(`${doc}: file ${span}`);
      continue;
    }
    if (/^(src|test|public|scripts|brand|\.github|\.claude)(\/[\w.-]+)*\/$/.test(span)) {
      if (!tracked.some((path) => path.startsWith(span))) missing.push(`${doc}: folder ${span}`);
      continue;
    }
    const identifier = span.match(/^([A-Za-z_][\w$]*(?:\.[A-Za-z_$][\w$]*)*)(?:\(\))?$/);
    if (!identifier) continue;
    for (const part of identifier[1].split('.'))
      if (!codeWords.has(part)) missing.push(`${doc}: ${span} (no "${part}" in the code)`);
  }
assert.deepEqual(missing, [], `docs name things that do not exist:\n${missing.join('\n')}`);
console.log(`Passed docs: ${docs.length} docs name only what exists`);
