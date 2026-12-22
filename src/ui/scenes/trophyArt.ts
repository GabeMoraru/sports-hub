/* What is printed on a trophy, drawn once on two canvases. `ink`: the colors, cut out along the outline. `mask`: where
   the foil shows: red is bare metal (rims, figures), green is foil under ink, blue is how high the metal is pressed.
   Adapted from the foil card study; the shader that reads them is trophyFoil.ts. */
import {cssColor} from './colors.ts';
import {OUTLINES, PLATE_CURVES, TICKET_STUB_AT, type TrophyShape} from './trophyShapes.ts';

export type FoilFinish = 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond';
export interface TrophyPiece {
  /** also what the page around the case calls it */
  id: string;
  shape: TrophyShape;
  finish: FoilFinish;
  /** the words pressed into it, by place: see STAMPS */
  words: string[];
}
export interface TrophyArt {
  ink: HTMLCanvasElement;
  mask: HTMLCanvasElement;
}

/** a place words are pressed: baseline middle, most width, size, and which way they run */
interface Stamp {
  x: number;
  y: number;
  width: number;
  size: number;
  align?: CanvasTextAlign;
}
const STAMPS: Record<TrophyShape, Stamp[]> = {
  seasonTicket: [
    {x: 34, y: 158, width: 418, size: 92, align: 'left'},
    {x: 34, y: 258, width: 250, size: 58, align: 'left'},
    {x: 450, y: 258, width: 160, size: 40, align: 'right'},
    {x: 573, y: 164, width: 122, size: 92},
    {x: 574, y: 224, width: 140, size: 32},
  ],
  bestWeek: [{x: 100, y: 108, width: 118, size: 50}],
  longshot: [{x: 100, y: 123, width: 158, size: 42}],
  parlay: [
    {x: 100, y: 112, width: 74, size: 62},
    {x: 100, y: 168, width: 74, size: 26},
  ],
  allIn: [
    {x: 100, y: 106, width: 100, size: 46},
    {x: 100, y: 146, width: 96, size: 46},
  ],
  plate: [
    {x: 100, y: 117, width: 116, size: 34},
    {x: 100, y: 141, width: 84, size: 15},
  ],
  playoffs: [{x: 84, y: 122, width: 104, size: 34}],
  champion: [{x: 100, y: 72, width: 84, size: 58}],
};
const INKS: Record<TrophyShape, string> = {
  seasonTicket: '--color-stamp',
  bestWeek: '--color-stamp',
  longshot: '--color-flap',
  parlay: '--color-paper',
  allIn: '--color-chip-100',
  plate: '--color-flap',
  playoffs: '--color-danger',
  champion: '--color-paper-perforation',
};
/** pixels per outline unit at which pressed edges are softened to 0.3 of the size: the same softness at every size */
const SOFTENED_AT = 2.8 * 0.3;
const RIM_WIDTH: Partial<Record<TrophyShape, number>> = {seasonTicket: 7};

const BARE = '#f00';
const UNDER_INK = '#0f0';
const NO_FOIL = '#000';

function sheet(width: number, height: number, scale: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d', {willReadFrequently: true});
  if (!context) throw new Error('No 2D canvas for the trophies');
  context.scale(scale, scale);
  return {canvas, context};
}

/** the ink's own pattern, clipped to one layer of the outline */
function decorate(shape: TrophyShape, layer: number, ink: CanvasRenderingContext2D) {
  const light = cssColor('--color-chip-5');
  ink.globalAlpha = 0.2;
  ink.strokeStyle = light;
  if (shape === 'seasonTicket') {
    // the lanes of a track, coming round the turn
    ink.lineWidth = 9;
    for (let lane = 0; lane < 7; lane++) {
      ink.beginPath();
      ink.ellipse(330, 330, 380 - lane * 34, 250 - lane * 34, 0, 0, Math.PI * 2);
      ink.stroke();
    }
    ink.globalAlpha = 1;
    ink.strokeStyle = cssColor('--color-flap');
    ink.lineWidth = 5;
    ink.lineCap = 'round';
    ink.setLineDash([0, 13]);
    ink.beginPath();
    ink.moveTo(TICKET_STUB_AT, 24);
    ink.lineTo(TICKET_STUB_AT, 280);
    ink.stroke();
    ink.setLineDash([]);
  } else if (shape === 'bestWeek' && layer === 2) {
    ink.lineWidth = 3;
    for (let pleat = 0; pleat < 40; pleat++) {
      const angle = (pleat / 40) * Math.PI * 2;
      ink.beginPath();
      ink.moveTo(100 + Math.cos(angle) * 60, 90 + Math.sin(angle) * 60);
      ink.lineTo(100 + Math.cos(angle) * 90, 90 + Math.sin(angle) * 90);
      ink.stroke();
    }
  } else if (shape === 'allIn') {
    ink.globalAlpha = 1;
    ink.lineWidth = 26;
    for (let inlay = 0; inlay < 6; inlay++) {
      const angle = (inlay / 6) * Math.PI * 2 + 0.26;
      ink.beginPath();
      ink.arc(100, 110, 84, angle - 0.17, angle + 0.17);
      ink.stroke();
    }
  }
  ink.globalAlpha = 1;
}
/** the Plate: a broad bare border round a dark well, with a groove where every curve of its edge meets the next */
function pressBorder(ink: CanvasRenderingContext2D, mask: CanvasRenderingContext2D, metal: string) {
  const ring = (context: CanvasRenderingContext2D, radius: number, width: number, color: string) => {
    context.strokeStyle = color;
    context.lineWidth = width;
    context.beginPath();
    context.arc(100, 110, radius, 0, Math.PI * 2);
    context.stroke();
  };
  const shade = cssColor('--color-seam');
  for (const [context, bare, cut] of [
    [ink, metal, shade],
    [mask, BARE, NO_FOIL],
  ] as const) {
    ring(context, 80, 23, bare);
    ring(context, 65, 3, bare);
    context.strokeStyle = cut;
    context.lineWidth = 1.6;
    for (let curve = 0; curve < PLATE_CURVES * 3; curve++) {
      const angle = (curve / (PLATE_CURVES * 3)) * Math.PI * 2;
      const from = curve % 3 ? 80 : 73;
      context.beginPath();
      context.moveTo(100 + Math.sin(angle) * from, 110 - Math.cos(angle) * from);
      context.lineTo(100 + Math.sin(angle) * 87, 110 - Math.cos(angle) * 87);
      context.stroke();
    }
  }
}
/** more bare metal than the rim: the ring inside a rosette or a chip, the nails of a horseshoe */
function pressMore(shape: TrophyShape, contexts: CanvasRenderingContext2D[]) {
  for (const context of contexts) {
    context.lineWidth = 5;
    context.beginPath();
    if (shape === 'bestWeek') context.arc(100, 90, 62, 0, Math.PI * 2);
    if (shape === 'allIn') context.arc(100, 110, 67, 0, Math.PI * 2);
    context.stroke();
    if (shape !== 'longshot') continue;
    for (const [x, y] of [
      [34, 44],
      [32, 60],
      [48, 158],
      [70, 180],
      [100, 187],
      [130, 180],
      [152, 158],
      [168, 60],
      [166, 44],
    ]) {
      context.beginPath();
      context.arc(x, y, 5, 0, Math.PI * 2);
      context.fill();
    }
  }
}

function fitFont(context: CanvasRenderingContext2D, words: string, {width, size}: Stamp): number {
  // the wide cut first; long words take the condensed one before they shrink
  for (const stretch of ['normal', 'condensed']) {
    context.font = `900 ${stretch} ${size}px Archivo`;
    if (context.measureText(words).width <= width) return size;
  }
  const fitted = (size * width) / context.measureText(words).width;
  context.font = `900 condensed ${fitted}px Archivo`;
  return fitted;
}

export async function loadTrophyFonts() {
  await Promise.all(['normal', 'condensed'].map((stretch) => document.fonts.load(`900 ${stretch} 40px Archivo`)));
}

/** `pixelsWide`: as many as it is shown at, so no memory goes to detail nobody sees */
export function drawTrophy({shape, finish, words}: TrophyPiece, pixelsWide: number): TrophyArt {
  const {width, height, layers} = OUTLINES[shape];
  const scale = pixelsWide / width;
  const {canvas: inkCanvas, context: ink} = sheet(width, height, scale);
  const {canvas: maskCanvas, context: mask} = sheet(width, height, scale);
  const metal = cssColor(`--color-foil-${finish}`);
  const shade = cssColor('--color-seam');
  mask.fillStyle = NO_FOIL;
  mask.fillRect(0, 0, width, height);

  layers.forEach((data, layer) => {
    const outline = new Path2D(data);
    const rim = (RIM_WIDTH[shape] ?? 6) * 2;
    for (const context of [ink, mask]) {
      context.save();
      context.clip(outline, 'evenodd');
    }
    ink.fillStyle = cssColor(INKS[shape]);
    ink.fillRect(0, 0, width, height);
    decorate(shape, layer, ink);
    mask.fillStyle = UNDER_INK;
    mask.fillRect(0, 0, width, height);
    // a dark line inside the rim sets the metal off the ink
    for (const [context, line] of [
      [ink, shade],
      [mask, NO_FOIL],
    ] as const) {
      context.strokeStyle = line;
      context.lineWidth = rim + 4;
      context.stroke(outline);
    }
    for (const [context, line] of [
      [ink, metal],
      [mask, BARE],
    ] as const) {
      context.strokeStyle = line;
      context.lineWidth = rim;
      context.stroke(outline);
      context.restore();
    }
  });
  ink.strokeStyle = ink.fillStyle = metal;
  mask.strokeStyle = mask.fillStyle = BARE;
  if (shape === 'plate') pressBorder(ink, mask, metal);
  else pressMore(shape, [ink, mask]);
  ink.strokeStyle = ink.fillStyle = metal;
  mask.strokeStyle = mask.fillStyle = BARE;
  if (shape === 'seasonTicket') {
    ink.fillStyle = cssColor('--color-text');
    ink.font = '800 expanded 27px Archivo';
    ink.fillText('Sports Hub', 34, 56);
  }

  words.forEach((word, index) => {
    const stamp = STAMPS[shape][index];
    if (!stamp || !word) return;
    for (const [context, edge, face] of [
      [ink, shade, metal],
      [mask, NO_FOIL, BARE],
    ] as const) {
      context.textAlign = stamp.align ?? 'center';
      const size = fitFont(context, word, stamp);
      context.lineJoin = 'round';
      context.lineWidth = Math.max(4, size * 0.12);
      context.strokeStyle = edge;
      context.fillStyle = face;
      context.strokeText(word, stamp.x, stamp.y);
      context.fillText(word, stamp.x, stamp.y);
    }
  });
  pressEdges(maskCanvas, mask, Math.min(1, SOFTENED_AT / scale));
  return {ink: inkCanvas, mask: maskCanvas};
}

/** blue = the bare metal softened, so the shader can round its edges like pressed foil */
function pressEdges(canvas: HTMLCanvasElement, mask: CanvasRenderingContext2D, softness: number) {
  const {width, height} = canvas;
  const soft = sheet(width, height, softness);
  soft.context.imageSmoothingQuality = 'high';
  soft.context.drawImage(canvas, 0, 0, width, height);
  const back = sheet(width, height, 1);
  back.context.imageSmoothingQuality = 'high';
  back.context.drawImage(soft.canvas, 0, 0, width, height);
  const pixels = mask.getImageData(0, 0, width, height);
  const softened = back.context.getImageData(0, 0, width, height).data;
  for (let index = 0; index < softened.length; index += 4) pixels.data[index + 2] = softened[index];
  mask.putImageData(pixels, 0, 0);
}

/** Cracked ice: straight cuts across a sheet, each shard leaning its own way. Red and green: the lean; blue: the cut. */
export function drawShards(size = 320, cuts = 24, seed = 41): HTMLCanvasElement {
  let state = seed;
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  for (let skip = 0; skip < 9; skip++) random();
  const {canvas, context} = sheet(size, size, 1);
  const image = context.createImageData(size, size);
  const lines = Array.from({length: cuts}, () => {
    const angle = random() * Math.PI * 2;
    return {
      x: Math.cos(angle),
      y: Math.sin(angle),
      offset: (random() - 0.5) * 1.05,
      red: Math.floor(random() * 2 ** 32),
      green: Math.floor(random() * 2 ** 32),
    };
  });
  for (let index = 0; index < size * size; index++) {
    const across = (index % size) / size - 0.5;
    const down = Math.floor(index / size) / size - 0.5;
    let red = 17;
    let green = 91;
    let nearest = 1;
    for (const line of lines) {
      const distance = line.x * across + line.y * down - line.offset;
      if (distance > 0) {
        red = Math.imul(red ^ line.red, 2654435761) >>> 0;
        green = Math.imul(green ^ line.green, 1597334677) >>> 0;
      }
      nearest = Math.min(nearest, Math.abs(distance));
    }
    image.data[index * 4] = (red >>> 13) & 255;
    image.data[index * 4 + 1] = (green >>> 13) & 255;
    image.data[index * 4 + 2] = Math.max(0, 1 - (nearest * size) / 1.6) * 255;
    image.data[index * 4 + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  return canvas;
}
