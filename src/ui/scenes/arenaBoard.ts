/* What the arena's flap wall says, as one palette number per flap. No three.js here: the 3D wall (arenaWall.ts) and the
   flat drawing (arenaStill.ts) both turn the same flaps. */
import type {GameSituation, GameState, League} from '../../model/types.ts';
import {LETTER_ROWS, textColumns} from './arenaFont.ts';
import {cssColor} from './colors.ts';

export type Side = 'away' | 'home';
export interface ArenaTeam {
  abbreviation: string;
  color: string;
  alternateColor: string;
}
/** only what the game's data says */
export interface ArenaView {
  league: League;
  state: GameState;
  away: ArenaTeam;
  home: ArenaTeam;
  awayScore: number | null;
  homeScore: number | null;
  /** between the abbreviations: "Q3 4:12", "SUN", "FINAL"; `shortLabel` stands in when it doesn't fit */
  label: string;
  shortLabel: string;
  /** in place of the scores: the start time, "POSTPONED" */
  headline: string | null;
  isResting: boolean;
  /** baseball's label says who is at bat */
  batting: Side | null;
  situation: GameSituation | null;
  /** the situation in the room between the scores, two lines: the longest way to write each that fits */
  middle: [upper: string[], lower: string[]] | null;
}
export interface ScoreMoment {
  side: Side;
  points: number;
}

export const BOARD_COLUMNS = 92;
export const BOARD_ROWS = 74;
/** rows the words take, from the wall's foot */
export const CONTENT_ROWS = 35;
const MARGIN = 4;
const SCORE_ROWS = 17;
const SCORE_FOOT = 4;
/** the two lines of `middle`, as tall together as a score */
const MIDDLE_FEET = [SCORE_FOOT + SCORE_ROWS - LETTER_ROWS, SCORE_FOOT];
/** a timeout's dash: football has three, the NBA seven */
const TIMEOUT_COLUMNS = {football: 4, basketball: 2};
const LETTERS_FOOT = SCORE_FOOT + SCORE_ROWS + 3;
const MOST_SCORE_COLUMNS = 38;

/** the flaps' colors, by number */
export const INK = {blank: 0, bone: 1, away: 2, home: 3, muted: 4, ink: 5} as const;
export type Cells = Uint8Array;
const newCells = () => new Uint8Array(BOARD_COLUMNS * BOARD_ROWS);
/** a flap's place in the list, `row` counted up from the wall's foot */
export const cellAt = (column: number, row: number) => (BOARD_ROWS - 1 - row) * BOARD_COLUMNS + column;

type Rgb = [red: number, green: number, blue: number];
const rgbOf = (hex: string): Rgb => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255) as Rgb;
const hexOf = (rgb: Rgb) =>
  '#' +
  rgb
    .map((part) =>
      Math.round(part * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
function luminance(hex: string) {
  const [red, green, blue] = rgbOf(hex).map((part) =>
    part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4,
  );
  return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}
export function mixed(from: string, to: string, share: number): string {
  const [a, b] = [rgbOf(from), rgbOf(to)];
  return hexOf(a.map((part, index) => part + (b[index] - part) * share) as Rgb);
}
const saturation = (hex: string) => Math.max(...rgbOf(hex)) - Math.min(...rgbOf(hex));

/** enough light to read on a black flap */
const READABLE_LUMINANCE = 0.17;
/** a team's color as it reads on black: its own, its second one if that is a color too, else its own made lighter */
export function litTeamColor({color, alternateColor}: ArenaTeam): string {
  if (luminance(color) >= READABLE_LUMINANCE) return color;
  if (luminance(alternateColor) >= READABLE_LUMINANCE && saturation(alternateColor) > 0.35) return alternateColor;
  let lit = color;
  for (let share = 0.1; share < 1 && luminance(lit) < READABLE_LUMINANCE; share += 0.06)
    lit = mixed(color, cssColor('--color-text'), share);
  return lit;
}
export function boardColors(view: ArenaView): string[] {
  return [
    cssColor('--color-flap-top'),
    cssColor('--color-text'),
    litTeamColor(view.away),
    litTeamColor(view.home),
    cssColor('--color-text-muted'),
    cssColor('--color-on-accent'),
  ];
}
const inkOver = (hex: string) => (luminance(hex) > 0.3 ? INK.ink : INK.bone);

function writeLetters(
  cells: Cells,
  text: string,
  foot: number,
  color: number,
  place: 'left' | 'center' | 'right' | {middle: number},
) {
  const columns = textColumns(text);
  const left =
    place === 'left'
      ? MARGIN
      : place === 'right'
        ? BOARD_COLUMNS - MARGIN - columns.length
        : Math.round((place === 'center' ? BOARD_COLUMNS / 2 : place.middle) - columns.length / 2);
  columns.forEach((column, across) =>
    column.forEach((isLit, down) => {
      if (isLit) cells[cellAt(left + across, foot + LETTER_ROWS - 1 - down)] = color;
    }),
  );
}

/** big type: the app's own face, cut down to whole flaps */
const SAMPLES = 8;
const BIG_FONT = '850 200px Archivo';
export const loadBoardFont = () => document.fonts.load(BIG_FONT);
let scratch: CanvasRenderingContext2D | null = null;
/** in the middle, unless it keeps to a `left` or `right` edge; returns how many columns it took */
function writeBig(
  cells: Cells,
  text: string,
  {
    foot,
    rows,
    color,
    mostColumns,
    left,
    right,
  }: {foot: number; rows: number; color: number; mostColumns: number; left?: number; right?: number},
): number {
  scratch ??= document.createElement('canvas').getContext('2d', {willReadFrequently: true});
  if (!scratch) throw new Error('No 2D canvas for the scoreboard');
  const {canvas} = scratch;
  scratch.font = BIG_FONT;
  const measured = scratch.measureText(text);
  const inkWidth = measured.actualBoundingBoxLeft + measured.actualBoundingBoxRight;
  const capHeight = scratch.measureText('0').actualBoundingBoxAscent;
  const columns = Math.min(mostColumns, Math.round((inkWidth / capHeight) * rows));
  canvas.width = columns * SAMPLES;
  canvas.height = rows * SAMPLES;
  scratch.font = BIG_FONT;
  scratch.fillStyle = 'black';
  scratch.scale(canvas.width / inkWidth, canvas.height / capHeight);
  scratch.fillText(text, measured.actualBoundingBoxLeft, capHeight);
  const pixels = scratch.getImageData(0, 0, canvas.width, canvas.height).data;
  const first = left ?? (right === undefined ? Math.round((BOARD_COLUMNS - columns) / 2) : right - columns);
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < columns; column++) {
      let covered = 0;
      for (let y = 1; y < SAMPLES; y += 2)
        for (let x = 1; x < SAMPLES; x += 2)
          covered += pixels[((row * SAMPLES + y) * canvas.width + column * SAMPLES + x) * 4 + 3];
      if (covered / 16 > 120) cells[cellAt(first + column, foot + rows - 1 - row)] = color;
    }
  return columns;
}

/** the down and the spot, or the count and the outs, between two scores that take `taken` columns of their sides */
function writeMiddle(cells: Cells, {middle, situation}: ArenaView, taken: Record<Side, number>) {
  if (!middle || !situation) return;
  const [from, to] = [MARGIN + taken.away + 3, BOARD_COLUMNS - MARGIN - taken.home - 3];
  // the down is the offense's
  const upper = situation.kind === 'football' ? INK[situation.possession] : INK.bone;
  const fitting = middle.map((ways) => ways.find((way) => textColumns(way).length <= to - from));
  fitting.forEach((text, line) => {
    if (!text) return;
    // one line alone stands halfway up
    const foot = fitting[1 - line] ? MIDDLE_FEET[line] : (MIDDLE_FEET[0] + MIDDLE_FEET[1]) / 2;
    writeLetters(cells, text, foot, line ? INK.muted : upper, {middle: (from + to) / 2});
  });
}
/** a dash under the score for every timeout left */
function writeTimeouts(cells: Cells, {situation}: ArenaView) {
  if (!situation || situation.kind === 'baseball') return;
  const [width, gap] = situation.kind === 'football' ? [TIMEOUT_COLUMNS.football, 2] : [TIMEOUT_COLUMNS.basketball, 1];
  const {awayTimeouts = 0, homeTimeouts = 0} = situation;
  for (const [left, side] of [
    [awayTimeouts, 'away'],
    [homeTimeouts, 'home'],
  ] as const)
    for (let timeout = 0; timeout < left; timeout++)
      for (let column = 0; column < width; column++) {
        const inward = MARGIN + timeout * (width + gap) + column;
        cells[cellAt(side === 'away' ? inward : BOARD_COLUMNS - 1 - inward, 2)] = INK[side];
      }
}

/** the scoreboard at rest */
export function boardCells(view: ArenaView): Cells {
  const cells = newCells();
  const {away, home, awayScore, homeScore, state} = view;
  writeLetters(cells, away.abbreviation, LETTERS_FOOT, INK.away, 'left');
  writeLetters(cells, home.abbreviation, LETTERS_FOOT, INK.home, 'right');
  const widest = Math.max(textColumns(away.abbreviation).length, textColumns(home.abbreviation).length);
  const room = BOARD_COLUMNS - 2 * (MARGIN + widest + 2);
  const label = [view.label, view.shortLabel].find((text) => textColumns(text).length <= room) ?? '';
  writeLetters(cells, label, LETTERS_FOOT, INK.muted, 'center');
  if (view.headline !== null) {
    const isLong = view.headline.length > 8;
    writeBig(cells, view.headline, {
      foot: SCORE_FOOT + (isLong ? 2 : 0),
      rows: isLong ? 13 : SCORE_ROWS,
      color: state === 'scheduled' ? INK.bone : INK.muted,
      mostColumns: isLong ? BOARD_COLUMNS - 2 * MARGIN : 76,
    });
    return cells;
  }
  const taken = {away: 0, home: 0};
  for (const [score, other, side] of [
    [awayScore, homeScore, 'away'],
    [homeScore, awayScore, 'home'],
  ] as const) {
    if (score === null) continue;
    const isBeaten = state === 'final' && other !== null && score < other;
    taken[side] = writeBig(cells, String(score), {
      foot: SCORE_FOOT,
      rows: SCORE_ROWS,
      color: isBeaten ? INK.muted : INK.bone,
      mostColumns: MOST_SCORE_COLUMNS,
      ...(side === 'away' ? {left: MARGIN} : {right: BOARD_COLUMNS - MARGIN}),
    });
  }
  writeMiddle(cells, view, taken);
  writeTimeouts(cells, view);
  return cells;
}

/** the whole wall in the scoring team's color: how many, and who */
export function momentCells(view: ArenaView, {side, points}: ScoreMoment, visibleRows: number): Cells {
  const cells = newCells().fill(INK[side]);
  const ink = inkOver(litTeamColor(view[side]));
  const rows = Math.min(28, visibleRows - 14);
  const foot = Math.max(4, Math.round((visibleRows - rows) / 2) - 1);
  writeBig(cells, `+${points}`, {foot, rows, color: ink, mostColumns: 70});
  return cells;
}
