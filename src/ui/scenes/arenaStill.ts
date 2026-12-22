/* The arena drawn flat, in the same place and the same colors: what shows until the 3D one is ready, and all there is
   without WebGL. Nothing in it moves. */
import {mixed} from '../../kit/contrast.ts';
import {BOARD_COLUMNS, BOARD_ROWS, boardCells, boardColors, cellAt, loadBoardFont} from './arenaBoard.ts';
import type {ArenaView} from './arenaBoard.ts';
import {CAMERA_DISTANCE, fixturesOf, FLOOR_WIDTH, frameArena, paintFloor, sportOf} from './arenaField.ts';
import type {Point} from './arenaField.ts';
import {drawStanding, paintSituation} from './arenaSituation.ts';
import {cssColor} from './colors.ts';

const SLICE = 1;

export async function drawArenaStill(canvas: HTMLCanvasElement, view: ArenaView, topInset: number) {
  await loadBoardFont();
  const pen = canvas.getContext('2d');
  if (!pen) throw new Error('No 2D canvas for the arena');
  const {width, height} = canvas.getBoundingClientRect();
  if (!width || !height) return;
  const pixelRatio = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  pen.scale(pixelRatio, pixelRatio);
  const {scale, wallRows, clearRows, below, cameraHeight} = frameArena(width, height, topInset);
  const foot = wallRows * scale;
  const isDark = view.state === 'postponed' || view.state === 'canceled';

  // the wall
  const seam = cssColor('--color-seam');
  pen.fillStyle = seam;
  pen.fillRect(0, 0, width, height);
  const colors = boardColors(view).map((color) => (isDark ? mixed(color, seam, 0.3) : color));
  const cells = boardCells(view);
  for (let row = 0; row < Math.min(BOARD_ROWS, Math.ceil(wallRows)); row++)
    for (let column = 0; column < BOARD_COLUMNS; column++) {
      const ink = cells[cellAt(column, row)];
      pen.fillStyle = colors[ink];
      // dimmer under the bar, like the 3D wall
      pen.globalAlpha = row > clearRows ? 0.6 : 1;
      const y = foot - (row + 0.975) * scale;
      pen.fillRect((column + 0.035) * scale, y, 0.93 * scale, 0.95 * scale);
      if (ink) {
        pen.fillStyle = seam;
        pen.globalAlpha = 0.22;
        pen.fillRect((column + 0.035) * scale, y + 0.475 * scale, 0.93 * scale, 0.475 * scale);
        pen.globalAlpha = 1;
      }
    }

  // the floor, a slice at a time: each is as wide as it is near
  const floor = paintFloor(view);
  const pixelsPerUnit = floor.width / FLOOR_WIDTH;
  // paintFloor leaves its pen in the floor's own units
  const floorPen = floor.getContext('2d');
  if (floorPen) paintSituation(floorPen, view);
  const depthAt = (y: number) => CAMERA_DISTANCE * (1 - cameraHeight / (cameraHeight + y / scale));
  for (let y = 0; y < below * scale; y += SLICE) {
    const [z, next] = [depthAt(y), depthAt(y + SLICE)];
    const drawnWidth = ((FLOOR_WIDTH * CAMERA_DISTANCE) / (CAMERA_DISTANCE - z)) * scale;
    pen.drawImage(
      floor,
      0,
      z * pixelsPerUnit,
      floor.width,
      Math.max(1, (next - z) * pixelsPerUnit),
      (width - drawnWidth) / 2,
      foot + y,
      drawnWidth,
      SLICE + 0.6,
    );
  }
  // the light falls off toward the corners
  const light = pen.createRadialGradient(width / 2, foot + 40, 20, width / 2, foot + 40, width * 0.62);
  light.addColorStop(0, 'transparent');
  light.addColorStop(1, seam);
  pen.globalAlpha = isDark ? 0.85 : 0.55;
  pen.fillStyle = light;
  pen.fillRect(0, foot, width, height - foot);
  pen.globalAlpha = 1;

  const project = ([x, y, z]: Point): [number, number] => {
    const near = CAMERA_DISTANCE / (CAMERA_DISTANCE - z);
    return [width / 2 + x * near * scale, foot + (cameraHeight * (near - 1) - y * near) * scale];
  };
  const {bars, thickness} = fixturesOf(sportOf(view.league));
  pen.strokeStyle = cssColor('--color-text');
  pen.lineWidth = thickness * scale;
  pen.lineCap = 'square';
  pen.beginPath();
  for (const [from, to] of bars) {
    pen.moveTo(...project(from));
    pen.lineTo(...project(to));
  }
  pen.stroke();
  drawStanding(pen, view, project, scale);
}
