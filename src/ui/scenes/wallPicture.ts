/* Words set in flaps: type drawn large on a canvas, then read back one flap at a time. */
import {cssColor} from './colors.ts';
import {WALL_COLUMNS} from './flapWall.ts';

interface Line {
  text: string;
  /** in flaps */
  height: number;
  width: number;
  weight: number;
  color: number;
}
const CANARY = 1;
const WHITE = 2;
const GAP = 3;
const SAMPLES = 8;
/** a plain space closes up when type is set this few flaps wide */
const EN_SPACE = '\u2002';

/** three lines where the wall is tall enough, else two */
function linesFor(amount: string, rowsFree: number): Line[] {
  const amountLine = (height: number) => ({
    text: amount,
    height,
    width: Math.min(44, Math.round(amount.length * height * 0.8)),
    weight: 700,
    color: WHITE,
  });
  if (rowsFree >= 44) {
    const scale = Math.min(1.2, (rowsFree - 2 * GAP) / 40);
    const height = Math.round(15 * scale);
    return [
      {text: 'ALL', height, width: Math.min(46, Math.round(38 * scale)), weight: 900, color: CANARY},
      {text: 'IN', height, width: Math.min(46, Math.round(24 * scale)), weight: 900, color: CANARY},
      amountLine(Math.round(10 * scale)),
    ];
  }
  const height = Math.max(8, Math.min(13, Math.floor((rowsFree - GAP) * 0.55)));
  return [{text: 'ALL IN', height, width: 46, weight: 900, color: CANARY}, amountLine(Math.max(7, height - 2))];
}

/** a picture for `rows` of flaps, the bottom row first, with the words centered between `lowest` and `highest` */
export const wordsPicture = (chips: number, rows: number, lowest: number, highest: number) =>
  setInFlaps(linesFor(chips.toLocaleString('en-US'), highest - lowest), rows, lowest, highest);

/** the same for a big win's two lines: what makes it one, and under it how it went */
export function eventPicture([headline, under]: [string, string], rows: number, lowest: number, highest: number) {
  const free = highest - lowest;
  const height = Math.max(8, Math.min(20, Math.round((free - GAP) * 0.4)));
  const underHeight = Math.max(6, Math.round(height * 0.66));
  const widthOf = (text: string, tall: number, share: number) => Math.min(46, Math.round(text.length * tall * share));
  return setInFlaps(
    [
      {
        text: headline.replaceAll(' ', EN_SPACE),
        height,
        width: widthOf(headline, height, 0.62),
        weight: 900,
        color: CANARY,
      },
      {text: under, height: underHeight, width: widthOf(under, underHeight, 0.72), weight: 750, color: WHITE},
    ],
    rows,
    lowest,
    highest,
  );
}

function setInFlaps(lines: Line[], rows: number, lowest: number, highest: number): Uint8Array {
  const canvas = document.createElement('canvas');
  canvas.width = WALL_COLUMNS * SAMPLES;
  canvas.height = rows * SAMPLES;
  const context = canvas.getContext('2d', {willReadFrequently: true})!;
  const picture = new Uint8Array(rows * WALL_COLUMNS);
  const total = lines.reduce((sum, line) => sum + line.height, GAP * (lines.length - 1));
  // rows count from the top on the canvas
  let baseline = rows - highest + Math.max(0, Math.floor((highest - lowest - total) / 2));
  for (const line of lines) {
    baseline += line.height;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.font = `${line.weight} 200px ${cssColor('--font-family-display')}`;
    context.textAlign = 'center';
    const {
      actualBoundingBoxAscent: ascent,
      actualBoundingBoxLeft: left,
      actualBoundingBoxRight: right,
    } = context.measureText(line.text);
    context.save();
    context.translate(canvas.width / 2, baseline * SAMPLES);
    context.scale((line.width * SAMPLES) / (left + right), (line.height * SAMPLES) / ascent);
    context.fillText(line.text, (left - right) / 2, 0);
    context.restore();
    baseline += GAP;
    const {data} = context.getImageData(0, 0, canvas.width, canvas.height);
    for (let row = 0; row < rows; row++)
      for (let column = 0; column < WALL_COLUMNS; column++) {
        let ink = 0;
        for (let y = 1; y < SAMPLES; y += 2)
          for (let x = 1; x < SAMPLES; x += 2)
            ink += data[((row * SAMPLES + y) * canvas.width + column * SAMPLES + x) * 4 + 3];
        if (ink / 16 > 118) picture[(rows - 1 - row) * WALL_COLUMNS + column] = line.color;
      }
  }
  return picture;
}
