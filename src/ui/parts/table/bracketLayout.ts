/* Where a bracket's matches stand on a phone. The two halves run toward each other: the top half down, the bottom half
   up, and the final waits in the middle. Plain geometry, in px; BracketTree.svelte draws it. */
import type {PlayoffMatch} from '../../../model/types.ts';

export interface PlacedMatch {
  match: PlayoffMatch;
  x: number;
  y: number;
  width: number;
  height: number;
  size: 'half' | 'wide' | 'final';
  /** the gap where the round's name goes, above its first plate; null under the final */
  hasLabel: boolean;
}
export interface BracketLayout {
  height: number;
  placed: PlacedMatch[];
}

const PLATE_HEIGHT = {half: 94, wide: 92, final: 112};
const GAP = 32;
const COLUMN_GAP = 10;
/** the room above the first plates, for their round's name */
const TOP = 26;

/** `scale`: how much larger than usual the text is set */
export function layoutOf(bracket: readonly PlayoffMatch[], width: number, scale = 1): BracketLayout {
  const lastRound = Math.max(...bracket.map((match) => match.round));
  const inRound = (round: number) => bracket.filter((match) => match.round === round);
  const rows: {matches: PlayoffMatch[]; size: PlacedMatch['size']; hasLabel: boolean}[] = [];
  const sizeOf = (matches: PlayoffMatch[]) => (matches.length > 1 ? 'half' : 'wide');
  for (let round = 1; round < lastRound; round++) {
    const matches = inRound(round).slice(0, inRound(round).length / 2);
    rows.push({matches, size: sizeOf(matches), hasLabel: true});
  }
  rows.push({matches: inRound(lastRound), size: 'final', hasLabel: true});
  for (let round = lastRound - 1; round >= 1; round--) {
    const matches = inRound(round).slice(inRound(round).length / 2);
    rows.push({matches, size: sizeOf(matches), hasLabel: false});
  }
  const placed: PlacedMatch[] = [];
  let y = TOP;
  for (const {matches, size, hasLabel} of rows) {
    const height = PLATE_HEIGHT[size] * scale;
    const plateWidth =
      size === 'half'
        ? (width - COLUMN_GAP) / 2
        : size === 'final'
          ? width
          : Math.min(width, Math.max(260, width * 0.76));
    matches.forEach((match, index) => {
      const x = size === 'half' ? index * (plateWidth + COLUMN_GAP) : (width - plateWidth) / 2;
      placed.push({match, x, y, width: plateWidth, height, size, hasLabel: hasLabel && index === 0});
    });
    y += height + GAP;
  }
  return {height: y - GAP, placed};
}

export type Point = readonly [x: number, y: number];
/** the corners of the line from one plate to the next one in: out of the side facing the middle, across, and in */
export function linkCorners(from: PlacedMatch, to: PlacedMatch): Point[] {
  const isDown = to.y > from.y;
  const startX = from.x + from.width / 2;
  const endX = to.x + to.width / 2;
  const startY = isDown ? from.y + from.height : from.y;
  const endY = isDown ? to.y : to.y + to.height;
  const middleY = (startY + endY) / 2;
  return [
    [startX, startY],
    [startX, middleY],
    [endX, middleY],
    [endX, endY],
  ];
}
export const linkPath = (from: PlacedMatch, to: PlacedMatch) => 'M' + linkCorners(from, to).join('L');
