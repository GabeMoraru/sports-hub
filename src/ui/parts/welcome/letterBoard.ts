/* The big board: rows of letter flaps, sixteen to a row (the longest username). Every flap turns through the letters
   before the one it stops at, as the drum behind a real one would, and the last one lands with a small bounce. Drawn on
   one 2D canvas, because a hundred turning DOM flaps would not hold 60 fps on a phone; it draws only the flaps that are
   turning and sleeps when none are. LetterBoard.svelte owns the element. */
import {reducedMotion} from '../../../kit/motion.ts';
import {cssColor} from '../../scenes/colors.ts';

export const BOARD_COLUMNS = 16;
export interface BoardLine {
  text: string;
  /** turns to canary: yours */
  isMine?: boolean;
}
export interface LetterBoard {
  /** turns every flap that differs from `lines` (postingMs: how long that takes) */
  post(lines: readonly BoardLine[], options?: {withoutMotion?: boolean}): void;
  /** a new size, or the font arrived: draws everything again as it stands */
  layout(rows: number): void;
  dispose(): void;
}

const DRUM = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz0123456789,';
const TURN_MS = 78;
const LAST_TURN_MS = 120;
const BOUNCE_MS = 130;
/** one row starts after the one above, one flap after its left neighbor: only a few turn at a time */
const ROW_DELAY_MS = 95;
const COLUMN_DELAY_MS = 24;
const MOST_LETTERS_BETWEEN = 4;
const GAP = 2;
/** flap height to width */
const FLAP_SHAPE = 1.62;

interface Face {
  letter: string;
  isMine: boolean;
}
interface Cell {
  shown: Face;
  queue: Face[];
  startsAt: number;
}
const BLANK: Face = {letter: ' ', isMine: false};
const isSame = (a: Face, b: Face) => a.letter === b.letter && a.isMine === b.isMine;

/** how long a full post of `rows` rows takes, to time what follows it */
export const postingMs = (rows: number) =>
  (rows - 1) * ROW_DELAY_MS + BOARD_COLUMNS * COLUMN_DELAY_MS + MOST_LETTERS_BETWEEN * TURN_MS + LAST_TURN_MS;

/** the most whole rows that fit a box */
export function rowsThatFit(width: number, height: number): number {
  const oneRow = boardHeight(width, 1);
  return oneRow ? Math.floor((height + GAP) / (oneRow + GAP)) : 0;
}

/** the board's height at a width: its flaps keep their shape */
export function boardHeight(width: number, rows: number): number {
  const flapWidth = (width - GAP * (BOARD_COLUMNS - 1)) / BOARD_COLUMNS;
  return Math.max(0, Math.round(rows * (flapWidth * FLAP_SHAPE) + (rows - 1) * GAP));
}

/** the letters the drum passes on its way to `to` */
function lettersBefore(to: Face): Face[] {
  const place = Math.max(0, DRUM.indexOf(to.letter));
  const passed = [...DRUM.slice(Math.max(0, place - MOST_LETTERS_BETWEEN), place)];
  // a flap turned to blank only turns once: it is the drum's first
  return passed.map((letter) => ({letter, isMine: false}));
}

export function createLetterBoard(canvas: HTMLCanvasElement, firstRows: number): LetterBoard {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2D canvas for the board');
  const colors = {
    top: cssColor('--color-flap-top'),
    bottom: cssColor('--color-flap'),
    letter: cssColor('--color-text'),
    mineTop: cssColor('--color-flap-picked-top'),
    mineBottom: cssColor('--color-accent'),
    mineLetter: cssColor('--color-on-accent'),
    seam: cssColor('--color-seam'),
    edge: cssColor('--color-flap-edge'),
  };
  const pixelRatio = Math.min(3, Math.max(2, devicePixelRatio));
  const cells: Cell[] = [];
  const faces = new Map<string, HTMLCanvasElement>();
  let rows = firstRows;
  let width = 0;
  let height = 0;
  let frame = 0;

  const flapWidth = () => (width - GAP * pixelRatio * (BOARD_COLUMNS - 1)) / BOARD_COLUMNS;

  /** a whole flap with its letter, drawn once per letter and size */
  function faceOf({letter, isMine}: Face): HTMLCanvasElement {
    const key = letter + isMine;
    const made = faces.get(key);
    if (made) return made;
    const face = document.createElement('canvas');
    face.width = Math.max(1, Math.ceil(flapWidth()));
    face.height = Math.max(1, Math.ceil(height));
    const paint = face.getContext('2d')!;
    const radius = face.width * 0.11;
    paint.beginPath();
    paint.roundRect(0, 0, face.width, face.height, radius);
    paint.clip();
    paint.fillStyle = isMine ? colors.mineTop : colors.top;
    paint.fillRect(0, 0, face.width, face.height / 2);
    paint.fillStyle = isMine ? colors.mineBottom : colors.bottom;
    paint.fillRect(0, face.height / 2, face.width, face.height / 2);
    paint.fillStyle = colors.edge;
    paint.fillRect(0, 0, face.width, pixelRatio);
    if (letter !== ' ') {
      paint.fillStyle = isMine ? colors.mineLetter : colors.letter;
      paint.font = `750 ${Math.round(face.height * 0.7)}px Archivo, sans-serif`;
      paint.textAlign = 'center';
      paint.textBaseline = 'alphabetic';
      // a wide letter (M, W) is narrowed to its flap, the others keep their shape
      const narrowed = Math.min(1, (face.width * 0.86) / paint.measureText(letter).width);
      paint.setTransform(narrowed, 0, 0, 1, face.width / 2, face.height * 0.745);
      paint.fillText(letter, 0, 0);
      paint.setTransform(1, 0, 0, 1, 0, 0);
    }
    faces.set(key, face);
    return face;
  }

  const xOf = (index: number) => (index % BOARD_COLUMNS) * (flapWidth() + GAP * pixelRatio);
  const yOf = (index: number) => Math.floor(index / BOARD_COLUMNS) * (height + GAP * pixelRatio);

  /** one half of a face; `opening` 0-1 is how far it stands open from the hinge, `shade` how dark it is on edge */
  function half(face: Face, isTop: boolean, x: number, y: number, opening = 1, shade = 0) {
    const image = faceOf(face);
    const middle = image.height / 2;
    const tall = middle * opening;
    const top = isTop ? y + middle - tall : y + middle;
    context!.drawImage(image, 0, isTop ? 0 : middle, image.width, middle, x, top, image.width, tall);
    if (shade <= 0) return;
    context!.globalAlpha = shade;
    context!.fillStyle = colors.seam;
    context!.fillRect(x, top, image.width, tall);
    context!.globalAlpha = 1;
  }
  /** the split between the halves: faint across the letter, so it stays easy to read, dark at the pins */
  function hinge(x: number, y: number, isMine: boolean) {
    const pin = flapWidth() * 0.14;
    const top = y + height / 2 - pixelRatio / 2;
    context!.fillStyle = colors.seam;
    context!.globalAlpha = isMine ? 0.16 : 0.4;
    context!.fillRect(x, top, flapWidth(), pixelRatio);
    context!.globalAlpha = 1;
    context!.fillRect(x, top, pin, pixelRatio);
    context!.fillRect(x + flapWidth() - pin, top, pin, pixelRatio);
  }
  function drawCell(index: number, turned: number) {
    const {shown, queue} = cells[index];
    const x = xOf(index);
    const y = yOf(index);
    context!.clearRect(x - 1, y, flapWidth() + 2, height + 1);
    const next = queue[0];
    if (!next || turned <= 0) {
      half(shown, true, x, y);
      half(shown, false, x, y);
    } else if (turned < 1) {
      // the upper half falls to the hinge, speeding up, then the next letter's lower half swings down from it
      const angle = turned * turned * Math.PI;
      half(next, true, x, y);
      half(shown, false, x, y);
      const opening = Math.abs(Math.cos(angle));
      if (angle < Math.PI / 2) half(shown, true, x, y, opening, 0.55 * (1 - opening));
      else half(next, false, x, y, opening, 0.55 * (1 - opening));
    } else {
      // landed: one small bounce off the stop
      const bounce = Math.sin(Math.min(1, turned - 1) * Math.PI) * 0.12;
      half(next, true, x, y);
      half(next, false, x, y, 1 - bounce, bounce);
    }
    hinge(x, y, (next ?? shown).isMine);
  }
  function drawAll() {
    context!.clearRect(0, 0, canvas.width, canvas.height);
    cells.forEach((_, index) => drawCell(index, 0));
  }

  function step(now: number) {
    frame = 0;
    let isTurning = false;
    cells.forEach((cell, index) => {
      if (!cell.queue.length) return;
      isTurning = true;
      for (;;) {
        const elapsed = now - cell.startsAt;
        if (elapsed < 0) return;
        const isLast = cell.queue.length === 1;
        const turnMs = isLast ? LAST_TURN_MS : TURN_MS;
        const spent = turnMs + (isLast ? BOUNCE_MS : 0);
        if (elapsed < spent) {
          const turned = elapsed < turnMs ? elapsed / turnMs : 1 + (elapsed - turnMs) / BOUNCE_MS;
          return drawCell(index, turned);
        }
        cell.shown = cell.queue.shift()!;
        cell.startsAt += spent;
        if (!cell.queue.length) return drawCell(index, 0);
      }
    });
    if (isTurning) frame = requestAnimationFrame(step);
  }

  function layout(nextRows: number) {
    rows = nextRows;
    const cssWidth = canvas.clientWidth;
    if (!cssWidth) return;
    width = Math.round(cssWidth * pixelRatio);
    height = flapWidth() * FLAP_SHAPE;
    canvas.width = width;
    canvas.height = Math.round(rows * height + (rows - 1) * GAP * pixelRatio);
    while (cells.length < rows * BOARD_COLUMNS) cells.push({shown: BLANK, queue: [], startsAt: 0});
    cells.length = rows * BOARD_COLUMNS;
    faces.clear();
    drawAll();
  }

  return {
    layout,
    post(lines, {withoutMotion = false} = {}) {
      const isStill = withoutMotion || reducedMotion.matches || !width;
      const now = performance.now();
      cells.forEach((cell, index) => {
        const row = Math.floor(index / BOARD_COLUMNS);
        const column = index % BOARD_COLUMNS;
        const line = lines[row];
        const to: Face = {letter: line?.text[column] ?? ' ', isMine: !!line?.isMine};
        if (isSame(cell.queue.at(-1) ?? cell.shown, to)) return;
        if (isStill) return void Object.assign(cell, {shown: to, queue: []});
        // a flap caught mid-turn finishes that turn first
        const wasTurning = cell.queue.length > 0 && cell.startsAt <= now;
        cell.queue = [...(wasTurning ? [cell.queue[0]] : []), ...lettersBefore(to), to];
        if (!wasTurning) cell.startsAt = now + row * ROW_DELAY_MS + column * COLUMN_DELAY_MS;
      });
      if (isStill) drawAll();
      else frame ||= requestAnimationFrame(step);
    },
    dispose: () => cancelAnimationFrame(frame),
  };
}
