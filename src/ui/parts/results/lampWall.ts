/* The wall of lamps behind a reveal: the whole screen is bulbs, and a win lights them. The stamp sends a ring through
   the wall, the winnings run up in figures made of the same bulbs, and for a big one the sides climb with the count and
   break over the top. One canvas pixel is one bulb: the page scales it up behind an enamel plate with a hole per bulb
   (LampWall.svelte), so a frame costs a few thousand bytes, whatever the phone's resolution. */
import {FIGURE_COLUMNS, FIGURE_ROWS, FIGURES, lampColumnsFor, lampLight} from '../lampPanel.ts';
import type {WinSize} from '../../../model/winSize.ts';

const HEAT_MS = 26;
const COOL_MS = 110;
const MAX_FRAME_MS = 50;
const SHADES = 64;
/** a ring: bulbs per second, how wide it is, and how fast it dies */
const RING_SPEED = 62;
const RING_WIDTH = 3.2;
const RING_LIFE_S = 1.5;
/** the columns of the wall that show beside the ticket */
const SIDE_COLUMNS = 2;
const RINGS: Record<WinSize, {strength: number; count: number; gapMs: number}> = {
  nod: {strength: 0, count: 0, gapMs: 0},
  payday: {strength: 0.6, count: 1, gapMs: 0},
  event: {strength: 0.95, count: 3, gapMs: 170},
};

export interface WallCount {
  /** the count runs up to it from here */
  from?: number;
  value: number;
  /** null: what is riding, not a win yet: only the figures */
  size: WinSize | null;
  /** figures twice the size, where they fit */
  isLarge: boolean;
  durationMs: number;
  /** the bulb row the figures are centered on */
  centerRow: number;
}
interface Ring {
  column: number;
  row: number;
  startsAt: number;
  strength: number;
}

/** The figures as they are lit, a win with its plus sign. Only four figures or more go without it to keep their size: on no
    phone do both fit. */
export function wallFigures(
  {value, size, isLarge}: Pick<WallCount, 'value' | 'size' | 'isLarge'>,
  columns: number,
): {text: string; scale: number} {
  const bare = String(value);
  const withPlus = size ? '+' + bare : bare;
  if (isLarge) {
    if (lampColumnsFor(withPlus.length) * 2 <= columns - SIDE_COLUMNS * 2) return {text: withPlus, scale: 2};
    if ((!size || bare.length > 3) && lampColumnsFor(bare.length) * 2 <= columns) return {text: bare, scale: 2};
  }
  return {text: lampColumnsFor(withPlus.length) <= columns ? withPlus : bare, scale: 1};
}

export function createLampWall(canvas: HTMLCanvasElement, {columns, rows}: {columns: number; rows: number}) {
  canvas.width = columns;
  canvas.height = rows;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2D canvas for the lamp wall');
  const image = context.createImageData(columns, rows);
  const heat = new Float32Array(columns * rows);
  const figures = new Uint8Array(columns * rows);
  const shades = new Uint8ClampedArray((SHADES + 1) * 4);
  for (let shade = 0; shade <= SHADES; shade++) {
    const [red, green, blue, opacity] = lampLight(shade / SHADES);
    shades.set([red, green, blue, opacity * 255], shade * 4);
  }

  let count: (WallCount & {startedAt: number; scale: number; room: number}) | null = null;
  let rings: Ring[] = [];
  let written = '';
  let hasTopped = false;
  let frame = 0;
  let lastFrameAt = 0;

  function writeFigures(text: string) {
    if (!count || text === written) return;
    written = text;
    figures.fill(0);
    const {scale, room, centerRow} = count;
    const width = lampColumnsFor(text.length) * scale;
    // centered for the final number, and right-aligned in that room while it grows
    const left = Math.floor((columns + lampColumnsFor(room) * scale) / 2) - width;
    const top = Math.round(centerRow - (FIGURE_ROWS * scale) / 2);
    [...text].forEach((character, place) => {
      const bulbs = FIGURES[character];
      for (let bulb = 0; bulb < bulbs.length; bulb++) {
        if (bulbs[bulb] !== '1') continue;
        const column = left + (place * (FIGURE_COLUMNS + 1) + (bulb % FIGURE_COLUMNS)) * scale;
        const row = top + Math.floor(bulb / FIGURE_COLUMNS) * scale;
        for (let down = 0; down < scale; down++)
          for (let across = 0; across < scale; across++)
            if (row + down >= 0 && row + down < rows) figures[(row + down) * columns + column + across] = 1;
      }
    });
  }

  /** draws the wall as it is at `now`; false once nothing on it is changing */
  function draw(now: number, isAtOnce = false): boolean {
    const elapsed = isAtOnce ? Infinity : Math.min(MAX_FRAME_MS, now - lastFrameAt);
    lastFrameAt = now;
    let progress = 1;
    let climbedTo = rows;
    if (count) {
      progress = Math.min(1, Math.max(0, (now - count.startedAt) / count.durationMs));
      const eased = 1 - (1 - progress) ** 3;
      const sign = wallFigures(count, columns).text.startsWith('+') ? '+' : '';
      const from = count.from ?? 0;
      writeFigures(sign + Math.round(from + (count.value - from) * eased));
      if (count.size === 'event' && progress < 1) climbedTo = Math.round(rows * (1 - eased));
      if (count.size === 'event' && progress === 1 && !hasTopped) {
        hasTopped = true;
        ring((columns - 1) / 2, count.centerRow, 'event', now);
      }
    }
    rings = rings.filter((one) => now - one.startsAt < RING_LIFE_S * 1000);
    const warming = 1 - Math.exp(-elapsed / HEAT_MS);
    const cooling = 1 - Math.exp(-elapsed / COOL_MS);
    let isChanging = progress < 1 || rings.length > 0;
    for (let row = 0, index = 0; row < rows; row++)
      for (let column = 0; column < columns; column++, index++) {
        let target = figures[index];
        const isSide = column < SIDE_COLUMNS || column >= columns - SIDE_COLUMNS;
        if (isSide && row >= climbedTo) target = 1;
        if (target < 1)
          for (const {column: atColumn, row: atRow, startsAt, strength} of rings) {
            const age = (now - startsAt) / 1000;
            if (age < 0) continue;
            const away = Math.abs(Math.hypot(column - atColumn, row - atRow) - age * RING_SPEED);
            if (away < RING_WIDTH)
              target = Math.max(target, strength * (1 - age / RING_LIFE_S) * (1 - away / RING_WIDTH));
          }
        const gap = target - heat[index];
        if (Math.abs(gap) <= 0.01) heat[index] = target;
        else {
          isChanging = true;
          heat[index] += gap * (gap > 0 ? warming : cooling);
        }
        const shade = Math.round(heat[index] * SHADES) * 4;
        const pixel = index * 4;
        image.data[pixel] = shades[shade];
        image.data[pixel + 1] = shades[shade + 1];
        image.data[pixel + 2] = shades[shade + 2];
        image.data[pixel + 3] = shades[shade + 3];
      }
    context!.putImageData(image, 0, 0);
    return isChanging;
  }
  function step(now: number) {
    frame = draw(now) ? requestAnimationFrame(step) : 0;
  }
  function wake() {
    if (frame) return;
    lastFrameAt = performance.now();
    frame = requestAnimationFrame(step);
  }
  function ring(column: number, row: number, size: WinSize, at = performance.now()) {
    const {strength, count: many, gapMs} = RINGS[size];
    for (let index = 0; index < many; index++)
      rings.push({column, row, startsAt: at + index * gapMs, strength: strength * 0.8 ** index});
    if (many) wake();
  }

  return {
    ring,
    countUp(next: WallCount, {isStill}: {isStill: boolean}) {
      const {text, scale} = wallFigures(next, columns);
      const now = performance.now();
      count = {...next, startedAt: isStill ? -Infinity : now, scale, room: text.length};
      hasTopped = isStill;
      written = '';
      if (isStill) draw(now, true);
      else wake();
    },
    /** the count jumps to its end */
    finish() {
      if (!count) return;
      count.startedAt = -Infinity;
      wake();
    },
    clear() {
      count = null;
      rings = [];
      written = '';
      figures.fill(0);
      wake();
    },
    dispose: () => cancelAnimationFrame(frame),
  };
}
export type LampWallEngine = ReturnType<typeof createLampWall>;
