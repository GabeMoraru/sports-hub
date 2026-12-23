/* What is printed on the slips of the turnover: one texture with every front and both backs, drawn once. Mine are canary,
   everyone else's plain stock. Whatever is drawn here is drawn at the size it will be seen at. */
import {CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace} from 'three';
import {NAME_LINE, type Print} from '../parts/turnover/arrange.ts';
import {cssColor} from './colors.ts';

export interface PrintedSlip {
  key: string;
  /** `none`: nothing at all, for a shadow by itself */
  print: Print | 'place' | 'back' | 'none';
  isMine: boolean;
  /** by print: the stake, and whose; name, stake and pick; or place, name and profit */
  words: readonly string[];
  /** CSS px */
  width: number;
  height: number;
}
/** where one is in the texture: left, bottom, width, height, 0 to 1 */
export type PrintAt = readonly [number, number, number, number];

const SHEET_WIDTH = 2048;
/** iPhones draw no larger canvas side than this reliably */
const MOST_HEIGHT = 4096;
const GAP = 4;

/** shelves of boxes, tallest first; `scale` comes down until everything fits */
function layOut(slips: readonly PrintedSlip[], pixelRatio: number) {
  for (let scale = pixelRatio; ; scale *= 0.85) {
    const boxes = new Map<string, {x: number; y: number; width: number; height: number}>();
    let [x, y, shelf] = [GAP, GAP, 0];
    for (const {key, width, height} of [...slips].sort((a, b) => b.height - a.height)) {
      const box = {width: Math.ceil(width * scale), height: Math.ceil(height * scale)};
      if (x + box.width + GAP > SHEET_WIDTH) [x, y, shelf] = [GAP, y + shelf + GAP, 0];
      boxes.set(key, {x, y, ...box});
      x += box.width + GAP;
      shelf = Math.max(shelf, box.height);
    }
    if (y + shelf + GAP <= MOST_HEIGHT) return {boxes, scale, height: y + shelf + GAP};
  }
}

export async function printSlips(slips: readonly PrintedSlip[], pixelRatio: number) {
  const family = cssColor('--font-family-display');
  const fontOf = (weight: number, size: number) => `${weight} semi-condensed ${size}px ${family}`;
  await document.fonts.load(fontOf(800, 40), '0Az').catch(() => []);
  const {boxes, scale, height: sheetHeight} = layOut(slips, pixelRatio);
  const canvas = document.createElement('canvas');
  canvas.width = SHEET_WIDTH;
  canvas.height = sheetHeight;
  const context = canvas.getContext('2d')!;
  context.textBaseline = 'middle';

  /** set as large as asked, or smaller until it fits `most` */
  function write(
    text: string,
    x: number,
    y: number,
    size: number,
    weight: number,
    most: number,
    align: CanvasTextAlign,
  ) {
    context.font = fontOf(weight, size);
    const natural = context.measureText(text).width;
    if (natural > most) context.font = fontOf(weight, (size * most) / natural);
    context.textAlign = align;
    context.fillText(text, x, y);
    return Math.min(natural, most);
  }
  /** the fine wave a ticket machine prints under everything; close-set on the back, so nothing shows through */
  function waves(width: number, height: number, color: string, length: number, apart: number) {
    context.strokeStyle = color;
    context.lineWidth = apart * 0.12;
    context.beginPath();
    for (let y = apart / 2; y < height + apart; y += apart)
      for (const way of [1, -1]) {
        context.moveTo(0, y);
        for (let x = 0; x < width; x += length)
          context.bezierCurveTo(
            x + length * 0.36,
            y - way * apart * 0.9,
            x + length * 0.64,
            y + way * apart * 0.9,
            x + length,
            y,
          );
      }
    context.stroke();
  }
  const ink = cssColor('--color-paper-ink');

  for (const {key, print, isMine, words} of slips) {
    if (print === 'none') continue;
    const {x, y, width, height} = boxes.get(key)!;
    context.save();
    context.beginPath();
    // a hair over its edge, so no mipmap brings the gap in
    context.rect(x - GAP / 2, y - GAP / 2, width + GAP, height + GAP);
    context.clip();
    context.translate(x, y);
    const [stock, wave] =
      print === 'back'
        ? isMine
          ? ['--color-paper-wave', '--color-paper']
          : ['--color-paper-plain-wave', '--color-paper-plain']
        : isMine
          ? ['--color-paper', '--color-paper-wave']
          : ['--color-paper-plain', '--color-paper-plain-wave'];
    context.fillStyle = cssColor(stock);
    context.fillRect(-GAP, -GAP, width + GAP * 2, height + GAP * 2);
    const unit = print === 'place' ? height * 1.6 : width;
    waves(width, height, cssColor(wave), unit * 0.15, unit * (print === 'back' ? 0.035 : 0.055));
    context.fillStyle = ink;
    const edge = unit * 0.065;
    if (print === 'stake') {
      write(words[0], width / 2, height * 0.215, height * 0.36, 850, width * 0.86, 'center');
      if (words[1]) write(words[1], width / 2, height * 0.7, height * 0.24, 700, width * 0.88, 'center');
      else {
        context.globalAlpha = 0.5;
        context.fillRect(edge, height * 0.56, width - edge * 2, height * 0.035);
        context.fillRect(edge, height * 0.72, (width - edge * 2) * 0.6, height * 0.035);
      }
    } else if (print === 'place') {
      const middle = height * 0.53;
      const [place, name, profit] = words;
      write(place, height * 0.72, middle, height * 0.52, 850, height * 0.9, 'center');
      const taken = write(profit, width - height * 0.4, middle, height * 0.44, 750, width * 0.32, 'right');
      write(name, height * 1.35, middle, height * 0.42, 700, width - height * 2.05 - taken, 'left');
    } else if (print !== 'back') {
      const line = height * NAME_LINE;
      const [name, stake, pick] = words;
      const middle = line * 0.6;
      const size = line * (print === 'large' ? 0.62 : 0.58);
      const taken = stake ? write(stake, width - edge, middle, size * 1.08, 850, width * 0.36, 'right') : 0;
      write(name, edge, middle, size, 700, width - edge * 2.6 - taken, 'left');
      if (pick) {
        context.setLineDash([unit * 0.008, unit * 0.012]);
        context.strokeStyle = ink;
        context.globalAlpha = 0.45;
        context.lineWidth = unit * 0.007;
        context.beginPath();
        context.moveTo(edge, line * 1.08);
        context.lineTo(width - edge, line * 1.08);
        context.stroke();
        context.globalAlpha = 1;
        // a large one lies half under the next
        write(
          pick,
          edge,
          print === 'large' ? height * 0.45 : line + (height - line) * 0.5,
          height * 0.25,
          800,
          width - edge * 2,
          'left',
        );
      }
    }
    context.restore();
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = 4;
  const at = new Map<string, PrintAt>(
    [...boxes].map(([key, {x, y, width, height}]) => [
      key,
      [x / SHEET_WIDTH, 1 - (y + height) / sheetHeight, width / SHEET_WIDTH, height / sheetHeight],
    ]),
  );
  return {texture, scale, at: (key: string) => at.get(key)!, dispose: () => texture.dispose()};
}
