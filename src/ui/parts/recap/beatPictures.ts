/* What the wall shows for each beat of a recap: a few pictures, one after another, each at its second. The first turns
   the whole wall from where it was tapped; the ones after it turn only the flaps that change. The last one stays, and is
   the only one shown under reduced motion, without WebGL, and in the picture to share. */
import type {WeekRecap} from '../../../model/recap.ts';
import {placeWord, signedChips, type RecapBeat} from '../../../model/recapWords.ts';
import {createFlapGrid, GRID_COLUMNS, INK, type FlapGrid, type Ink} from './flapGrid.ts';

export interface WallFrame {
  at: number;
  picture: Uint8Array;
  /** where it spreads from, in columns and rows from the top of the wall; null: from the tap */
  from: [column: number, row: number] | null;
  /** how hard it lands there */
  force?: number;
}
/** `rows`: the whole wall; `top` and `bottom`: the rows between which a picture is seen, counted from the top */
export interface WallSpace {
  rows: number;
  top: number;
  bottom: number;
  /** how tall the figure on top is; left out: what the space suggests */
  figure?: number;
}

/** which beat, of whose week */
export interface Telling {
  beat: RecapBeat;
  recap: WeekRecap;
}

const MIDDLE = GRID_COLUMNS / 2;
const WIDEST = 46;

const PERSON = [' ### ', ' ### ', ' ### ', '#####', '#####', '#####', ' ### ', ' # # ', ' # # '];
const SMALL_PERSON = [' # ', '###', '###', ' # ', '# #'];
const TINY_PERSON = ['##', '##', '##'];
const CROWN = [
  '#         #         #',
  '##       ###       ##',
  '###     #####     ###',
  '####   #######   ####',
  '#####################',
  '#####################',
  '#####################',
  '',
  '#####################',
];

const place = (number: number) => placeWord(number).toUpperCase();
const share = (value: number, from: number, to: number) => (to === from ? 1 : (value - from) / (to - from));

/** the figure on top, and the rows left for the scene under it */
function heading({top, bottom, figure}: WallSpace) {
  const height = figure ?? Math.max(9, Math.min(20, Math.round((bottom - top) * 0.27)));
  const sceneTop = top + height + 4;
  return {
    write: (grid: FlapGrid, text: string, ink: Ink = INK.white) =>
      grid.words(text, {middle: MIDDLE, top, width: WIDEST, height}, ink),
    sceneTop,
    sceneHeight: bottom - sceneTop,
  };
}
type Painter = (grid: FlapGrid) => void;
const paint = (space: WallSpace, ...painters: Painter[]) => {
  const grid = createFlapGrid(space.rows);
  painters.forEach((painter) => painter(grid));
  return grid.picture();
};

function storyFrames(recap: WeekRecap, space: WallSpace): WallFrame[] {
  const {backers, bettors, lost, isMine} = recap.story!;
  const head = heading(space);
  const [art, across, down] = [
    ...[[PERSON, 8, 11] as const].filter(() => bettors <= 12 && head.sceneHeight >= 20),
    ...[[SMALL_PERSON, 5, 7] as const].filter(() => bettors <= 9 * Math.floor(head.sceneHeight / 7)),
    [TINY_PERSON, 3, 4] as const,
  ][0];
  const perRow = Math.min(Math.ceil(bettors / Math.ceil(bettors / Math.floor(48 / across))), bettors);
  const lines = Math.ceil(bettors / perRow);
  const left = Math.round(MIDDLE - (perRow * across - (across - art[0].length)) / 2);
  const top = head.sceneTop + Math.max(0, Math.floor((head.sceneHeight - lines * down) / 2));
  // the ones who had it stand first, me among them
  const people = (inkOf: (index: number) => Ink) => (grid: FlapGrid) => {
    for (let index = 0; index < bettors; index++)
      grid.sprite(left + (index % perRow) * across, top + Math.floor(index / perRow) * down, art, inkOf(index));
  };
  const had = (index: number) => (index >= backers ? INK.blue : isMine && index === 0 ? INK.canary : INK.white);
  const told = (grid: FlapGrid) => void head.write(grid, `${backers}  OF  ${bettors}`);
  const frames: WallFrame[] = [
    {
      at: 0,
      from: null,
      picture: paint(
        space,
        told,
        people(() => INK.blue),
      ),
    },
    {at: 1.2, from: [0, top], picture: paint(space, told, people(had))},
  ];
  // and then how it went: the ones it took down, from the last of them
  const wentDown = (index: number) => index < backers && index >= backers - lost;
  if (lost)
    frames.push({
      ...{at: 2.3, from: [GRID_COLUMNS, top], force: 0.5},
      picture: paint(
        space,
        told,
        people((index) => (wentDown(index) ? INK.warm : had(index))),
      ),
    });
  return frames;
}

// ---- tickets

const TICKET_WIDTH = 46;
/** a paper ticket with its amount cut out of it; torn: in two, the halves slipped */
function ticket(text: string, top: number, height: number, ink: Ink, isTorn = false): Painter {
  return (grid) => {
    const left = Math.round(MIDDLE - TICKET_WIDTH / 2);
    const paper = createFlapGrid(height);
    paper.box(0, 0, TICKET_WIDTH, height, ink);
    for (let row = 1; row < height; row += 3)
      for (const column of [0, TICKET_WIDTH - 1]) paper.set(column, row, INK.none);
    for (let row = 1; row < height - 1; row += 2) paper.set(TICKET_WIDTH - 9, row, INK.none);
    // the stub's bars
    for (const row of [4, 6, 7, 9, 12, 13, 15, 17])
      if (row < height - 3) paper.box(TICKET_WIDTH - 6, row, 3, 1, INK.none);
    const lettering = Math.min(height - 8, 15);
    paper.words(
      text,
      {middle: (TICKET_WIDTH - 9) / 2, top: Math.round((height - lettering) / 2), width: 32, height: lettering},
      INK.none,
    );
    const cells = paper.picture();
    for (let row = 0; row < height; row++)
      for (let column = 0; column < TICKET_WIDTH; column++) {
        const cell = cells[(height - 1 - row) * GRID_COLUMNS + column] as Ink;
        const tear = 19 + Math.round(row * 0.35) + [0, 2, 1, 3, 1][row % 5];
        const isRight = column >= tear;
        if (isTorn && column === tear) continue;
        const slip = isTorn ? (isRight ? [2, 3] : [-1, -2]) : [0, 0];
        if (cell) grid.set(left + column + slip[0], top + row + slip[1], cell);
      }
  };
}
function burst(space: WallSpace, at: number, reach: number): Painter {
  return (grid) => {
    for (let ray = 0; ray < 22; ray++) {
      const angle = (ray / 22) * Math.PI * 2 + 0.1;
      for (let step = 0; step < 6; step++) {
        const away = reach + step;
        const column = Math.round(MIDDLE + Math.cos(angle) * away * 1.25);
        const row = Math.round(at + Math.sin(angle) * away);
        if (row >= space.top && row < space.bottom) grid.set(column, row, ray % 2 ? INK.blue : INK.white);
      }
    }
  };
}

function ticketFrames(beat: RecapBeat, recap: WeekRecap, space: WallSpace): WallFrame[] {
  const isWon = beat.kind === 'best';
  const bet = (isWon ? recap.best : recap.worst)!;
  const height = Math.max(16, Math.min(26, Math.round((space.bottom - space.top) * 0.44)));
  const middle = Math.round((space.top + space.bottom) / 2);
  const top = middle - Math.floor(height / 2);
  const staked = ticket(bet.stake.toLocaleString('en-US'), top, height, INK.canary);
  const placed: WallFrame = {at: 0, from: null, picture: paint(space, staked)};
  if (!isWon) {
    // a lost ticket loses its color, and is torn
    const torn = ticket(beat.figure, top, height, INK.white, true);
    return [placed, {at: 1.25, from: [MIDDLE, top], force: 1, picture: paint(space, torn)}];
  }
  const paid = ticket(bet.payout.toLocaleString('en-US'), top, height, INK.canary);
  const hit = [MIDDLE, middle] as [number, number];
  return [
    placed,
    {at: 1.2, from: hit, force: 1, picture: paint(space, burst(space, middle, height * 0.72), paid)},
    {at: 2.1, from: hit, picture: paint(space, burst(space, middle, height * 0.95), paid)},
  ];
}

// ---- skylines

interface Bar {
  value: number;
  ink: Ink;
}
function skyline(bars: readonly Bar[], [low, high]: [number, number], bottom: number, tallest: number): Painter {
  return (grid) => {
    const pitch = Math.min(9, Math.floor(49 / bars.length));
    const gap = pitch > 2 ? 1 : 0;
    const left = Math.round(MIDDLE - (bars.length * pitch - gap) / 2);
    bars.forEach(({value, ink}, index) => {
      const height = 2 + Math.round(share(value, low, high) * (tallest - 2));
      grid.box(left + index * pitch, bottom - height, pitch - gap, height, ink);
    });
  };
}

/** the week's chips, bet by bet, and the one that swung it */
function swingFrames(recap: WeekRecap, space: WallSpace): WallFrame[] {
  const {bankroll, at: turn, isWon} = recap.swing!;
  const head = heading(space);
  const range: [number, number] = [Math.min(0, ...bankroll), Math.max(...bankroll)];
  const upTo = (last: number) =>
    paint(
      space,
      (grid) => void head.write(grid, bankroll[last].toLocaleString('en-US')),
      skyline(
        bankroll.map((value, index) => ({
          value: index > last ? range[0] : value,
          ink: index > last ? INK.blue : index === turn ? (isWon ? INK.canary : INK.warm) : INK.white,
        })),
        range,
        space.bottom,
        head.sceneHeight,
      ),
    );
  const barAt = Math.round(MIDDLE + ((turn + 0.5) / bankroll.length - 0.5) * 46);
  const frames: WallFrame[] = [
    {at: 0, from: null, picture: upTo(turn - 1)},
    {at: 1.35, from: [barAt, space.bottom], force: 1.1, picture: upTo(turn)},
  ];
  if (turn < bankroll.length - 1)
    frames.push({at: 2.3, from: [barAt, space.bottom], picture: upTo(bankroll.length - 1)});
  return frames;
}

const MOST_STEPS = 4;
/** everyone whose week counted, the last on the left; I climb past the ones I beat */
function finishFrames(beat: RecapBeat, recap: WeekRecap, space: WallSpace): WallFrame[] {
  const {place: mine, field, settledBets} = recap;
  if (mine === null) {
    const height = Math.min(20, Math.round((space.bottom - space.top) * 0.4));
    const top = Math.round((space.top + space.bottom - height) / 2);
    const words = settledBets ? beat.figure : 'ZZZ';
    const ink = settledBets ? INK.white : INK.blue;
    return [
      {
        at: 0,
        from: null,
        picture: paint(space, (grid) => void grid.words(words, {middle: MIDDLE, top, width: 44, height}, ink)),
      },
    ];
  }
  const head = heading(space);
  const crownRoom = mine === 1 && head.sceneHeight > 24 ? CROWN.length + 3 : 0;
  const climb = field.toReversed();
  const goal = field.length - mine;
  const range: [number, number] = [climb[0], climb.at(-1)!];
  const at = (reached: number, isThere: boolean) =>
    paint(
      space,
      (grid) => void head.write(grid, place(field.length - reached)),
      (grid) => {
        if (isThere && crownRoom) grid.sprite(MIDDLE - 10, head.sceneTop, CROWN, INK.white);
      },
      skyline(
        climb.map((value, index) => ({
          value,
          ink: index === reached ? INK.canary : index < reached ? INK.white : INK.blue,
        })),
        range,
        space.bottom,
        head.sceneHeight - crownRoom,
      ),
    );
  const steps = [
    ...new Set(Array.from({length: MOST_STEPS}, (_, step) => Math.round((goal * step) / (MOST_STEPS - 1)))),
  ];
  return steps.map((reached, step) => {
    const column = Math.round(MIDDLE + ((reached + 0.5) / field.length - 0.5) * 46);
    const isThere = step === steps.length - 1;
    // each step a little later than the one before it: it slows down as it gets there
    const seconds = step === 0 ? 0 : 1 + (step - 1) * 0.6 + step ** 2 * 0.06;
    return {
      ...{at: seconds, from: step ? [column, space.bottom - 4] : null},
      ...{force: isThere && step ? 1.2 : 0, picture: at(reached, isThere)},
    };
  });
}

function winnerFrames(beat: RecapBeat, space: WallSpace): WallFrame[] {
  const height = Math.max(11, Math.min(18, Math.round((space.bottom - space.top) * 0.3)));
  const top = Math.round((space.top + space.bottom - height - CROWN.length - 4) / 2);
  const amount = (grid: FlapGrid) =>
    void grid.words(beat.figure, {middle: MIDDLE, top: top + CROWN.length + 4, width: WIDEST, height}, INK.white);
  const crown = (row: number) => (grid: FlapGrid) => grid.sprite(MIDDLE - 10, row, CROWN, INK.white);
  return [
    {at: 0, from: null, picture: paint(space, amount)},
    {at: 1.2, from: [MIDDLE, top + 6], force: 1, picture: paint(space, amount, crown(top))},
  ];
}

const STEP = {width: 7, height: 5, shown: 7};
/** the season's table, or the Plate's, as a staircase: I walk from last week's step to this week's */
function seasonFrames(
  {rank, previousRank, members}: {rank: number; previousRank: number | null; members: number},
  space: WallSpace,
): WallFrame[] {
  const head = heading(space);
  const before = previousRank ?? rank;
  const shown = Math.min(STEP.shown, members);
  const height = Math.max(1, Math.min(STEP.height, Math.floor((head.sceneHeight - PERSON.length - 3) / shown)));
  // the walk in the middle of what is seen of it
  const far = Math.max(1, Math.min(members - shown + 1, Math.round((rank + before) / 2) - Math.floor(shown / 2)));
  const top = (number: number) => Math.max(far, Math.min(far + shown - 1, number));
  const left = Math.round(MIDDLE - (shown * STEP.width) / 2);
  const at = (number: number) =>
    paint(
      space,
      (grid) => void head.write(grid, place(number)),
      (grid) => {
        for (let step = 0; step < shown; step++) {
          const tall = 3 + step * height;
          const isMine = far + shown - 1 - step === top(number);
          grid.box(left + step * STEP.width, space.bottom - tall, STEP.width - 1, tall, isMine ? INK.white : INK.blue);
          if (isMine)
            grid.sprite(left + step * STEP.width + 0, space.bottom - tall - PERSON.length, PERSON, INK.canary);
        }
      },
    );
  const moves = Math.abs(before - rank);
  const seconds = Math.min(0.45, 1.6 / Math.max(1, moves));
  return Array.from({length: moves + 1}, (_, move) => {
    const number = before + Math.sign(rank - before) * move;
    const step = far + shown - 1 - top(number);
    const from: [number, number] = [left + step * STEP.width + 3, space.bottom - 6 - step * height];
    return {
      at: move ? 1.1 + (move - 1) * seconds : 0,
      from: move ? from : null,
      force: move ? 0.5 : 0,
      picture: at(number),
    };
  });
}

function matchFrames(recap: WeekRecap, space: WallSpace): WallFrame[] {
  const {profit, opponentProfit, isWon} = recap.match!;
  const head = heading(space);
  const room = head.sceneHeight - CROWN.length - 2;
  const range: [number, number] = [Math.min(profit, opponentProfit, 0) - 100, Math.max(profit, opponentProfit)];
  const tall = (value: number) => Math.max(3, Math.round(share(value, ...range) * room));
  const at = (mine: number, theirs: number, isOver: boolean) =>
    paint(space, (grid) => {
      head.write(grid, signedChips(profit));
      grid.box(4, space.bottom - mine, 21, mine, INK.canary);
      grid.box(27, space.bottom - theirs, 21, theirs, INK.white);
      if (isOver)
        grid.sprite(isWon ? 4 : 27, space.bottom - (isWon ? mine : theirs) - CROWN.length - 2, CROWN, INK.white);
    });
  const level = Math.min(tall(profit), tall(opponentProfit));
  const column = isWon ? 14 : 37;
  return [
    {at: 0, from: null, picture: at(level, level, false)},
    {at: 1.2, from: [column, space.bottom], force: 0.8, picture: at(tall(profit), tall(opponentProfit), false)},
    {at: 2.1, from: [column, head.sceneTop], force: 1, picture: at(tall(profit), tall(opponentProfit), true)},
  ];
}

export function framesFor(beat: RecapBeat, recap: WeekRecap, space: WallSpace): WallFrame[] {
  switch (beat.kind) {
    case 'story':
      return storyFrames(recap, space);
    case 'best':
    case 'worst':
      return ticketFrames(beat, recap, space);
    case 'swing':
      return swingFrames(recap, space);
    case 'finish':
      return finishFrames(beat, recap, space);
    case 'winner':
      return winnerFrames(beat, space);
    case 'season':
      return seasonFrames(recap.season!, space);
    case 'plate':
      return seasonFrames(recap.plate!, space);
    case 'match':
      return matchFrames(recap, space);
  }
}
/** the picture a beat rests on */
export const lastPicture = (beat: RecapBeat, recap: WeekRecap, space: WallSpace) =>
  framesFor(beat, recap, space).at(-1)!.picture;
