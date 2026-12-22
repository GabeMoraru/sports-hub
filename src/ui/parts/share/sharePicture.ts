/* A picture worth posting: a won ticket, a week or a trophy, on the flap wall. Portrait, 1080 by 1350, drawn with a 2D
   canvas from the app's own type, paper, flaps and foil. It shows the sharer's own results and username and nothing about
   anyone else: give it only a bet of theirs that is settled and that they have seen.
   `drawSharePicture(subject)` makes the file; SharePictureButton.svelte is the button that sends it. */
import appConfig from '../../../../app.config.ts';
import type {WeekRecap} from '../../../model/recap.ts';
import {pickOf, recapBeats, weekInALine} from '../../../model/recapWords.ts';
import {formatPrice} from '../../../model/odds.ts';
import {cssColor} from '../../scenes/colors.ts';
import {drawTrophy, loadTrophyFonts, type TrophyPiece} from '../../scenes/trophyArt.ts';
import {OUTLINES} from '../../scenes/trophyShapes.ts';
import {lastPicture} from '../recap/beatPictures.ts';
import {createFlapGrid, GRID_COLUMNS, INK, type FlapGrid} from '../recap/flapGrid.ts';
import {drawWall} from '../recap/stillWall.ts';
import type {TicketPrint} from '../ticketPrint.ts';
import {drawStrip, drawTicket} from './ticketArt.ts';
import {fitText, linesOf, loadShareFonts, setType} from './type.ts';

export type ShareSubject = {username: string} & (
  | {
      kind: 'ticket';
      /** printOfBet() of a won bet */
      print: TicketPrint;
      /** how it was won: "Lions by 7, and you needed 4" */
      reason?: string;
    }
  | {kind: 'week'; number: number; recap: WeekRecap}
  | {
      kind: 'trophy';
      piece: TrophyPiece;
      /** "Champion", and its line: "Won the season" */
      title: string;
      note: string;
    }
);

const WIDTH = 1080;
const HEIGHT = 1350;
const MARGIN = 60;
/** the enamel plate at the foot, where the name goes */
const PLATE_TOP = 1090;
const FLAP = WIDTH / GRID_COLUMNS;
const ROWS = Math.ceil(PLATE_TOP / FLAP);

/** rays of flaps from a middle, for something to stand in front of */
function rays(grid: FlapGrid, middleRow: number, inner: number, outer: number) {
  for (let row = 0; row < ROWS; row++)
    for (let column = 0; column < GRID_COLUMNS; column++) {
      const [across, down] = [column - (GRID_COLUMNS - 1) / 2, row - middleRow];
      const away = Math.hypot(across, down);
      const turn = ((Math.atan2(down, across) / Math.PI + 1) * 10) % 1;
      // each ray a little wider the further out, as light is
      if (away > inner && away < outer && turn < 0.42) grid.set(column, row, INK.blue);
    }
}

/** the foot, whose words go on last: `paper` lies over its edge, and its shadow must not dim them */
function drawPlate(context: CanvasRenderingContext2D, title: string, line: string, paper?: () => void) {
  context.fillStyle = cssColor('--color-background');
  context.fillRect(0, PLATE_TOP, WIDTH, HEIGHT - PLATE_TOP);
  context.fillStyle = cssColor('--color-seam');
  context.fillRect(0, PLATE_TOP, WIDTH, 5);
  context.fillStyle = cssColor('--color-surface-raised');
  context.fillRect(0, PLATE_TOP + 5, WIDTH, 3);
  paper?.();

  context.textBaseline = 'alphabetic';
  context.textAlign = 'left';
  context.fillStyle = cssColor('--color-text');
  fitText(context, title, WIDTH - MARGIN * 2, 104, 850, 'condensed');
  context.fillText(title, MARGIN, PLATE_TOP + 122);
  context.fillStyle = cssColor('--color-text-muted');
  setType(context, 41, 500, 'normal');
  linesOf(context, line, WIDTH - MARGIN * 2, 2).forEach((words, index) =>
    context.fillText(words, MARGIN, PLATE_TOP + 186 + index * 48),
  );
}
/** the app signs it, small, on the wall */
function sign(context: CanvasRenderingContext2D, words: string) {
  context.fillStyle = cssColor('--color-text');
  context.textBaseline = 'alphabetic';
  setType(context, 32, 800, 'expanded');
  context.textAlign = 'left';
  context.fillText(appConfig.name, MARGIN, 72);
  context.textAlign = 'right';
  setType(context, 32, 600, 'normal');
  context.fillText(words, WIDTH - MARGIN, 72);
}
const SIGN_ROWS = 5;

function wallFrom(context: CanvasRenderingContext2D, picture: Uint8Array) {
  drawWall(context, picture, {left: 0, top: 0, width: WIDTH, rows: ROWS});
  // the light is on the middle of it, and the signature is read off the dark
  const light = context.createLinearGradient(0, 0, 0, PLATE_TOP);
  const dark = cssColor('--color-seam');
  light.addColorStop(0, dark);
  light.addColorStop(0.09, `${dark}00`);
  light.addColorStop(0.8, `${dark}00`);
  light.addColorStop(1, `${dark}99`);
  context.fillStyle = light;
  context.fillRect(0, 0, WIDTH, PLATE_TOP);
}

function drawWonTicket(context: CanvasRenderingContext2D, {print, reason, username}: ShareSubject & {kind: 'ticket'}) {
  const grid = createFlapGrid(ROWS);
  rays(grid, 33, 0, 60);
  grid.box(0, SIGN_ROWS + 1, GRID_COLUMNS, 15, INK.none);
  const profit = `+${(print.figure - print.stake).toLocaleString('en-US')}`;
  grid.words(profit, {middle: GRID_COLUMNS / 2, top: SIGN_ROWS + 1, width: 46, height: 13}, INK.white);
  wallFrom(context, grid.picture());
  sign(context, 'Won');
  drawPlate(context, username, reason ? `${reason}.` : `${print.pick}, at ${print.price}.`, () =>
    drawTicket(context, print, {x: WIDTH / 2, y: 752, width: 960, degrees: -3.5}),
  );
}

function drawWeek(context: CanvasRenderingContext2D, {number, recap, username}: ShareSubject & {kind: 'week'}) {
  const finish = recapBeats(recap, () => '').find(({kind}) => kind === 'finish')!;
  const {best} = recap;
  wallFrom(context, lastPicture(finish, recap, {rows: ROWS, top: SIGN_ROWS, bottom: best ? 44 : ROWS - 3, figure: 13}));
  sign(context, `Week ${number}`);
  drawPlate(context, username, weekInALine(recap), () => {
    if (!best) return;
    const print = {name: 'Best bet', pick: pickOf(best), price: formatPrice(best.price)};
    const paid = best.payout.toLocaleString('en-US');
    drawStrip(context, {...print, paid}, {x: WIDTH / 2, y: 968, width: 990, degrees: -2});
  });
}

function drawHeldTrophy(context: CanvasRenderingContext2D, subject: ShareSubject & {kind: 'trophy'}) {
  const {piece, title, note, username} = subject;
  const outline = OUTLINES[piece.shape];
  const middle = 590;
  const width = Math.min(piece.shape === 'seasonTicket' ? 940 : 640, (800 * outline.width) / outline.height);
  const height = (width * outline.height) / outline.width;
  const grid = createFlapGrid(ROWS);
  rays(grid, Math.round(middle / FLAP), 0, 60);
  wallFrom(context, grid.picture());
  sign(context, title);
  const {ink, mask} = drawTrophy(piece, Math.round(width));
  const [left, top] = [(WIDTH - width) / 2, middle - height / 2];
  context.save();
  context.shadowColor = cssColor('--color-seam');
  context.shadowBlur = 70;
  context.shadowOffsetY = 26;
  context.drawImage(ink, left, top, width, height);
  context.restore();
  context.drawImage(foilLight(ink, mask), left, top, width, height);
  drawPlate(context, username, note);
}
/** the light the case's shader gives the foil, held still: bands across the metal, soft over what is printed on it */
function foilLight(ink: HTMLCanvasElement, mask: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const {width, height} = ink;
  [canvas.width, canvas.height] = [width, height];
  const context = canvas.getContext('2d', {willReadFrequently: true})!;
  context.drawImage(ink, 0, 0);
  const drawn = context.getImageData(0, 0, width, height);
  const pressed = mask.getContext('2d')!.getImageData(0, 0, width, height).data;
  for (let index = 0; index < drawn.data.length; index += 4) {
    const [across, down] = [((index / 4) % width) / width, Math.floor(index / 4 / width) / width];
    const [bare, underInk] = [pressed[index] / 255, pressed[index + 1] / 255];
    // which way the edge of the pressed metal leans, from how high it is on either side
    const lean =
      (pressed[index + 2] -
        (pressed[index + 2 + 12] ?? 0) +
        (pressed[index + 2 + width * 12] ?? 0) -
        pressed[index + 2]) /
      255;
    const band = Math.sin((across * 0.9 + down * 0.65) * 9 + lean * 5) * 0.5 + 0.5;
    const streak = band ** 6 * 0.85 + band ** 2 * 0.12;
    const isShade = band < 0.3 && bare > 0.5;
    const alpha = isShade ? (0.3 - band) * 1.5 : streak * (bare * 0.95 + underInk * 0.3);
    const tone = isShade ? 20 : 255;
    drawn.data.set([tone, tone, isShade ? 40 : 250, Math.min(1, alpha) * drawn.data[index + 3]], index);
  }
  context.putImageData(drawn, 0, 0);
  return canvas;
}

const FILE_NAMES = {ticket: 'winning-ticket', week: 'my-week', trophy: 'my-trophy'};

/** the picture as a file; a second or so of work on an older iPhone, so make it before it is asked for */
export async function drawSharePicture(subject: ShareSubject): Promise<File> {
  await Promise.all([loadShareFonts(), loadTrophyFonts()]);
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [WIDTH, HEIGHT];
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2D canvas for the picture');
  if (subject.kind === 'ticket') drawWonTicket(context, subject);
  else if (subject.kind === 'week') drawWeek(context, subject);
  else drawHeldTrophy(context, subject);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  // iOS counts every canvas until it is collected: hand this one's memory back now
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error('The picture could not be made');
  return new File([blob], `sports-hub-${FILE_NAMES[subject.kind]}.png`, {type: 'image/png'});
}
