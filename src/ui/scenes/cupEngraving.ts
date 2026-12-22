/* What is cut into the cup. One canvas, two bands: the front (the season, and the champion's name) and the back (the run
   that won it). Red: how deep, soft at the edges so the shader can light the walls of the cut. Green: when it is cut, 0 to
   1 across the name, so the engraver can work letter by letter; what was there before is 0. */
import {wallLines} from './nameLines.ts';

/** what the words cover: radians each way from the middle of a side, and how far down from the top of the outline */
export const BAND = {halfAngle: 1.02, top: 17, bottom: 84};
/** outline units to one radian at the band: the bowl's radius there */
const RADIUS = 52.6;
const WIDTH = BAND.halfAngle * 2 * RADIUS;
const HEIGHT = BAND.bottom - BAND.top;

export interface CupWords {
  username: string;
  /** "Season 3" */
  season: string;
  /** the back, a line each; none in a season nobody kept */
  run: string[];
}
/** where the tool is when `share` of the name is cut, in outline units from the band's middle, y up */
export interface CutPoint {
  x: number;
  y: number;
}
export interface Engraving {
  canvas: HTMLCanvasElement;
  letters: number;
  tipAt(share: number): CutPoint;
}

interface LetterBox {
  letter: string;
  baseline: number;
  left: number;
  width: number;
  top: number;
  height: number;
}
const font = (size: number, stretch: string, weight = 800) => `${weight} ${stretch} ${size}px Archivo`;

/** The largest size that fits, the wide cut first; long words take the narrow one before they shrink. Sets it and returns
    it: read back from the canvas, a font has lost how wide it is cut. */
function fit(context: CanvasRenderingContext2D, words: string, width: number, size: number, stretches: string[]) {
  for (const stretch of stretches) {
    const cut = font(size, stretch);
    context.font = cut;
    if (context.measureText(words).width <= width) return cut;
  }
  const cut = font((size * width) / context.measureText(words).width, stretches.at(-1)!);
  context.font = cut;
  return cut;
}

export async function loadEngravingFonts() {
  await Promise.all(['expanded', 'normal', 'condensed'].map((stretch) => document.fonts.load(font(40, stretch))));
}

/** `pixelsWide`: across one band. The words are drawn at that size and no larger */
export function drawEngraving({username, season, run}: CupWords, pixelsWide: number): Engraving {
  const scale = pixelsWide / WIDTH;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(pixelsWide);
  canvas.height = Math.round(HEIGHT * 2 * scale);
  const context = canvas.getContext('2d', {willReadFrequently: true});
  if (!context) throw new Error('No 2D canvas for the engraving');
  context.fillStyle = '#000';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.scale(scale, scale);
  context.textAlign = 'center';
  context.textBaseline = 'alphabetic';
  context.fillStyle = '#f00';
  const middle = WIDTH / 2;

  // ---- the front
  const lines = wallLines(username);
  const isTwo = lines.length > 1;
  fit(context, season, 60, 8, ['expanded']);
  context.fillText(season, middle, isTwo ? 11 : 14);
  fit(context, 'Champion', 60, 8, ['expanded']);
  context.fillText('Champion', middle, isTwo ? 62.5 : 57);
  // two rules, as engravers set a name between
  for (const y of isTwo ? [14.4, 54] : [18.5, 48]) {
    context.fillRect(middle - 27, y, 22, 0.55);
    context.fillRect(middle + 5, y, 22, 0.55);
    context.save();
    context.translate(middle, y + 0.27);
    context.rotate(Math.PI / 4);
    context.fillRect(-1.1, -1.1, 2.2, 2.2);
    context.restore();
  }
  const size = isTwo ? 20.5 : 27;
  const longest = lines.toSorted((a, b) => b.length - a.length)[0];
  let nameFont = fit(context, longest, WIDTH - 14, size, ['expanded', 'normal', 'condensed']);
  // both lines in the cut the longer one takes
  const widest = lines.toSorted((a, b) => context.measureText(b).width - context.measureText(a).width)[0];
  if (context.measureText(widest).width > WIDTH - 10) nameFont = fit(context, widest, WIDTH - 14, size, ['condensed']);
  const baselines = isTwo ? [31.6, 50] : [42.6];
  const letterBoxes: LetterBox[] = [];
  lines.forEach((line, index) => {
    const left = middle - context.measureText(line).width / 2;
    context.fillText(line, middle, baselines[index]);
    [...line].forEach((letter, at) => {
      const from = context.measureText(line.slice(0, at)).width;
      const to = context.measureText(line.slice(0, at + 1)).width;
      const height = isTwo ? 18.4 : 27;
      letterBoxes.push({
        letter,
        baseline: baselines[index],
        left: left + from,
        width: to - from,
        top: baselines[index] - height * 0.79,
        height,
      });
    });
  });

  // ---- the back
  if (run.length) {
    const step = Math.min(13, 48 / run.length);
    const top = HEIGHT + HEIGHT / 2 - ((run.length - 1) * step) / 2 + 3;
    run.forEach((line, index) => {
      fit(context, line, WIDTH - 26, index ? 7.6 : 9, ['normal', 'condensed']);
      context.fillText(line, middle, top + index * step);
    });
  }

  const tip = traceTip(context, canvas, letterBoxes, scale);
  soften(context, canvas, Math.max(0.5, scale * 0.17));

  // ---- when: each letter from its left to its right, one after another
  context.font = nameFont;
  // the letter's own shape and a little round it, so a tall letter never tells itself on the line above
  context.globalCompositeOperation = 'lighten';
  context.textAlign = 'left';
  context.lineWidth = 2.4;
  context.lineJoin = 'round';
  letterBoxes.forEach(({letter, baseline, left, width}, index) => {
    const across = context.createLinearGradient(left, 0, left + width, 0);
    const green = (share: number) => `rgb(0 ${Math.round(12 + ((index + share) / letterBoxes.length) * 243)} 0)`;
    across.addColorStop(0, green(0));
    across.addColorStop(1, green(1));
    context.fillStyle = context.strokeStyle = across;
    context.fillText(letter, left, baseline);
    context.strokeText(letter, left, baseline);
  });
  return {canvas, letters: letterBoxes.length, tipAt: tip};
}

/** blurred by drawing it small and back: Safari has no canvas filter */
function soften(context: CanvasRenderingContext2D, canvas: HTMLCanvasElement, radius: number) {
  const small = document.createElement('canvas');
  const shrink = Math.max(1, radius);
  small.width = Math.max(1, Math.round(canvas.width / shrink));
  small.height = Math.max(1, Math.round(canvas.height / shrink));
  const reduced = small.getContext('2d')!;
  reduced.imageSmoothingQuality = 'high';
  reduced.drawImage(canvas, 0, 0, small.width, small.height);
  context.save();
  context.resetTransform();
  context.imageSmoothingQuality = 'high';
  context.globalAlpha = 0.72;
  context.drawImage(small, 0, 0, canvas.width, canvas.height);
  context.restore();
}

/** up and down the strokes as it goes along: the tool is always on metal it is cutting */
function traceTip(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  boxes: readonly LetterBox[],
  scale: number,
): Engraving['tipAt'] {
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  const STEPS_A_LETTER = 14;
  const points: CutPoint[] = [];
  let last = {x: WIDTH / 2, y: HEIGHT / 2};
  for (const {left, width, top, height} of boxes)
    for (let step = 0; step < STEPS_A_LETTER; step++) {
      const x = left + ((step + 0.5) / STEPS_A_LETTER) * width;
      const column = Math.min(canvas.width - 1, Math.max(0, Math.round(x * scale)));
      const cut: number[] = [];
      for (let row = Math.round(top * scale); row < (top + height) * scale; row += 2)
        if (pixels[(row * canvas.width + column) * 4] > 128) cut.push(row);
      if (cut.length) last = {x, y: cut[Math.floor((step % 2 ? 0.82 : 0.18) * (cut.length - 1))] / scale};
      else last = {x, y: last.y};
      points.push(last);
    }
  return (share) => {
    const at = Math.min(points.length - 1.001, Math.max(0, share * points.length));
    const [from, to] = [points[Math.floor(at)], points[Math.ceil(at)] ?? points.at(-1)!];
    const between = at % 1;
    return {
      x: from.x + (to.x - from.x) * between - WIDTH / 2,
      y: HEIGHT / 2 - (from.y + (to.y - from.y) * between),
    };
  };
}

/** a point of the front band on the cup itself: radians round from the front, and up from the cup's middle */
export const onCup = ({x, y}: CutPoint) => ({
  angle: x / RADIUS,
  radius: RADIUS,
  up: 110 - (BAND.top + BAND.bottom) / 2 + y,
});
