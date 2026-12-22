/* A picture made of flaps: one color index a flap, painted top down on a grid and handed to the wall (scenes/flapWall.ts)
   bottom row first. Free of three.js, so the picture to share and the still wall draw the same ones. */
import {cssColor} from '../../scenes/colors.ts';

/** as many columns as the wall has */
export const GRID_COLUMNS = 52;
/** what each flap shows, by its place in the wall's colors */
export const INK = {none: 0, canary: 1, white: 2, warm: 3, blue: 4} as const;
export type Ink = (typeof INK)[keyof typeof INK];
export const INK_TOKENS = ['--color-flap', '--color-accent', '--color-text', '--color-warm', '--color-chip-25'];

const SAMPLES = 6;
/** share of a flap a letter must cover to turn it */
const COVERED = 0.46;
const TAIL_ROWS = 3;

export interface FlapGrid {
  rows: number;
  set(column: number, row: number, ink: Ink): void;
  box(column: number, row: number, width: number, height: number, ink: Ink): void;
  /** rows of text, `#` where there is ink */
  sprite(column: number, row: number, art: readonly string[], ink: Ink): void;
  /** set as large as fits in `width` by `height`, centered on `middle`; returns its real width */
  words(text: string, place: {middle: number; top: number; width: number; height: number}, ink: Ink): number;
  /** one index a flap, the bottom row first */
  picture(): Uint8Array;
}

export const fontsForFlaps = () => document.fonts.load(`900 40px ${cssColor('--font-family-display')}`, '0');

export function createFlapGrid(rows: number): FlapGrid {
  const cells = new Uint8Array(rows * GRID_COLUMNS);
  const grid: FlapGrid = {
    rows,
    set(column, row, ink) {
      if (column >= 0 && column < GRID_COLUMNS && row >= 0 && row < rows) cells[row * GRID_COLUMNS + column] = ink;
    },
    box(column, row, width, height, ink) {
      for (let y = row; y < row + height; y++) for (let x = column; x < column + width; x++) grid.set(x, y, ink);
    },
    sprite(column, row, art, ink) {
      art.forEach((line, y) => [...line].forEach((mark, x) => mark === '#' && grid.set(column + x, row + y, ink)));
    },
    words(text, {middle, top, width, height}, ink) {
      const canvas = document.createElement('canvas');
      canvas.width = GRID_COLUMNS * SAMPLES;
      // and room for the tail of a comma under the line
      const tall = height + TAIL_ROWS;
      canvas.height = tall * SAMPLES;
      const context = canvas.getContext('2d', {willReadFrequently: true})!;
      context.font = `900 200px ${cssColor('--font-family-display')}`;
      // figures as tall as the line
      const {width: natural} = context.measureText(text);
      const {actualBoundingBoxAscent: ascent} = context.measureText('0');
      // letters read on flaps a little narrower than they are drawn, never wider
      const drawn = Math.min(width, (natural / ascent) * height * 0.92);
      context.scale((drawn * SAMPLES) / natural, (height * SAMPLES) / ascent);
      context.fillText(text, 0, ascent);
      const {data} = context.getImageData(0, 0, canvas.width, canvas.height);
      const left = Math.round(middle - drawn / 2);
      for (let y = 0; y < tall; y++)
        for (let x = 0; x < Math.ceil(drawn); x++) {
          let covered = 0;
          for (let sampleY = 0; sampleY < SAMPLES; sampleY++)
            for (let sampleX = 0; sampleX < SAMPLES; sampleX++)
              covered += data[((y * SAMPLES + sampleY) * canvas.width + x * SAMPLES + sampleX) * 4 + 3];
          if (covered / 255 / SAMPLES ** 2 > COVERED) grid.set(left + x, top + y, ink);
        }
      return drawn;
    },
    picture() {
      const picture = new Uint8Array(cells.length);
      for (let row = 0; row < rows; row++)
        picture.set(cells.subarray(row * GRID_COLUMNS, (row + 1) * GRID_COLUMNS), (rows - 1 - row) * GRID_COLUMNS);
      return picture;
    },
  };
  return grid;
}
