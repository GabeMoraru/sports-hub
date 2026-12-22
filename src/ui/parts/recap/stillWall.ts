/* The flap wall drawn once with a 2D canvas, nothing turning: behind the picture to share, and where there is no WebGL. */
import {cssColor} from '../../scenes/colors.ts';
import {GRID_COLUMNS, INK_TOKENS} from './flapGrid.ts';

/** `picture`: bottom row first (flapGrid.ts), `rows` of it, filling the canvas's `width` from `left`, `top` */
export function drawWall(
  context: CanvasRenderingContext2D,
  picture: Uint8Array,
  {left, top, width, rows}: {left: number; top: number; width: number; rows: number},
) {
  const size = width / GRID_COLUMNS;
  const inks = INK_TOKENS.map(cssColor);
  const seam = cssColor('--color-seam');
  context.fillStyle = seam;
  context.fillRect(left, top, width, rows * size);
  const gap = size * 0.07;
  const half = (size - gap) / 2;
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < GRID_COLUMNS; column++) {
      const ink = picture[(rows - 1 - row) * GRID_COLUMNS + column];
      const [x, y] = [left + column * size + gap / 2, top + row * size + gap / 2];
      // each flap catches the light a little differently, always the same way
      const tone = ((column * 73 + row * 151) % 17) / 17;
      context.fillStyle = inks[ink];
      context.fillRect(x, y, size - gap, half - gap / 4);
      context.fillRect(x, y + half + gap / 4, size - gap, half - gap / 4);
      context.fillStyle = seam;
      context.globalAlpha = 0.05 + tone * 0.09;
      context.fillRect(x, y, size - gap, half);
      context.globalAlpha = 0.17 + tone * 0.09;
      context.fillRect(x, y + half, size - gap, half);
      context.globalAlpha = 1;
    }
}
