// Run in Node: the model is pure (eslint.config.js keeps it so), so its rules are tested without a browser.
// Every src/model/ file imports here as plain Node (no DOM, no runes). Add a case per rule as the model grows.
import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';

const modelFiles = readdirSync(new URL('../src/model/', import.meta.url)).filter((name) => name.endsWith('.ts'));
for (const name of modelFiles) {
  const exported = await import(new URL('../src/model/' + name, import.meta.url).href);
  assert.ok(Object.keys(exported).length, `src/model/${name} exports something`);
}
console.log(`Passed model: ${modelFiles.length} files import in Node`);
