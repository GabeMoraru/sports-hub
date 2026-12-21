// `npm test` global setup: one test build and server for every test file (see test/support/app.js).
import {serveTestBuild} from './app.js';

let served;
export async function globalSetup() {
  served = await serveTestBuild();
  process.env.APP_TEST_URL = served.url;
}
export async function globalTeardown() {
  await served?.close();
}
