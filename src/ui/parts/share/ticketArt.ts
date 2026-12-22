/* The app's canary paper drawn with a 2D canvas, for the picture to share: a won ticket in full, as Ticket.svelte prints
   it, and a strip of it for one bet of a week. All in the ticket's own units: 361 wide, as on an iPhone. */
import {cssColor} from '../../scenes/colors.ts';
import type {TicketPrint} from '../ticketPrint.ts';
import {fitText, setType} from './type.ts';

const WIDTH = 361;
const HEIGHT = 234;
const MONEY = 112;
const STRIP_HEIGHT = 84;
const PAD = 18;

/** punched along both long edges; `notchAt`: a bite out of each side; the corner of a paid one is torn off */
function paperShape(height: number, notchAt: number | null, isPaid: boolean): Path2D {
  const path = new Path2D();
  path.moveTo(0, 0);
  const tear = [
    [0.87, 0],
    [0.885, 0.04],
    [0.9, 0.05],
    [0.92, 0.095],
    [0.94, 0.11],
    [0.965, 0.155],
    [0.98, 0.16],
    [1, 0.195],
  ];
  const across = isPaid ? WIDTH * 0.87 : WIDTH;
  for (let x = 12; x < across; x += 12) path.arc(x - 6, 0, 3, Math.PI, 0, true);
  if (isPaid) tear.forEach(([x, y]) => path.lineTo(x * WIDTH, y * height));
  else path.lineTo(WIDTH, 0);
  if (notchAt !== null) path.arc(WIDTH, notchAt, 7, -Math.PI / 2, Math.PI / 2, true);
  path.lineTo(WIDTH, height);
  for (let x = WIDTH - 7; x > 6; x -= 12) path.arc(x, height, 3, 0, Math.PI, true);
  path.lineTo(0, height);
  if (notchAt !== null) path.arc(0, notchAt, 7, Math.PI / 2, -Math.PI / 2, true);
  path.closePath();
  return path;
}

function drawPaper(context: CanvasRenderingContext2D, height: number, shape: Path2D, scale: number) {
  context.save();
  context.shadowColor = cssColor('--color-seam');
  // a canvas's shadow is in pixels, whatever the scale
  context.shadowBlur = 26 * scale;
  context.shadowOffsetY = 10 * scale;
  context.fillStyle = cssColor('--color-paper');
  context.fill(shape);
  context.restore();
  context.save();
  context.clip(shape);
  context.strokeStyle = cssColor('--color-paper-wave');
  context.lineWidth = 0.8;
  context.beginPath();
  for (let y = 4.5; y < height; y += 9)
    for (const way of [-1, 1]) {
      context.moveTo(0, y);
      for (let x = 0; x < WIDTH; x += 26) {
        context.quadraticCurveTo(x + 6.5, y + 6 * way, x + 13, y);
        context.quadraticCurveTo(x + 19.5, y - 6 * way, x + 26, y);
      }
    }
  context.stroke();
  context.restore();
}

/** ink pressed by a rubber stamp: rough, with dry spots, the same ones every time */
function drawStamp(
  context: CanvasRenderingContext2D,
  words: string,
  x: number,
  y: number,
  scale: number,
  size: number,
) {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [190 * scale, 90 * scale];
  const ink = canvas.getContext('2d')!;
  ink.scale(scale, scale);
  ink.translate(95, 45);
  ink.strokeStyle = ink.fillStyle = cssColor('--color-stamp');
  setType(ink, 46, 900, 'condensed');
  const half = ink.measureText(words).width / 2 + 14;
  ink.lineWidth = 5;
  ink.beginPath();
  ink.roundRect(-half, -28, half * 2, 56, 8);
  ink.stroke();
  ink.textAlign = 'center';
  ink.textBaseline = 'alphabetic';
  ink.fillText(words, 0, 16.5);
  ink.globalCompositeOperation = 'destination-out';
  let seed = 4;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let spot = 0; spot < 520; spot++) {
    ink.globalAlpha = 0.35 + random() * 0.65;
    ink.beginPath();
    ink.arc((random() - 0.5) * 190, (random() - 0.5) * 90, 0.25 + random() ** 3 * 1.5, 0, Math.PI * 2);
    ink.fill();
  }
  context.save();
  context.translate(x, y);
  context.rotate((-9 * Math.PI) / 180);
  context.scale(size, size);
  context.drawImage(canvas, -95, -45, 190, 90);
  context.restore();
}

export interface TicketPlace {
  /** its middle, in the picture's pixels, its width, and how it lies */
  x: number;
  y: number;
  width: number;
  degrees: number;
}
function onPaper(
  context: CanvasRenderingContext2D,
  {x, y, width, degrees}: TicketPlace,
  height: number,
  draw: (scale: number) => void,
) {
  const scale = width / WIDTH;
  context.save();
  context.translate(x, y);
  context.rotate((degrees * Math.PI) / 180);
  context.scale(scale, scale);
  context.translate(-WIDTH / 2, -height / 2);
  draw(scale);
  context.restore();
}

/** a won ticket, stamped and paid */
export function drawTicket(context: CanvasRenderingContext2D, print: TicketPrint, place: TicketPlace) {
  onPaper(context, place, HEIGHT, (scale) => {
    const fold = HEIGHT - MONEY;
    drawPaper(context, HEIGHT, paperShape(HEIGHT, fold, true), scale);
    const [ink, soft] = [cssColor('--color-paper-ink'), cssColor('--color-paper-ink-soft')];
    context.textBaseline = 'alphabetic';

    // the big faint letter under the money
    context.fillStyle = cssColor('--color-paper-wave');
    context.globalAlpha = 0.45;
    context.textAlign = 'center';
    setType(context, 118, 900, 'condensed');
    context.fillText(print.code, WIDTH / 2, fold + MONEY / 2 + 41);
    context.globalAlpha = 1;

    context.fillStyle = soft;
    context.textAlign = 'left';
    context.font = `500 12px ${cssColor('--font-family-serial')}`;
    context.fillText('SPORTS HUB', PAD, 25);
    context.textAlign = 'right';
    context.fillText(print.serial, WIDTH * 0.85 - 6, 25);

    // the pick as large as it goes beside its price
    context.fillStyle = ink;
    setType(context, 38, 850, 'condensed');
    const price = context.measureText(print.price).width;
    context.fillText(print.price, WIDTH - PAD, 73);
    context.textAlign = 'left';
    fitText(context, print.pick, WIDTH - PAD * 2 - price - 12, 38, 850, 'condensed');
    context.fillText(print.pick, PAD, 73);
    context.fillStyle = soft;
    fitText(context, print.detail, WIDTH - PAD * 2, 15, 550, 'normal', 11);
    context.fillText(print.detail, PAD, 101, WIDTH - PAD * 2);

    context.strokeStyle = cssColor('--color-paper-perforation');
    context.lineWidth = 2.5;
    context.lineCap = 'round';
    context.setLineDash([0.1, 5]);
    context.beginPath();
    context.moveTo(14, fold);
    context.lineTo(WIDTH - 14, fold);
    context.stroke();
    context.setLineDash([]);

    const figure = (name: string, chips: number, x: number, align: CanvasTextAlign) => {
      context.textAlign = align;
      context.fillStyle = soft;
      setType(context, 15, 600, 'normal');
      context.fillText(name, x, fold + 38);
      context.fillStyle = ink;
      const words = chips.toLocaleString('en-US');
      fitText(context, words, 150, 46, 850, 'semi-condensed');
      context.fillText(words, x, fold + 82);
      return context.measureText(words).width;
    };
    const from = PAD + figure('Stake', print.stake, PAD, 'left');
    const to = WIDTH - PAD - figure(print.figureLabel, print.figure, WIDTH - PAD, 'right');
    // between the two figures, as large as that leaves: every digit of a picture has to read
    const size = Math.max(0.6, Math.min(1, (to - from) / 146));
    drawStamp(context, 'WON', (from + to) / 2, fold + MONEY / 2 + 4, scale, size);
  });
}

export interface StripPrint {
  name: string;
  pick: string;
  price: string;
  paid: string;
}
/** one bet on a strip of the same paper: what it is, and what it paid */
export function drawStrip(context: CanvasRenderingContext2D, print: StripPrint, place: TicketPlace) {
  onPaper(context, place, STRIP_HEIGHT, (scale) => {
    drawPaper(context, STRIP_HEIGHT, paperShape(STRIP_HEIGHT, null, false), scale);
    const [ink, soft] = [cssColor('--color-paper-ink'), cssColor('--color-paper-ink-soft')];
    context.textBaseline = 'alphabetic';
    context.textAlign = 'right';
    context.fillStyle = soft;
    setType(context, 14, 600, 'normal');
    context.fillText('Paid', WIDTH - PAD, 29);
    context.fillStyle = ink;
    setType(context, 34, 850, 'condensed');
    const paid = context.measureText(print.paid).width;
    context.fillText(print.paid, WIDTH - PAD, 63);
    context.textAlign = 'left';
    context.fillStyle = soft;
    setType(context, 14, 600, 'normal');
    context.fillText(`${print.name}, at ${print.price}`, PAD, 29);
    context.fillStyle = ink;
    fitText(context, print.pick, WIDTH - PAD * 2 - paid - 16, 34, 850, 'condensed');
    context.fillText(print.pick, PAD, 63);
  });
}
