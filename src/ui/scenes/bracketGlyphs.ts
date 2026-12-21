/* The letters on the big board's flaps, drawn once into a texture: 64 squares, a blank first. */
import {CanvasTexture, LinearFilter, LinearMipmapLinearFilter} from 'three';

const GLYPHS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_';
export const GLYPH_COLUMNS = 8;
const SQUARE_PX = 128;
const BASELINE = 0.75;
const LETTER_PX = 120;

export function glyphIndex(letter: string): number {
  const index = GLYPHS.indexOf(letter);
  if (index < 0) throw new Error(`The board has no "${letter}"`);
  return index;
}

/** `flapRatio`: a flap's width over its height, which the square is squeezed to */
export async function drawGlyphs(flapRatio: number): Promise<CanvasTexture> {
  const family = getComputedStyle(document.documentElement).getPropertyValue('--font-family-display') || 'sans-serif';
  const font = `800 ${LETTER_PX}px ${getComputedStyle(document.body).fontFamily || family}`;
  // a font still loading would leave the fallback's letters on the board
  await document.fonts.load(font, 'A').catch(() => []);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SQUARE_PX * GLYPH_COLUMNS;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2D canvas for the board letters');
  context.fillStyle = 'white';
  context.font = font;
  context.textAlign = 'center';
  [...GLYPHS].forEach((glyph, index) => {
    const squeeze = Math.min(0.86 / flapRatio, (SQUARE_PX * 0.88) / context.measureText(glyph).width);
    context.setTransform(
      squeeze,
      0,
      0,
      1,
      ((index % GLYPH_COLUMNS) + 0.5) * SQUARE_PX,
      (Math.floor(index / GLYPH_COLUMNS) + BASELINE) * SQUARE_PX,
    );
    context.fillText(glyph, 0, 0);
  });
  const texture = new CanvasTexture(canvas);
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = 4;
  return texture;
}
