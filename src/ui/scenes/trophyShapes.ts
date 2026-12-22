/* The trophies' outlines and where each stands in the case. Plain numbers and SVG path data, so the 3D scene
   (trophyCase.ts), its printed art (trophyArt.ts) and the page around it (TrophyCase.svelte) all agree. */
export type TrophyShape = 'seasonTicket' | 'bestWeek' | 'longshot' | 'parlay' | 'allIn' | 'playoffs' | 'champion';

export interface TrophyOutline {
  width: number;
  height: number;
  /** drawn one over the other; each is cut by the even-odd rule, so an inner outline is a hole */
  layers: string[];
}

const at = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;

/** a race rosette's pleated edge */
function pleatedCircle(centerX: number, centerY: number, radius: number, pleats: number): string {
  const points = Array.from({length: pleats * 8}, (_, step) => {
    const angle = (step / (pleats * 8)) * Math.PI * 2;
    const reach = radius + 4.5 * Math.cos(angle * pleats);
    return at(centerX + Math.cos(angle) * reach, centerY + Math.sin(angle) * reach);
  });
  return `M${points.join('L')}Z`;
}
const circle = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;

/** a small ticket with a bite out of each side, turned about the foot of the fan */
function fannedTicket(degrees: number): string {
  const [footX, footY] = [100, 250];
  const turn = (degrees * Math.PI) / 180;
  const place = (x: number, y: number) => {
    const [dx, dy] = [x - footX, y - footY];
    return at(footX + dx * Math.cos(turn) - dy * Math.sin(turn), footY + dx * Math.sin(turn) + dy * Math.cos(turn));
  };
  return (
    `M${place(52, 40)}L${place(148, 40)}L${place(148, 118)}A9 9 0 0 0 ${place(148, 136)}L${place(148, 200)}` +
    `L${place(52, 200)}L${place(52, 136)}A9 9 0 0 0 ${place(52, 118)}Z`
  );
}

export const TICKET_STUB_AT = 484;
export const OUTLINES: Record<TrophyShape, TrophyOutline> = {
  seasonTicket: {
    width: 660,
    height: 300,
    layers: [
      `M10 0H${TICKET_STUB_AT - 14}A14 14 0 0 0 ${TICKET_STUB_AT + 14} 0H650A10 10 0 0 1 660 10V290A10 10 0 0 1 650 300` +
        `H${TICKET_STUB_AT + 14}A14 14 0 0 0 ${TICKET_STUB_AT - 14} 300H10A10 10 0 0 1 0 290V10A10 10 0 0 1 10 0Z`,
    ],
  },
  bestWeek: {
    width: 200,
    height: 220,
    layers: [
      'M58 140L40 214L70 202L90 217L104 150Z',
      'M142 140L160 214L130 202L110 217L96 150Z',
      pleatedCircle(100, 90, 82, 20),
    ],
  },
  longshot: {
    width: 200,
    height: 220,
    layers: [
      'M22 12C8 60 6 116 28 160C44 192 70 208 100 208C130 208 156 192 172 160C194 116 192 60 178 12L136 12' +
        'C150 62 148 106 134 134C126 152 114 160 100 160C86 160 74 152 66 134C52 106 50 62 64 12Z',
      'M10 78H190A8 8 0 0 1 198 86V130A8 8 0 0 1 190 138H10A8 8 0 0 1 2 130V86A8 8 0 0 1 10 78Z',
    ],
  },
  parlay: {width: 200, height: 220, layers: [fannedTicket(-17), fannedTicket(17), fannedTicket(0)]},
  allIn: {width: 200, height: 220, layers: [circle(100, 110, 94)]},
  playoffs: {width: 200, height: 220, layers: ['M20 48L196 110L20 172Z', 'M4 34H22V186H4Z']},
  champion: {
    width: 200,
    height: 220,
    layers: [
      'M46 34C16 34 8 56 14 82C20 108 42 122 64 122L62 104C46 102 34 92 31 78C28 62 34 52 50 52Z' +
        'M154 34C184 34 192 56 186 82C180 108 158 122 136 122L138 104C154 102 166 92 169 78C172 62 166 52 150 52Z',
      'M84 132H116V170H84Z',
      'M42 16H158C160 78 150 146 100 146C50 146 40 78 42 16Z',
      'M56 168H144V186H156V212H44V186H56Z',
    ],
  },
};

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
