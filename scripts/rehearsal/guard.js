// Loaded before the server in a rehearsal (node --import): ESPN and the emulators answer, nothing else is asked.
// SportsGameOdds has a small quota and Google's APIs belong to a real project, so both are refused here, whatever the
// code under rehearsal does.
const ALLOWED = [/(^|\.)espn\.com$/, /^127\.0\.0\.1$/, /^localhost$/];
const realFetch = globalThis.fetch;
Error.stackTraceLimit = 50;

// Betting closes with Monday's first game, so on a Monday night there would be nothing to rehearse. REHEARSAL_EMPTY_DAY
// (YYYYMMDD) hides that day's games from the week's clock (readDay in functions/src/weeks/runWeeks.ts) and from nothing
// else: the week then closes on Tuesday at 6:00, and the day's games are still offered and graded.
const emptyDay = process.env.REHEARSAL_EMPTY_DAY;
const isWeekClockAsking = () => /\breadDay\b/.test(new Error().stack ?? '');

globalThis.fetch = (input, init) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (!ALLOWED.some((allowed) => allowed.test(url.hostname)))
    return Promise.reject(new TypeError(`The rehearsal does not call ${url.hostname}`));
  if (emptyDay && url.searchParams.get('dates') === emptyDay && isWeekClockAsking())
    return Promise.resolve(Response.json({events: []}));
  return realFetch(input, init);
};
