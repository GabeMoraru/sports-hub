/* Where every slip lies in each picture of the turnover, worked out for any number of members and any screen. Plain
   geometry in CSS px from the middle of the screen, y up; scenes/turnover.ts moves the slips there. */
import {allInLandsAt, NEXT_IN_STACK_SECONDS, TURN_AT, TURN_SECONDS, WAVE_SECONDS} from './timing.ts';
import type {NamedSlip, Picture, TableSlip} from './pictures.ts';

/** a slip's height over its width */
export const SLIP_SHAPE = 0.62;
/** the line with the name and the stake, as a share of the height: what shows of a slip under others */
export const NAME_LINE = 0.27;
/** what is left free for the heading over each side of a split, and for the chips under it */
const SPLIT_HEADING = 50;
/** under this many px there is a small phone, or large text: smaller chips leave the names their room */
const LOW_TABLE = 330;
/** px a chip's radius takes up, nearly; and the room a stack of them needs */
const chipSize = (height: number, usual: number) => (height < LOW_TABLE ? 19 : usual);
const roomForChips = (scale: number) => 20 + scale * 3;

export interface Area {
  width: number;
  height: number;
  /** px at the top and the foot that something else covers */
  top: number;
  bottom: number;
  /** how much larger than usual type is set on this phone */
  typeScale: number;
}
export type Print = 'stake' | 'named' | 'large';
export interface Lie {
  id: string;
  x: number;
  y: number;
  width: number;
  /** radians */
  tilt: number;
  /** its place among the slips it lies on */
  layer: number;
  isFaceUp: boolean;
  print: Print;
  /** all that is on it, for a slip that stands for others: "and 5 more" */
  words?: string;
  /** seconds from the start of the picture until it sets off, and how long it takes */
  delay: number;
  seconds: number;
}
/** where chips stand: the middle of their foot, and how wide they may */
export interface ChipPlace {
  x: number;
  y: number;
  width: number;
  chips: number;
  scale: number;
  delay: number;
}

const MARGIN = 14;
/** crooked, the same way every time */
const lean = (seed: number, size: number) => Math.sin(seed * 12.9898 + 4.1) * size;
const roomOf = ({width, height, top, bottom}: Area) => ({
  width: width - MARGIN * 2,
  height: height - top - bottom - MARGIN * 2,
  // the middle of what is free, from the middle of the screen
  middle: (bottom - top) / 2,
});

const mostInStack = (members: number) => (members <= 12 ? 6 : members <= 25 ? 5 : 3);
/** the slips of each stack there is room for */
export const shownStacks = (stacks: readonly TableSlip[][]) =>
  stacks.map((slips) => slips.slice(0, mostInStack(stacks.length)));

/** the whole table, a stack a member. Face down each stack is squared up; face up it is dealt out downwards. */
export function wallOf(stacks: readonly TableSlip[][], area: Area, isFaceUp: boolean): Lie[] {
  const {width, height, middle} = roomOf(area);
  const deepest = Math.max(...stacks.map((slips) => slips.length));
  const spread = 0.36;
  const fit = (columns: number) => {
    const rows = Math.ceil(stacks.length / columns);
    const across = (width / columns) * 0.88;
    const down = ((height / rows) * 0.92) / (SLIP_SHAPE * (1 + spread * (deepest - 1)));
    return {columns, rows, size: Math.min(across, down, 150)};
  };
  const {columns, rows, size} = Array.from({length: Math.min(9, stacks.length)}, (_, index) => fit(index + 1)).reduce(
    (best, one) => (one.size > best.size ? one : best),
  );
  const cell = {width: width / columns, height: height / rows};
  return stacks.flatMap((slips, member) => {
    const row = Math.floor(member / columns);
    const inRow = Math.min(columns, stacks.length - row * columns);
    const x = ((member % columns) - (inRow - 1) / 2) * cell.width;
    const y = middle + height / 2 - (row + 0.5) * cell.height;
    // the wave runs from the top left corner to the far one
    const along = (x / width + 0.5 + (row + 0.5) / rows) / 2;
    return slips.map((slip, index): Lie => {
      const seed = member * 7 + index;
      const down = (index - (slips.length - 1) / 2) * size * SLIP_SHAPE * spread;
      return {
        id: slip.id,
        x: x + (isFaceUp ? lean(seed, 1.5) : lean(seed, size * 0.03)),
        y: y - (isFaceUp ? down : lean(seed + 3, size * 0.03)),
        width: size,
        tilt: lean(seed + 1, isFaceUp ? 0.025 : 0.07),
        // the top slip turns first and is the one the others are dealt over
        layer: isFaceUp ? index : slips.length - index,
        isFaceUp,
        print: 'stake',
        delay: isFaceUp ? TURN_AT + along * WAVE_SECONDS + index * NEXT_IN_STACK_SECONDS : along * 0.3,
        seconds: isFaceUp ? TURN_SECONDS : 0.45,
      };
    });
  });
}

export const MORE = 'more ';
interface Column {
  x: number;
  width: number;
  top: number;
  height: number;
}
const mostInColumn = (width: number, height: number) =>
  Math.max(2, 1 + Math.floor((height - width * SLIP_SHAPE) / (width * SLIP_SHAPE * NAME_LINE)));
const fanHeight = (slips: number, width: number) => width * SLIP_SHAPE * (1 + (slips - 1) * NAME_LINE);

/** a pile fanned downwards, so every name shows; what there is no room for is one slip that says how many */
function fanned(pile: readonly NamedSlip[], {x, width, top, height}: Column, moreId: string, from: number): Lie[] {
  const slipHeight = width * SLIP_SHAPE;
  const line = slipHeight * NAME_LINE;
  const most = mostInColumn(width, height);
  // the ones at the end lie on top
  const left = pile.length > most ? pile.length - most + 1 : 0;
  const ids = [...(left ? [moreId] : []), ...pile.slice(left).map(({id}) => id)];
  return ids.map((id, index) => ({
    id,
    x: x + lean(index + from, 3),
    y: top - slipHeight / 2 - index * line,
    width,
    tilt: lean(index * 3 + from, 0.022),
    layer: index,
    isFaceUp: true,
    print: 'named',
    words: id === moreId ? `and ${left} more` : undefined,
    delay: 0.12 + index * Math.min(0.07, 0.6 / ids.length),
    seconds: 0.75,
  }));
}

export function sharedPile(pile: readonly NamedSlip[], area: Area): Lie[] {
  const {width, height, middle} = roomOf(area);
  const column = (columns: number) => {
    const across = Math.min(260, width / columns - 8);
    return {across, fits: pile.length <= mostInColumn(across, height) * columns};
  };
  const isOne = column(1).fits;
  const {across} = column(isOne ? 1 : 2);
  const half = isOne ? pile.length : Math.ceil(pile.length / 2);
  const taken = fanHeight(Math.min(half, mostInColumn(across, height)), across);
  const place = {width: across, top: middle + taken / 2, height};
  if (isOne) return fanned(pile, {...place, x: 0}, MORE + 'left', 0);
  return [
    ...fanned(pile.slice(0, half), {...place, x: -width / 4}, MORE + 'left', 0),
    ...fanned(pile.slice(half), {...place, x: width / 4}, MORE + 'right', 40),
  ];
}

export function splitPiles(
  sides: readonly {pile: NamedSlip[]; chips: number}[],
  area: Area,
): {slips: Lie[]; chips: ChipPlace[]; headingTop: number} {
  const {width, height, middle} = roomOf(area);
  const heading = SPLIT_HEADING * area.typeScale;
  const scale = chipSize(height, 30);
  const chipsRoom = roomForChips(scale);
  const pileHeight = height - heading - chipsRoom;
  const across = Math.min(200, width / 2 - 10, (pileHeight / SLIP_SHAPE) * 0.8);
  const deepest = Math.max(...sides.map(({pile}) => pile.length));
  const taken = fanHeight(Math.min(deepest, mostInColumn(across, pileHeight)), across);
  // both piles start on one line, right under their headings; the chips stand under the longer one
  const top = middle + (heading + taken + chipsRoom) / 2 - heading;
  const at = (side: number) => (side ? 1 : -1) * (width / 4);
  return {
    slips: sides.flatMap(({pile}, side) =>
      fanned(pile, {x: at(side), width: across, top, height: pileHeight}, MORE + (side ? 'right' : 'left'), side * 40),
    ),
    chips: sides.map(({chips}, side) => ({
      x: at(side),
      y: top - taken - chipsRoom + 20,
      width: width / 2 - 8,
      chips,
      scale,
      delay: 0.75,
    })),
    /** px from the top of the screen */
    headingTop: area.height / 2 - top - heading,
  };
}

export function bigSlips(slips: readonly (NamedSlip & {chips: number})[], area: Area) {
  const {width, height, middle} = roomOf(area);
  const scale = chipSize(height, 24);
  const chipsRoom = roomForChips(scale);
  const pileHeight = height - chipsRoom;
  // what each went all in on shows as well as who it was
  const step = 0.62;
  const across = Math.min(320, width * 0.86, pileHeight / (SLIP_SHAPE * (1 + step * (slips.length - 1))));
  const slipHeight = across * SLIP_SHAPE;
  const taken = slipHeight * (1 + step * (slips.length - 1));
  const top = middle + (taken + chipsRoom) / 2;
  const lies = slips.map(({id}, index): Lie => ({
    id,
    x: lean(index + 2, 8),
    y: top - slipHeight / 2 - index * slipHeight * step,
    width: across,
    tilt: lean(index + 5, 0.045),
    layer: index,
    isFaceUp: true,
    print: 'large',
    delay: allInLandsAt(index) - 0.55,
    seconds: 0.55,
  }));
  const chips = slips.map(({chips: stake}, index): ChipPlace => ({
    x: (index - (slips.length - 1) / 2) * (width / 3),
    y: top - taken - chipsRoom + 18,
    width: width / 3 - 8,
    chips: stake,
    scale,
    delay: allInLandsAt(index),
  }));
  return {slips: lies, chips};
}

export function liesFor(picture: Picture, area: Area): {slips: Lie[]; chips: ChipPlace[]} {
  if (picture.kind === 'shared') return {slips: sharedPile(picture.pile, area), chips: []};
  if (picture.kind === 'split') return splitPiles(picture.sides, area);
  if (picture.kind === 'allIns') return bigSlips(picture.slips, area);
  return {slips: [], chips: []};
}
