/* ESPN's play-by-play to what the past-posting check needs: when each play happened and whether it scored. */

export interface Play {
  id: string;
  /** when it happened, by ESPN's clock; null when ESPN gives none */
  at: number | null;
  isScoring: boolean;
  homeScore: number;
  awayScore: number;
  text: string;
}

interface RawPlay {
  id?: string;
  wallclock?: string;
  scoringPlay?: boolean;
  homeScore?: number;
  awayScore?: number;
  text?: string;
}
interface RawDrive {
  plays?: RawPlay[];
}
interface RawSummary {
  header?: unknown;
  plays?: RawPlay[];
  drives?: {previous?: RawDrive[]; current?: RawDrive};
}

/** basketball and baseball list plays; football groups them into drives. An unstarted game has none. */
export function parsePlays(json: unknown): Play[] {
  const summary = json as RawSummary | null;
  if (!summary?.header) throw new Error('ESPN summary: no header');
  const drives = [...(summary.drives?.previous ?? []), ...(summary.drives?.current ? [summary.drives.current] : [])];
  const plays = summary.plays ?? drives.flatMap((drive) => drive.plays ?? []);
  const byId = new Map<string, Play>();
  for (const play of plays) {
    if (!play.id) continue;
    const at = Date.parse(play.wallclock ?? '');
    byId.set(play.id, {
      id: play.id,
      at: Number.isNaN(at) ? null : at,
      isScoring: play.scoringPlay === true,
      homeScore: play.homeScore ?? 0,
      awayScore: play.awayScore ?? 0,
      text: play.text ?? '',
    });
  }
  return [...byId.values()];
}
