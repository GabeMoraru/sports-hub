/* Days as fans name them: which local day a time falls on, and what to call it from here. */
const DAY_MS = 24 * 60 * 60 * 1000;
const midnightOf = (at: number) => new Date(at).setHours(0, 0, 0, 0);

/** one string per local day, for grouping */
export const dayKey = (at: number) => new Date(at).toDateString();

/** "Today" (anything earlier too), "Tomorrow", then "Saturday, Dec 26" */
export function dayTitle(at: number, now: number): string {
  const daysAway = Math.round((midnightOf(at) - midnightOf(now)) / DAY_MS);
  if (daysAway <= 0) return 'Today';
  if (daysAway === 1) return 'Tomorrow';
  return new Date(at).toLocaleDateString([], {weekday: 'long', month: 'short', day: 'numeric'});
}
