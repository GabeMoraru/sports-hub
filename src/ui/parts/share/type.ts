/* The app's type on a 2D canvas. Widths are the font shorthand's own words, which every Safari takes there:
   condensed is 75%, semi-condensed 87.5%. */
import {cssColor} from '../../scenes/colors.ts';

export type Stretch = 'normal' | 'condensed' | 'semi-condensed' | 'expanded';

export function setType(context: CanvasRenderingContext2D, size: number, weight: number, stretch: Stretch) {
  context.font = `${weight} ${stretch} ${size}px ${cssColor('--font-family-display')}`;
}
/** sets `words` at `size`, or as much smaller as `width` asks, but never under `smallest` */
export function fitText(
  context: CanvasRenderingContext2D,
  words: string,
  width: number,
  size: number,
  weight: number,
  stretch: Stretch,
  smallest = 0,
): number {
  setType(context, size, weight, stretch);
  const fitted = Math.max(smallest, Math.min(size, (size * width) / context.measureText(words).width));
  setType(context, fitted, weight, stretch);
  return fitted;
}
/** `words` in as many lines of `width` as they take, up to `most`; what is left over ends in an ellipsis */
export function linesOf(context: CanvasRenderingContext2D, words: string, width: number, most: number): string[] {
  const lines = [''];
  for (const word of words.split(' ')) {
    const longer = `${lines.at(-1)} ${word}`.trim();
    if (context.measureText(longer).width <= width || !lines.at(-1)) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines.length <= most ? lines : [...lines.slice(0, most - 1), `${lines[most - 1]} …`];
}

export const loadShareFonts = () =>
  Promise.all([
    ...['900 condensed', '850 semi-condensed', '600 normal', '800 expanded'].map((face) =>
      document.fonts.load(`${face} 40px ${cssColor('--font-family-display')}`),
    ),
    document.fonts.load(`500 12px ${cssColor('--font-family-serial')}`),
  ]);
