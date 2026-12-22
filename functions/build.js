// Bundles the server into lib/index.js, src/model/ of the app included. Packages stay outside: Firebase installs them.
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';

await build({
  absWorkingDir: fileURLToPath(new URL('.', import.meta.url)),
  entryPoints: ['src/index.ts'],
  outfile: 'lib/index.js',
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  packages: 'external',
  sourcemap: true,
});
