/* The timing of the draw and the verdict, each step in milliseconds after the one before it. */

/** a flap at full speed takes 104 ms a name (FlapCard.svelte) */
const FAST_NAME_MS = 104;
const FAST_NAMES = 7;
export const DRAW = {
  myName: 200,
  beforeTheRun: 350,
  fastNames: FAST_NAMES,
  fastRun: FAST_NAMES * FAST_NAME_MS + 60,
  /** each name stands longer than the last */
  slowingDown: [190, 260, 350, 470],
  lastName: 560,
  /** nobody's name, before the one that stays */
  heldBlank: 580,
  /** the flap is down: the two lock */
  nameLands: 230,
  series: 280,
  rest: 400,
};

export const VERDICT = {
  /** a loss, or level: both at once, and done */
  brief: {mine: 250, theirs: 0, drop: 560, series: 260, rest: 420},
  won: {mine: 350, theirs: 950, drop: 720, series: 480, rest: 620},
  /** the series steps forward: this week put me ahead */
  lead: 520,
};

/** how long the first draw's names run: the lamps under the flaps close in with them */
export const DRAW_RUN_MS =
  DRAW.fastRun + DRAW.slowingDown.reduce((sum, gap) => sum + gap, 0) + DRAW.lastName + DRAW.heldBlank;

/** what the stage shows at one moment; a list has one entry a rival */
export interface Moment {
  isMyNameUp: boolean;
  /** whose name and face the other flaps show; null: blank */
  theirIds: (string | null)[];
  /** blank for a moment, before the name that stays */
  isHeldBlank: boolean[];
  areLocked: boolean[];
  isMyProfitUp: boolean;
  areTheirProfitsUp: boolean[];
  /** the verdict has fallen: whoever lost hangs a notch lower */
  areDecided: boolean[];
  seriesUp: ('blank' | 'before' | 'after')[];
  isLeadShown: boolean;
  isOver: boolean;
}

/** what it opens on, and what it ends on. A verdict's two know each other; a draw begins blank. */
export function startAndEnd(
  rivalIds: string[],
  {isVerdict, isTurned}: {isVerdict: boolean; isTurned: boolean},
): {start: Moment; end: Moment} {
  const all = <Value>(value: Value) => rivalIds.map(() => value);
  return {
    start: {
      isMyNameUp: isVerdict,
      theirIds: isVerdict ? rivalIds : all(null),
      isHeldBlank: all(false),
      areLocked: all(isVerdict),
      isMyProfitUp: false,
      areTheirProfitsUp: all(false),
      areDecided: all(false),
      seriesUp: all(isVerdict ? 'before' : 'blank'),
      isLeadShown: false,
      isOver: false,
    },
    end: {
      isMyNameUp: true,
      theirIds: rivalIds,
      isHeldBlank: all(false),
      areLocked: all(true),
      isMyProfitUp: true,
      areTheirProfitsUp: all(true),
      areDecided: all(true),
      seriesUp: all('after'),
      isLeadShown: isTurned,
      isOver: true,
    },
  };
}

/** a list of a moment with one rival's entry changed */
export const at = <Value>(values: Value[], index: number, value: Value) => values.with(index, value);

/** steps one after another; `moments` says when each comes, counted from the start */
export function planOf() {
  let after = 0;
  const moments: {after: number; run: () => void}[] = [];
  const plan = {
    moments,
    wait(milliseconds: number) {
      after += milliseconds;
      return plan;
    },
    then(milliseconds: number, run: () => void) {
      after += milliseconds;
      moments.push({after, run});
      return plan;
    },
  };
  return plan;
}
