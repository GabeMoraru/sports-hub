/* A panel of small bulbs that spells whole numbers, 5 by 7 to a figure. A filament heats fast and cools slowly, so a
   changing number leaves a short trace of the last one. Drawn on a 2D canvas; LampDigits.svelte owns the element. */
import {reducedMotion} from '../../kit/motion.ts';
import {cssColor} from '../scenes/colors.ts';

export const FIGURE_COLUMNS = 5;
export const FIGURE_ROWS = 7;
/** row by row, 1 where a bulb is lit */
export const FIGURES: Record<string, string> = {
  0: '01110100011000110001100011000101110',
  1: '00100011000010000100001000010001110',
  2: '01110100010000100010001000100011111',
  3: '11111000100010000010000011000101110',
  4: '00010001100101010010111110001000010',
  5: '11111100001111000001000011000101110',
  6: '00110010001000011110100011000101110',
  7: '11111000010001000100010000100001000',
  8: '01110100011000101110100011000101110',
  9: '01110100011000101111000010001001100',
  '+': '00000001000010011111001000010000000',
  '-': '00000000000000011111000000000000000',
};
/** two columns wide: it sits between the figures it parts */
const COMMA = {bulbs: '00000000000110', columns: 2};
const glyphOf = (character: string) =>
  character === ',' ? COMMA : {bulbs: FIGURES[character], columns: FIGURE_COLUMNS};
const COMMAS_FROM = 10_000;
/** a number as the lamps spell it: thousands are parted once there are five figures */
export function lampText(value: number, withPlus = false): string {
  const whole = Math.round(value);
  const figures = Math.abs(whole) >= COMMAS_FROM ? whole.toLocaleString('en-US') : String(whole);
  return (withPlus && whole > 0 ? '+' : '') + figures;
}
export const lampColumnsOf = (text: string) =>
  [...text].reduce((sum, character) => sum + glyphOf(character).columns + 1, -1);
const HEAT_MS = 28;
const COOL_MS = 95;
/** from here up a bulb is big enough to see unlit */
const VISIBLE_BULB_PITCH = 5;
const MAX_FRAME_MS = 50;

/** a filament's red, green, blue and opacity (0-1): orange as it cools, warm white (--color-lamp) at full */
export const lampLight = (lit: number): [red: number, green: number, blue: number, opacity: number] => [
  255,
  Math.round(120 + 120 * lit),
  Math.round(40 + 167 * lit * lit),
  Math.min(1, lit * 1.6),
];

export const lampColumnsFor = (figures: number) => figures * (FIGURE_COLUMNS + 1) - 1;

export interface LampPanel {
  /** null: every lamp off (not known, or not yet) */
  show(value: number | null, options?: {withoutMotion?: boolean}): void;
  dispose(): void;
}

export function createLampPanel(
  canvas: HTMLCanvasElement,
  {columns, pitch, withPlus = false}: {columns: number; pitch: number; withPlus?: boolean},
): LampPanel {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2D canvas for the lamps');
  const pixelRatio = Math.max(2, devicePixelRatio);
  canvas.width = Math.round(columns * pitch * pixelRatio);
  canvas.height = Math.round(FIGURE_ROWS * pitch * pixelRatio);
  const isBig = pitch >= VISIBLE_BULB_PITCH;
  const radius = pitch * (isBig ? 0.4 : 0.5);
  const unlit = cssColor('--color-lamp-off');
  const glint = cssColor('--color-line');
  const heat = new Float32Array(columns * FIGURE_ROWS);
  const target = new Float32Array(columns * FIGURE_ROWS);
  let frame = 0;
  let lastFrameAt = 0;

  function dot(x: number, y: number, size: number, color: string) {
    context!.fillStyle = color;
    context!.beginPath();
    context!.arc(x, y, size, 0, Math.PI * 2);
    context!.fill();
  }
  function draw() {
    context!.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context!.clearRect(0, 0, columns * pitch, FIGURE_ROWS * pitch);
    for (let index = 0; index < heat.length; index++) {
      const x = ((index % columns) + 0.5) * pitch;
      const y = (Math.floor(index / columns) + 0.5) * pitch;
      if (isBig) {
        dot(x, y, radius, unlit);
        dot(x - radius * 0.3, y - radius * 0.35, radius * 0.28, glint);
      }
      const lit = heat[index];
      if (lit <= 0.01) continue;
      const [red, green, blue, opacity] = lampLight(lit);
      dot(x, y, radius * (isBig ? 1.06 : 1), `rgb(${red} ${green} ${blue} / ${opacity})`);
      if (isBig && lit > 0.5) dot(x, y - radius * 0.1, radius * 0.42, `rgb(255 255 255 / ${(lit - 0.5) * 1.5})`);
    }
  }
  function step(now: number) {
    const elapsed = Math.min(MAX_FRAME_MS, now - lastFrameAt);
    lastFrameAt = now;
    let isChanging = false;
    for (let index = 0; index < heat.length; index++) {
      const gap = target[index] - heat[index];
      if (Math.abs(gap) <= 0.01) heat[index] = target[index];
      else {
        isChanging = true;
        heat[index] += gap * (1 - Math.exp(-elapsed / (gap > 0 ? HEAT_MS : COOL_MS)));
      }
    }
    draw();
    frame = isChanging ? requestAnimationFrame(step) : 0;
  }
  return {
    show(value, {withoutMotion = false} = {}) {
      target.fill(0);
      const text = value === null ? '' : lampText(value, withPlus);
      let left = columns - lampColumnsOf(text);
      if (text && left < 0) throw new Error(`${text} needs more than ${columns} columns of lamps`);
      for (const character of text) {
        const {bulbs, columns: width} = glyphOf(character);
        for (let bulb = 0; bulb < bulbs.length; bulb++)
          if (bulbs[bulb] === '1') target[Math.floor(bulb / width) * columns + left + (bulb % width)] = 1;
        left += width + 1;
      }
      if (withoutMotion || reducedMotion.matches) {
        cancelAnimationFrame(frame);
        frame = 0;
        heat.set(target);
        draw();
      } else if (!frame) {
        lastFrameAt = performance.now();
        frame = requestAnimationFrame(step);
      }
    },
    dispose: () => cancelAnimationFrame(frame),
  };
}
