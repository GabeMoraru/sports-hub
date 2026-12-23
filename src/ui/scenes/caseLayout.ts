/* Where each trophy stands in the case, and one held up out of it. Apart from their outlines (trophyShapes.ts), which
   Home draws too: this only loads with the case. */
import {OUTLINES} from './trophyShapes.ts';

export interface Place {
  /** the middle, and the size the outline is drawn at, in CSS px from the case's top left */
  x: number;
  y: number;
  width: number;
  height: number;
}
/** how many places this season has, how many past seasons stand under it, and how large their words are set (1: usual) */
export interface CaseCounts {
  textScale: number;
  season: number;
  past: number;
}
export interface CaseLayout {
  height: number;
  ticket: Place;
  /** three to a shelf: this season's, then the past seasons' */
  places: Place[];
  /** where each shelf's edge runs, under what stands on it */
  shelves: number[];
  /** the top of the line that says the past seasons start; null without any */
  pastHeading: number | null;
}

/** the solid cup (cupShape.ts), in the units of its outline. Kept here, away from three.js: the page asks for it too */
export const CUP_HEIGHT = 203;
/** a trophy held up: how wide, and how far down the case its middle is. Its story starts under it (HELD_FOOT). */
export const HELD = {width: 210, middle: 142};
export const HELD_FOOT = HELD.middle + HELD.width * 0.55 + 14;

const PADDING = 12;
const SHELF_GAP = 18;
/** two or three lines under each place */
const LABEL_HEIGHT = 72;
const PAST_HEADING_HEIGHT = 40;

export function layoutCase(width: number, {season, past, textScale}: CaseCounts): CaseLayout {
  const inner = Math.max(1, width - PADDING * 2);
  const ticketShape = OUTLINES.seasonTicket;
  const ticketHeight = (inner * ticketShape.height) / ticketShape.width;
  const column = inner / 3;
  const pieceWidth = Math.min(column - 18, 96);
  const pieceHeight = pieceWidth * 1.1;
  const rowHeight = SHELF_GAP + pieceHeight + LABEL_HEIGHT * textScale ** 1.6;
  const firstRow = PADDING + ticketHeight;
  const seasonRows = Math.ceil(season / 3);
  const rows = seasonRows + Math.ceil(past / 3);
  /** the top of a shelf's space: past seasons start a new shelf, under their heading */
  const rowTop = (row: number) => firstRow + row * rowHeight + (row < seasonRows ? 0 : PAST_HEADING_HEIGHT);
  const placeAt = (row: number, index: number): Place => ({
    x: PADDING + column * (index + 0.5),
    y: rowTop(row) + SHELF_GAP + pieceHeight / 2,
    width: pieceWidth,
    height: pieceHeight,
  });
  return {
    height: rowTop(rows - 1) + rowHeight,
    ticket: {x: width / 2, y: PADDING + ticketHeight / 2, width: inner, height: ticketHeight},
    places: [
      ...Array.from({length: season}, (_, index) => placeAt(Math.floor(index / 3), index % 3)),
      ...Array.from({length: past}, (_, index) => placeAt(seasonRows + Math.floor(index / 3), index % 3)),
    ],
    shelves: Array.from({length: rows}, (_, row) => rowTop(row) + SHELF_GAP + pieceHeight + 5),
    pastHeading: past ? firstRow + seasonRows * rowHeight : null,
  };
}
