/* Where a play stands on the arena's floor, in its units (arenaField.ts): the ball and the line to gain, or the runners
   on their bases. Shared by the 3D scene (arenaPlay.ts) and the flat drawing, which paints it here. */
import {lineToGain, yardsToGoal} from '../../model/situation.ts';
import type {BaseballSituation, BasketballSituation, FootballSituation} from '../../model/types.ts';
import {litTeamColor} from './arenaBoard.ts';
import type {ArenaView, Side} from './arenaBoard.ts';
import {BASE_CORNER, LANE, SURFACES} from './arenaField.ts';
import type {Point} from './arenaField.ts';
import {cssColor} from './colors.ts';

const {half, from: FIELD_FROM, to: FIELD_TO} = SURFACES.football;
/** the field from its far sideline to its near one, inside the paint */
export const FIELD = {from: FIELD_FROM + 0.3, depth: FIELD_TO - FIELD_FROM - 0.6, middle: (FIELD_FROM + FIELD_TO) / 2};
const UNITS_PER_YARD = half / 60;
/** the home end zone is on the right: yards from the home goal line go left from there */
export const yardX = (yardLine: number) => half - (10 + yardLine) * UNITS_PER_YARD;
/** how high the ball stands over its spot, and its size */
export const BALL = {height: 2.9, length: 3.5, width: 2};

export interface FootballSpot {
  ballX: number;
  gainX: number;
  /** the end zone the offense is going for */
  attacked: Side;
  /** 0 at their own goal line, 1 at the other */
  progress: number;
}
export function footballSpot(situation: FootballSituation): FootballSpot {
  return {
    ballX: yardX(situation.yardLine),
    gainX: yardX(lineToGain(situation)),
    attacked: situation.possession === 'home' ? 'away' : 'home',
    progress: 1 - yardsToGoal(situation) / 100,
  };
}

/** the way round: 0 at the plate, 1 to 3 the bases, 4 home again */
export function basePath(at: number): [x: number, z: number] {
  const {to} = SURFACES.baseball;
  const corners: [number, number][] = [
    [0, to],
    [BASE_CORNER, to - BASE_CORNER],
    [0, to - BASE_CORNER * 2],
    [-BASE_CORNER, to - BASE_CORNER],
    [0, to],
  ];
  const base = Math.min(3, Math.floor(at));
  const [[x, z], [nextX, nextZ]] = [corners[base], corners[base + 1]];
  return [x + (nextX - x) * (at - base), z + (nextZ - z) * (at - base)];
}
/** the batter stands beside the plate, clear of the canvas's edge */
export const BATTER_AT: [x: number, z: number] = [-2.6, SURFACES.baseball.to - 0.9];
export const PAWN = {height: 4, width: 1.7};
export const basesOf = ({onFirst, onSecond, onThird}: BaseballSituation) =>
  [onFirst && 1, onSecond && 2, onThird && 3].filter((base) => base !== false);
/** from the runner in front to the plate, when a hit may bring him in; null when nobody is that far */
export function wayHome(situation: BaseballSituation): number | null {
  return situation.onSecond ? 2 : situation.onThird ? 3 : null;
}

/** the sides that shoot at every foul, and where their lane is */
export const bonusSides = ({isAwayInBonus, isHomeInBonus}: BasketballSituation): Side[] => [
  ...(isAwayInBonus ? (['away'] as const) : []),
  ...(isHomeInBonus ? (['home'] as const) : []),
];
export const laneX = (side: Side) => (side === 'home' ? 1 : -1) * (LANE.half - LANE.length / 2);

/** the color of the side with the ball, or at bat */
export function actingColor(view: ArenaView): string {
  const {situation, batting} = view;
  const side = situation?.kind === 'football' ? situation.possession : batting;
  return side ? litTeamColor(view[side]) : cssColor('--color-text');
}

type Pen = CanvasRenderingContext2D;
/** what lies flat on the floor, for the still */
export function paintSituation(pen: Pen, view: ArenaView) {
  const {situation} = view;
  if (!situation) return;
  const color = actingColor(view);
  const line = cssColor('--color-text');
  pen.save();
  if (situation.kind === 'football') {
    const {ballX, gainX} = footballSpot(situation);
    pen.fillStyle = color;
    pen.globalAlpha = 0.34;
    pen.fillRect(Math.min(ballX, gainX), FIELD.from, Math.abs(gainX - ballX), FIELD.depth);
    pen.globalAlpha = 1;
    pen.fillRect(gainX - 0.35, FIELD.from, 0.7, FIELD.depth);
    pen.fillStyle = line;
    pen.fillRect(ballX - 0.2, FIELD.from, 0.4, FIELD.depth);
  } else if (situation.kind === 'basketball') {
    for (const side of bonusSides(situation)) {
      pen.fillStyle = litTeamColor(view[side]);
      pen.fillRect(laneX(side) - LANE.length / 2, LANE.middle - LANE.width / 2, LANE.length, LANE.width);
    }
  } else {
    pen.strokeStyle = pen.fillStyle = color;
    pen.lineWidth = 1;
    const lead = wayHome(situation);
    if (lead !== null) {
      pen.globalAlpha = 0.6;
      pen.beginPath();
      pen.moveTo(...basePath(lead));
      for (let base = lead + 1; base <= 4; base++) pen.lineTo(...basePath(base));
      pen.stroke();
      pen.globalAlpha = 1;
    }
    for (const base of basesOf(situation)) {
      pen.save();
      pen.translate(...basePath(base));
      pen.rotate(Math.PI / 4);
      pen.fillRect(-1.1, -1.1, 2.2, 2.2);
      pen.restore();
    }
  }
  pen.restore();
}

/** what stands on it, for the still: `project` takes the scene's units to the canvas's */
export function drawStanding(pen: Pen, view: ArenaView, project: (point: Point) => [number, number], scale: number) {
  const {situation} = view;
  if (!situation) return;
  pen.save();
  if (situation.kind === 'football') {
    const [x, y] = project([footballSpot(situation).ballX, BALL.height, FIELD.middle]);
    pen.fillStyle = cssColor('--color-warm');
    pen.beginPath();
    pen.ellipse(x, y, (BALL.length / 2) * scale * 1.2, (BALL.width / 2) * scale * 1.2, 0, 0, Math.PI * 2);
    pen.fill();
  } else if (situation.kind === 'baseball') {
    const spots = [...basesOf(situation).map(basePath), BATTER_AT];
    pen.fillStyle = pen.strokeStyle = actingColor(view);
    pen.lineCap = 'round';
    pen.lineWidth = scale;
    for (const [x, z] of spots) {
      const [foot, head] = [project([x, 0.5, z]), project([x, PAWN.height - 0.8, z])];
      pen.beginPath();
      pen.moveTo(...foot);
      pen.lineTo(...head);
      pen.stroke();
      pen.beginPath();
      pen.arc(...head, scale * 0.95, 0, Math.PI * 2);
      pen.fill();
    }
  }
  pen.restore();
}
