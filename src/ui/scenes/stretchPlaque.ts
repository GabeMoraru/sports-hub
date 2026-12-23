/* One runner on the home stretch, drawn into the two batches: its shadow, rail and lamps on the ground, the plaque with
   its place and name, and its number at the end of the lane. */
import type {Ink, StretchAtlas} from './stretchAtlas.ts';
import type {createPlaques, InkBatch, Pose, Rgb} from './stretchBatch.ts';
import type {Finish} from './stretchFinish.ts';
import type {StretchRunner, StretchValues} from './stretch.ts';
import type {RunnerBody} from './stretchRunners.ts';
import type {StretchView} from './stretchView.ts';

export interface RunnerSizes {
  /** half the lane, in units */
  half: number;
  /** a plaque's height, its type, and the most room for a name */
  plaque: number;
  type: number;
  mostName: number;
  /** where a plaque's right edge may be */
  left: number;
  right: number;
}
export type RunnerInks = Record<
  'flap' | 'flapEdge' | 'mine' | 'ink' | 'ivory' | 'muted' | 'lamp' | 'gain' | 'risk' | 'line' | 'shadow',
  Rgb
>;

const THICKNESS = 11;
/** how far a plaque leans back toward the camera, as a share of facing it */
const LEAN = 0.62;
/** my row, waiting at the edge, lies on a shelf over the rows it covers: this far above the ground */
const HELD_LIFT = 40;
const LAMP_GAP = 8.4;
/** units of type to a figure's box */
const NOTE_SHARE = 0.68;

/** how wide a plaque is, and its name on it: a long one is set smaller */
export function plaqueWidths({plaque, type, mostName}: RunnerSizes, name: Ink, lineBox: number) {
  const nameHeight = type * lineBox;
  const nameWidth = Math.min(mostName, name.ratio * nameHeight);
  return {nameHeight, nameWidth, nameScale: nameWidth / (name.ratio * nameHeight), width: nameWidth + plaque * 1.7};
}

interface Drawn {
  runner: StretchRunner;
  body: RunnerBody;
  noseX: number;
  settledX: number;
  name: Ink;
  values: StretchValues;
  size: RunnerSizes;
  view: StretchView;
  plaques: ReturnType<typeof createPlaques>;
  ink: InkBatch;
  atlas: StretchAtlas;
  inks: RunnerInks;
  /** 0 to 1 while a pulse runs along the lamps, more once it has */
  pulse: number;
  fade: number;
  finish: Finish | null;
  lineBox: number;
}

export function drawRunner(drawn: Drawn) {
  const {runner, body, values, size, view, inks, atlas, ink, fade, finish} = drawn;
  const {rowHeight, top, bottom, scroll} = values;
  const laneY = top + (body.laneNow + 0.5) * rowHeight - scroll;
  // mine never leaves the screen: past the edge it waits there, held up
  const y = runner.isMe ? Math.max(top + rowHeight / 2, Math.min(bottom - rowHeight / 2, laneY)) : laneY;
  const isHeld = Math.abs(y - laneY) > 1;
  if (!finish && (y < top - rowHeight || y > bottom + rowHeight)) return;

  const {nameHeight, nameWidth, nameScale, width} = plaqueWidths(size, drawn.name, drawn.lineBox);
  const placeWidth = size.plaque * 1.08;
  const jump = Math.sin(Math.PI * body.hop) * (body.isOvertaking ? 1 : -0.12);
  const lift = size.plaque * (0.62 + Math.max(-0.1, jump) * 1.7) + (isHeld ? HELD_LIFT + 14 : 0);
  const facing = -view.pitch;
  const flat: Pose = {x: 0, y: 0, z: 0, angle: facing, scale: 1, skew: 0};
  const groundPose = (x: number, atY: number, closer: number): Pose => {
    const [px, py, pz] = view.pointAt(x, atY, closer + (isHeld ? HELD_LIFT : 0));
    return {...flat, x: px, y: py, z: pz};
  };

  if (isHeld) {
    const shelf = groundPose(0, y, -2);
    ink.add(shelf, [0, 0, 0], atlas.shapes.solid, size.half * 2.6, rowHeight * 1.04, inks.flapEdge, fade);
  }
  const lampY = y + rowHeight * 0.37;
  const middleY = y - rowHeight * 0.07;
  drawLane(drawn, {groundPose, lampY, y, isHeld});

  const middleX = drawn.noseX - width / 2;
  // the shadow stays on the ground: the higher the plaque, the farther and softer
  const shadow = groundPose(middleX + 5 + jump * 16, middleY + size.plaque * 0.3 + jump * 12, 1);
  ink.add(
    shadow,
    [0, 0, 0],
    atlas.shapes.shadow,
    width * (1.22 + jump * 0.2),
    size.plaque * (1.7 + jump * 0.5),
    inks.shadow,
    (0.85 - Math.max(0, jump) * 0.4) * fade,
  );

  const [x, height, z] = view.pointAt(middleX, middleY, lift);
  const lean = Math.max(-0.42, Math.min(0.42, body.speed * 0.0016));
  let pose: Pose = {x, y: height, z, angle: facing * LEAN, scale: 1 + Math.max(0, jump) * 0.05, skew: lean};
  if (finish) pose = winnersPose(drawn, pose, width);
  const thickness = THICKNESS * Math.min(1.4, size.plaque / 26);
  drawn.plaques.add(
    pose,
    [width, size.plaque, thickness],
    runner.isMe ? inks.mine : inks.flap,
    finish ? 0.02 : body.glow * (runner.isMe ? 0.3 : 0.9),
  );
  const front = thickness / 2 + 0.7;
  const isBehind = Math.cos(pose.angle - facing) < 0;
  const faded = finish ? 1 : fade;
  if (!isBehind) {
    const text = runner.isMe ? inks.ink : inks.ivory;
    const left = -width / 2;
    // the seam between the place and the name
    ink.add(
      pose,
      [left + placeWidth, 0, front - 0.2],
      atlas.shapes.solid,
      1.4,
      size.plaque * 0.74,
      runner.isMe ? inks.ink : inks.line,
      runner.isMe ? 0.35 : faded,
    );
    const placeType = nameHeight * (runner.place.length > 2 ? 0.8 : 1.06);
    ink.figures(pose, [left + placeWidth / 2, 0, front], runner.place, placeType, text, {
      isCentered: true,
      alpha: faded,
    });
    ink.add(
      pose,
      [left + placeWidth + size.plaque * 0.28 + nameWidth / 2, 0, front],
      drawn.name,
      nameWidth,
      nameHeight * nameScale,
      text,
      faded,
    );
  }
  if (finish) {
    finish.ring(ink, atlas, pose, width, size.plaque, inks.lamp, inks.line);
    return;
  }
  // its two lines stand upright: high enough that the ground never cuts the lower one, however large the type
  const clearOfGround = (figureType(size) * drawn.lineBox * 0.8) / Math.tan(view.pitch);
  drawFigure(drawn, groundPose(size.half, y - rowHeight * 0.02, Math.max(16, clearOfGround)));
}

/** from its lane to the middle of the screen, twice about its long axis on the way */
function winnersPose({values, view, size, finish}: Drawn, from: Pose, width: number): Pose {
  const {rise, joltNow} = finish!.state;
  const grown = Math.min(2.1, (size.half * 2 - 84) / width);
  const closer = 150;
  const [x, y, z] = view.pointAt(0, values.winnerY, closer);
  const [pileX, pileY, pileZ] = view.pointAt(
    0,
    values.winnerY + size.plaque * grown * 0.5 + 84 * Math.min(1, (values.bottom - values.top) / 340),
    closer * 0.6,
  );
  finish!.place([pileX, pileY, pileZ], view.pitch, Math.min(1, (values.bottom - values.top) / 340));
  const to = (a: number, b: number) => a + (b - a) * rise;
  return {
    x: to(from.x, x),
    y: to(from.y, y) + Math.sin(Math.PI * rise) * 90 + joltNow * 3,
    z: to(from.z, z),
    angle: to(from.angle, -view.pitch - Math.PI * 4),
    scale: to(1, grown / view.scaleAt(values.winnerY)),
    skew: from.skew * (1 - rise),
  };
}

interface Lane {
  groundPose: (x: number, y: number, closer: number) => Pose;
  lampY: number;
  y: number;
  isHeld: boolean;
}
/** the groove under the lane, the rail to what is settled, and the lamps from there to the plaque */
function drawLane({runner, noseX, settledX, values, size, ink, atlas, inks, pulse, fade}: Drawn, lane: Lane) {
  const {groundPose, lampY, y, isHeld} = lane;
  const {shapes} = atlas;
  if (!isHeld)
    ink.add(
      groundPose(0, y + values.rowHeight / 2, 0.6),
      [0, 0, 0],
      shapes.solid,
      size.half * 2.4,
      1.2,
      inks.shadow,
      0.75 * fade,
    );
  const railLength = settledX + size.half;
  ink.add(
    groundPose(settledX - railLength / 2, lampY, 1.2),
    [0, 0, 0],
    shapes.solid,
    railLength,
    2.6,
    inks.muted,
    0.62 * fade,
  );
  // a post where the settled chips end
  ink.add(groundPose(settledX, lampY, 1.6), [0, 0, 0], shapes.solid, 2.4, 9, inks.ivory, fade);

  const distance = noseX - settledX;
  const isGain = distance > 0;
  const count = Math.min(60, Math.floor((Math.abs(distance) - 3) / LAMP_GAP));
  for (let index = 0; index < count; index++) {
    const along = (index + 0.9) * LAMP_GAP;
    const isPulsed = pulse < 1 && Math.abs(pulse * (count + 4) - 2 - index) < 1.6;
    ink.add(
      groundPose(settledX + along * Math.sign(distance), lampY, 1.8),
      [0, 0, 0],
      isGain ? shapes.lamp : shapes.ring,
      isPulsed ? 9 : 6.8,
      isPulsed ? 9 : 6.8,
      isGain ? inks.lamp : inks.risk,
      (isGain ? 1 : 0.95) * fade,
    );
  }
  void runner;
}

const signed = (chips: number) => (chips > 0 ? '+' : '') + chips.toLocaleString('en-US');
const figureType = ({type}: RunnerSizes) => Math.min(type * 1.06, 26);
/** the profit if it ended now, and under it what the open bets put in or take out of it */
function drawFigure({runner, body, size, ink, atlas, inks, fade, lineBox}: Drawn, pose: Pose) {
  const type = figureType(size) * lineBox;
  const shown = Math.round(body.figureNow);
  const text = signed(shown);
  // seven figures still end where the others do
  const fitted = type * Math.min(1, 6.4 / text.length);
  ink.figures(pose, [0, type * 0.32, 0], text, fitted, inks.ivory, {isRight: true, alpha: fade});
  const note = type * NOTE_SHARE;
  const lineY = -type * 0.44;
  if (runner.note === 'swing') {
    const change = shown - runner.settled;
    const isUp = change >= 0;
    const color = isUp ? inks.gain : inks.risk;
    // said to be live, on every line that is
    const live = atlas.words.get('live')!;
    const liveWidth = live.ratio * note;
    ink.add(pose, [-liveWidth / 2, lineY, 0], live, liveWidth, note, inks.muted, fade);
    const end = -liveWidth - note * 0.24;
    const wide = ink.figures(pose, [end, lineY, 0], Math.abs(change).toLocaleString('en-US'), note, color, {
      isRight: true,
      alpha: fade,
    });
    ink.add(
      pose,
      [end - wide - note * 0.36, lineY, 0],
      isUp ? atlas.shapes.up : atlas.shapes.down,
      note * 0.48,
      note * 0.48,
      color,
      fade,
    );
    return;
  }
  const word = atlas.words.get(runner.note)!;
  ink.add(pose, [(-word.ratio * note) / 2, lineY, 0], word, word.ratio * note, note, inks.muted, fade);
}
