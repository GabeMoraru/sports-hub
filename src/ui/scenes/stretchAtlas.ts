/* The home stretch's one texture: every name, the figures, and the shapes the lamps and shadows are made of, all as white
   ink that the batch (stretchBatch.ts) tints. Drawn once, so numbers can run without a single upload. */
import {CanvasTexture, LinearFilter} from 'three';
import {cssColor} from './colors.ts';

export interface Ink {
  /** where it is in the texture: left, bottom, width, height, 0 to 1 */
  uv: readonly [number, number, number, number];
  /** its width over its height */
  ratio: number;
}
const SIZE = 1024;
const PADDING = 3;
/** a line's box over its type size */
export const LINE_BOX = 1.3;
export const WORDS = ['settled', 'riding', 'level', 'live'] as const;
export type Word = (typeof WORDS)[number];
const FIGURES = '0123456789+-,T';

export async function drawAtlas(names: readonly string[], typePixels: number) {
  const family = cssColor('--font-family-display');
  const fontOf = (weight: number, size: number) => `${weight} semi-condensed ${size}px ${family}`;
  await document.fonts.load(fontOf(750, 40), '0Az').catch(() => []);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const context = canvas.getContext('2d')!;
  context.fillStyle = context.strokeStyle = 'white';
  context.textBaseline = 'middle';

  let [x, y, shelf] = [PADDING, PADDING, 0];
  /** a free box of this size; the shelves fill from the top */
  function take(width: number, height: number): [number, number] {
    if (x + width + PADDING > SIZE) [x, y, shelf] = [PADDING, y + shelf + PADDING, 0];
    const at: [number, number] = [x, y];
    x += width + PADDING;
    shelf = Math.max(shelf, height);
    return at;
  }
  const inkAt = (left: number, top: number, width: number, height: number): Ink => ({
    uv: [left / SIZE, 1 - (top + height) / SIZE, width / SIZE, height / SIZE],
    ratio: width / height,
  });
  function write(text: string, weight: number, size: number): Ink {
    context.font = fontOf(weight, size);
    const width = Math.ceil(context.measureText(text).width);
    const height = Math.ceil(size * LINE_BOX);
    const [left, top] = take(width, height);
    context.fillText(text, left, top + height / 2 + size * 0.04);
    return inkAt(left, top, width, height);
  }
  function draw(size: number, paint: (middleX: number, middleY: number, radius: number) => void): Ink {
    const [left, top] = take(size, size);
    paint(left + size / 2, top + size / 2, size / 2);
    return inkAt(left, top, size, size);
  }
  const circle = (atX: number, atY: number, radius: number) => {
    context.beginPath();
    context.arc(atX, atY, radius, 0, Math.PI * 2);
  };

  const shapes = {
    // read well inside its edges: a stretched box has no soft rim
    solid: draw(12, (atX, atY) => context.fillRect(atX - 6, atY - 6, 12, 12)),
    lamp: draw(32, (atX, atY, radius) => {
      circle(atX, atY, radius - 2);
      context.fill();
    }),
    ring: draw(32, (atX, atY, radius) => {
      circle(atX, atY, radius - 5);
      context.lineWidth = 5;
      context.stroke();
    }),
    shadow: draw(64, (atX, atY, radius) => {
      const soft = context.createRadialGradient(atX, atY, 0, atX, atY, radius);
      soft.addColorStop(0, 'white');
      soft.addColorStop(0.35, 'rgb(255 255 255 / 0.72)');
      soft.addColorStop(1, 'rgb(255 255 255 / 0)');
      context.fillStyle = soft;
      context.fillRect(atX - radius, atY - radius, radius * 2, radius * 2);
      context.fillStyle = 'white';
    }),
    up: draw(28, (atX, atY, radius) => triangle(atX, atY, radius - 3, -1)),
    down: draw(28, (atX, atY, radius) => triangle(atX, atY, radius - 3, 1)),
  };
  function triangle(atX: number, atY: number, radius: number, direction: number) {
    context.beginPath();
    context.moveTo(atX, atY + radius * direction);
    context.lineTo(atX - radius, atY - radius * 0.72 * direction);
    context.lineTo(atX + radius, atY - radius * 0.72 * direction);
    context.fill();
  }
  const figures = new Map([...FIGURES].map((figure) => [figure, write(figure, 750, typePixels)]));
  const words = new Map(WORDS.map((word) => [word, write(word, 600, typePixels * 0.75)]));
  // fifty of the longest names still fit: they are set smaller before the sheet runs over
  const nameSize = Math.min(typePixels, names.length > 24 ? 32 : names.length > 6 ? 44 : 72);
  const inks = names.map((name) => write(name, 750, nameSize));

  const texture = new CanvasTexture(canvas);
  texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  return {texture, shapes, figures, words, names: inks, dispose: () => texture.dispose()};
}
export type StretchAtlas = Awaited<ReturnType<typeof drawAtlas>>;
