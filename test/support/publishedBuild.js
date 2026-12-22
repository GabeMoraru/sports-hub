// The app as published (no window.T, with its service worker), but without Firebase whatever app.config.ts holds: a test's
// pages open on sample data and contact nothing.
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'vite';
import appConfig from '../../app.config.ts';
import {viteConfigOf} from '../../vite.config.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const withoutFirebase = {...appConfig, firebase: {apiKey: '', authDomain: '', projectId: '', appId: ''}};

export function buildWithoutFirebase(buildOptions) {
  const {plugins, build: publishedOptions, ...sharedOptions} = viteConfigOf(withoutFirebase);
  return build({
    ...sharedOptions,
    configFile: false,
    root,
    logLevel: 'error',
    plugins: [
      ...plugins,
      {
        name: 'app-config-without-firebase',
        load: (id) => (id === join(root, 'app.config.ts') ? `export default ${JSON.stringify(withoutFirebase)}` : null),
      },
    ],
    build: {...publishedOptions, emptyOutDir: true, ...buildOptions},
  });
}
