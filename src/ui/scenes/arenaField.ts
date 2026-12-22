/* The arena's floor and how it is framed: a field, a court or a diamond, painted once on a canvas in the teams' colors
   and lying in front of the flap wall. One unit is one flap. The camera stands square to the wall and looks down on the
   floor through a shifted lens, so the flaps stay square however low it stands. */
import type {League} from '../../model/types.ts';
import {mixed} from '../../kit/contrast.ts';
import {BOARD_COLUMNS, CONTENT_ROWS} from './arenaBoard.ts';
import type {ArenaView} from './arenaBoard.ts';
import {cssColor} from './colors.ts';

export const CAMERA_DISTANCE = 100;
/** the floor from the wall to the canvas's lower edge */
const FLOOR_DEPTH = 36;
export const FLOOR_WIDTH = 104;
const PIXELS_PER_UNIT = 14;

export interface Framing {
  /** px per flap */
  scale: number;
  /** flaps up the wall that are in view, and those below the bar over it */
  wallRows: number;
  clearRows: number;
  /** how far below the wall's foot the canvas goes, on the wall's plane */
  below: number;
  cameraHeight: number;
}
/** `topInset`: px of the canvas under the status bar and the screen's bar */
export function frameArena(width: number, height: number, topInset: number): Framing {
  const scale = width / BOARD_COLUMNS;
  const below = Math.max(12, (height - topInset) / scale - CONTENT_ROWS);
  const wallRows = height / scale - below;
  return {
    scale,
    wallRows,
    clearRows: Math.min(wallRows, (height - topInset) / scale - below),
    below,
    cameraHeight: below / (CAMERA_DISTANCE / (CAMERA_DISTANCE - FLOOR_DEPTH) - 1),
  };
}

export type Sport = 'football' | 'basketball' | 'baseball';
export const sportOf = (league: League): Sport =>
  league === 'mlb' ? 'baseball' : league === 'nba' || league === 'ncaab' ? 'basketball' : 'football';

/** the playing surface, in units: half its length, and how far from the wall it starts and ends */
export const SURFACES = {
  football: {half: 30, from: 5, to: 31.7},
  basketball: {half: 27.5, from: 4.5, to: 33.7},
  baseball: {half: 34, from: 0, to: 34},
} as const;
/** each end zone, along the field */
export const END_ZONE_DEPTH = 5;
/** the lane under each hoop: from the baseline, and how far to either side of its middle */
const {half: COURT_HALF, from: COURT_FROM, to: COURT_TO} = SURFACES.basketball;
const FOOT = COURT_HALF / 47;
export const LANE = {half: COURT_HALF, length: 19 * FOOT, width: 16 * FOOT, middle: (COURT_FROM + COURT_TO) / 2};
/** how far first and third stand from the plate, across and up the field */
export const BASE_CORNER = 14 / Math.SQRT2;
/** where each team's end of the floor is, for its light */
export const endOf = (sport: Sport) => (sport === 'baseball' ? {x: 13, z: 20} : {x: 23, z: 18.5});

type Pen = CanvasRenderingContext2D;
function box(pen: Pen, color: string, x: number, z: number, width: number, depth: number) {
  pen.fillStyle = color;
  pen.fillRect(x, z, width, depth);
}

function football(pen: Pen, colors: Paints) {
  const {half, from, to} = SURFACES.football;
  const depth = to - from;
  const yard = half / 60;
  for (let stripe = 0; stripe < 10; stripe++)
    box(pen, stripe % 2 ? colors.turf : colors.turfLight, -half + (10 + stripe * 10) * yard, from, 10 * yard, depth);
  box(pen, colors.away, -half, from, 10 * yard, depth);
  box(pen, colors.home, half - 10 * yard, from, 10 * yard, depth);
  for (let at = 10; at <= 110; at += 5) {
    const isGoal = at === 10 || at === 110;
    const width = isGoal ? 0.42 : 0.17;
    pen.globalAlpha = isGoal ? 1 : at % 10 ? 0.4 : 0.7;
    box(pen, colors.line, -half + at * yard - width / 2, from, width, depth);
  }
  pen.globalAlpha = 0.6;
  for (let at = 11; at < 110; at++)
    for (const row of [0.36, 0.64]) box(pen, colors.line, -half + at * yard - 0.05, from + depth * row, 0.1, 0.45);
  pen.fillStyle = colors.line;
  pen.font = '750 3px Archivo';
  pen.textAlign = 'center';
  for (let at = 20; at <= 100; at += 10)
    pen.fillText(String(at <= 60 ? at - 10 : 110 - at), -half + at * yard, from + depth * 0.93);
  pen.globalAlpha = 1;
  pen.strokeStyle = colors.line;
  pen.lineWidth = 0.5;
  pen.strokeRect(-half, from, half * 2, depth);
}

function basketball(pen: Pen, colors: Paints) {
  const {half, from, to} = SURFACES.basketball;
  const depth = to - from;
  const middle = (from + to) / 2;
  const foot = half / 47;
  for (let plank = 0; plank * 0.9 < depth; plank++)
    box(pen, plank % 2 ? colors.wood : colors.woodLight, -half, from + plank * 0.9, half * 2, 0.92);
  pen.strokeStyle = colors.line;
  pen.lineWidth = 0.32;
  for (const [side, paint] of [
    [-1, colors.away],
    [1, colors.home],
  ] as const) {
    const baseline = side * half;
    const inward = (feet: number) => baseline - side * feet * foot;
    box(pen, paint, Math.min(baseline, inward(19)), middle - 8 * foot, 19 * foot, 16 * foot);
    pen.strokeRect(Math.min(baseline, inward(19)), middle - 8 * foot, 19 * foot, 16 * foot);
    const facing = side < 0 ? 0 : Math.PI;
    pen.beginPath();
    pen.arc(inward(19), middle, 6 * foot, facing - Math.PI / 2, facing + Math.PI / 2);
    pen.stroke();
    pen.beginPath();
    // clockwise on the left, the other way round on the right, so both start from the far corner
    pen.moveTo(baseline, middle - 22 * foot);
    pen.arc(inward(5.25), middle, 23 * foot, facing + side * 1.24, facing - side * 1.24, side > 0);
    pen.lineTo(baseline, middle + 22 * foot);
    pen.stroke();
  }
  // half away, half home: both teams meet at the jump circle
  for (const [paint, start] of [
    [colors.away, Math.PI / 2],
    [colors.home, -Math.PI / 2],
  ] as const) {
    pen.fillStyle = paint;
    pen.beginPath();
    pen.arc(0, middle, 6 * foot, start, start + Math.PI);
    pen.fill();
  }
  pen.beginPath();
  pen.arc(0, middle, 6 * foot, 0, Math.PI * 2);
  pen.moveTo(0, from);
  pen.lineTo(0, to);
  pen.stroke();
  pen.strokeRect(-half, from, half * 2, depth);
}

function baseball(pen: Pen, colors: Paints) {
  const {half, to} = SURFACES.baseball;
  // the mower's stripes fan out from home plate
  const reach = 60;
  for (let stripe = 0; stripe < 12; stripe++) {
    const angle = -Math.PI * 0.75 + (stripe / 12) * (Math.PI / 2);
    pen.fillStyle = stripe % 2 ? colors.turf : colors.turfLight;
    pen.beginPath();
    pen.moveTo(0, to);
    pen.arc(0, to, reach, angle, angle + Math.PI / 24 + 0.004);
    pen.fill();
  }
  // warning track along the wall: the away side, then the home side
  box(pen, colors.away, -FLOOR_WIDTH / 2, 0, FLOOR_WIDTH / 2, 2.4);
  box(pen, colors.home, 0, 0, FLOOR_WIDTH / 2, 2.4);
  const corner = BASE_CORNER;
  const base = corner * Math.SQRT2;
  pen.fillStyle = colors.clay;
  pen.beginPath();
  pen.moveTo(0, to);
  pen.arc(0, to - corner, corner * 1.52, Math.PI * 0.99, Math.PI * 2.01);
  pen.fill();
  pen.save();
  pen.translate(0, to);
  pen.rotate(-Math.PI * 0.75);
  box(pen, colors.turfLight, 1.7, 1.7, base - 3.4, base - 3.4);
  pen.restore();
  pen.fillStyle = colors.clay;
  for (const [z, radius] of [
    [to - corner * 0.94, 1.5],
    [to, 3.1],
  ] as const) {
    pen.beginPath();
    pen.arc(0, z, radius, 0, Math.PI * 2);
    pen.fill();
  }
  pen.strokeStyle = colors.line;
  pen.lineWidth = 0.34;
  pen.beginPath();
  pen.moveTo(-half, 0);
  pen.lineTo(0, to);
  pen.lineTo(half, 0);
  pen.stroke();
  for (const [x, z] of [
    [corner, to - corner],
    [0, to - corner * 2],
    [-corner, to - corner],
    [0, to],
  ]) {
    pen.save();
    pen.translate(x, z);
    pen.rotate(Math.PI / 4);
    box(pen, colors.line, -0.6, -0.6, 1.2, 1.2);
    pen.restore();
  }
}

type Paints = Record<'turf' | 'turfLight' | 'wood' | 'woodLight' | 'clay' | 'line' | 'apron' | 'away' | 'home', string>;
/** night colors: the enamel of the app, never green */
function paintsFor(view: ArenaView): Paints {
  const ground = cssColor('--color-background');
  const line = cssColor('--color-text');
  const warm = cssColor('--color-warm');
  const seam = cssColor('--color-seam');
  // a team in black or near it would leave a hole in the floor
  const paint = (color: string) => mixed(color, line, 0.09);
  return {
    turf: mixed(ground, cssColor('--color-surface-raised'), 0.35),
    turfLight: mixed(ground, cssColor('--color-surface-raised'), 0.85),
    wood: mixed(mixed(ground, warm, 0.36), seam, 0.16),
    woodLight: mixed(mixed(ground, warm, 0.42), seam, 0.12),
    clay: mixed(mixed(ground, warm, 0.42), seam, 0.2),
    line,
    apron: mixed(ground, seam, 0.6),
    away: paint(view.away.color),
    home: paint(view.home.color),
  };
}

/** the floor from the wall (its top edge) to the canvas's foot, FLOOR_WIDTH wide */
export function paintFloor(view: ArenaView): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = FLOOR_WIDTH * PIXELS_PER_UNIT;
  canvas.height = FLOOR_DEPTH * PIXELS_PER_UNIT;
  const pen = canvas.getContext('2d');
  if (!pen) throw new Error('No 2D canvas for the floor');
  pen.scale(PIXELS_PER_UNIT, PIXELS_PER_UNIT);
  pen.translate(FLOOR_WIDTH / 2, 0);
  const paints = paintsFor(view);
  box(pen, paints.apron, -FLOOR_WIDTH / 2, 0, FLOOR_WIDTH, FLOOR_DEPTH);
  ({football, basketball, baseball})[sportOf(view.league)](pen, paints);
  return canvas;
}

export type Point = [x: number, y: number, z: number];
/** what stands on the floor, as thin bars: goalposts, or a hoop at each end */
export function fixturesOf(sport: Sport): {bars: [from: Point, to: Point][]; thickness: number} {
  const bars: [Point, Point][] = [];
  for (const side of [-1, 1]) {
    if (sport === 'football') {
      const {half, from, to} = SURFACES.football;
      const [x, z] = [side * half, (from + to) / 2];
      bars.push([
        [x + side * 1.2, 0, z],
        [x, 3.2, z],
      ]);
      bars.push([
        [x, 3.2, z - 3],
        [x, 3.2, z + 3],
      ]);
      for (const end of [-3, 3])
        bars.push([
          [x, 3.2, z + end],
          [x, 10, z + end],
        ]);
    }
    if (sport === 'basketball') {
      const {half, from, to} = SURFACES.basketball;
      const z = (from + to) / 2;
      const [pole, board, rim] = [side * (half + 1.6), side * (half - 2.3), side * (half - 3.9)];
      bars.push([
        [pole, 0, z],
        [pole, 6.4, z],
      ]);
      bars.push([
        [pole, 6.4, z],
        [board, 7.4, z],
      ]);
      const corners: Point[] = [
        [board, 6, z - 2.2],
        [board, 9, z - 2.2],
        [board, 9, z + 2.2],
        [board, 6, z + 2.2],
      ];
      corners.forEach((corner, index) => bars.push([corner, corners[(index + 1) % 4]]));
      const around = (step: number): Point => [
        rim + Math.cos((step / 10) * Math.PI * 2) * 1.05,
        6.4,
        z + Math.sin((step / 10) * Math.PI * 2) * 1.05,
      ];
      for (let step = 0; step < 10; step++) bars.push([around(step), around(step + 1)]);
    }
  }
  return {bars, thickness: 0.36};
}
