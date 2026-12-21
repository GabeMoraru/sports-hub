/* What each flap on the champion's board turns through, and when. The whole wall runs at once, settles from the middle
   out, spells CHAMPION, then the name a letter at a time; a last wave rolls out from it. Times are milliseconds. */
import {glyphIndex} from './bracketGlyphs.ts';

export const BLACK = 0;
/** 1 is ivory, or canary when the champion is the one looking */
export const PRIZE = 1;

export interface Face {
  glyph: number;
  palette: number;
}
interface Turn {
  startsAt: number;
  lasts: number;
  face: Face;
}
export interface WallCell {
  column: number;
  row: number;
  turns: Turn[];
}
export interface Wall {
  cells: WallCell[];
  /** the name is up */
  landsAt: number;
  endsAt: number;
}

const RIFFLE_MS = 58;
const LAST_TURN_MS = 210;
const TITLE_AT = 1500;
const NAME_AT = 2450;
const LETTER_MS = 85;
const WAVE_MS = 60;

const blank: Face = {glyph: 0, palette: BLACK};
const anyLetter = () => ({glyph: 1 + Math.floor(Math.random() * 62), palette: BLACK});

/** `rows`: what each visible row says; the name's rows are in the prize color from edge to edge */
export function planWall(
  rows: {text: string; isName: boolean}[],
  letters: number,
  {columnsBeside, rowsBeside}: {columnsBeside: number; rowsBeside: number},
): Wall {
  const cells: WallCell[] = [];
  const nameRows = rows.flatMap(({isName}, row) => (isName ? [row] : []));
  const middleRow = (nameRows[0] + nameRows[nameRows.length - 1]) / 2;
  let nameLandsAt = 0;
  for (let row = -rowsBeside; row < rows.length + rowsBeside; row++)
    for (let column = -columnsBeside; column < letters + columnsBeside; column++) {
      const {text = '', isName = false} = rows[row] ?? {};
      const letter = text[column] ?? ' ';
      const fromMiddle = Math.hypot(column - letters / 2, (row - middleRow) * 1.3);
      const place = Math.max(0, Math.min(letters, column));
      const landsAt = isName
        ? NAME_AT + (nameRows.indexOf(row) * letters + place) * LETTER_MS
        : letter !== ' '
          ? TITLE_AT + place * LETTER_MS
          : 620 + fromMiddle * 95;
      if (isName) nameLandsAt = Math.max(nameLandsAt, landsAt);
      const turns: Turn[] = [];
      const lastStart = landsAt - LAST_TURN_MS;
      const riffles = Math.floor((lastStart - fromMiddle * 28) / RIFFLE_MS);
      for (let turn = riffles; turn > 0; turn--)
        turns.push({startsAt: lastStart - turn * RIFFLE_MS, lasts: RIFFLE_MS, face: anyLetter()});
      const face = {glyph: glyphIndex(letter), palette: isName ? PRIZE : BLACK};
      turns.push({startsAt: lastStart, lasts: LAST_TURN_MS, face});
      cells.push({column, row, turns});
    }
  // the wave: every flap around the name shows the prize color once as it passes
  for (const cell of cells) {
    if (rows[cell.row]?.isName) continue;
    const settled = cell.turns[cell.turns.length - 1].face;
    const fromName = Math.min(...nameRows.map((row) => Math.abs(row - cell.row)));
    const startsAt = nameLandsAt + 80 + fromName * 2.2 * WAVE_MS + Math.abs(cell.column - letters / 2) * 22;
    cell.turns.push(
      {startsAt, lasts: 130, face: {glyph: settled.glyph, palette: PRIZE}},
      {startsAt: startsAt + 300, lasts: LAST_TURN_MS, face: settled},
    );
  }
  const endsAt = Math.max(...cells.map(({turns}) => turns[turns.length - 1].startsAt)) + LAST_TURN_MS;
  return {cells, landsAt: nameLandsAt, endsAt};
}

/** a cell at a moment: the face going, the face coming, and how far the leaf has fallen, 0 to 1 */
export function cellAt({turns}: WallCell, time: number): {from: Face; to: Face; fallen: number} {
  let from = blank;
  for (const {startsAt, lasts, face} of turns) {
    if (time < startsAt) break;
    const progress = (time - startsAt) / lasts;
    if (progress < 1) return {from, to: face, fallen: fall(progress, lasts === LAST_TURN_MS)};
    from = face;
  }
  return {from, to: from, fallen: 1};
}

/** it falls faster and faster; the last one lands and bounces once */
function fall(progress: number, isLast: boolean): number {
  if (!isLast) return progress * progress;
  const LANDS = 0.6;
  if (progress < LANDS) return (progress / LANDS) ** 2;
  const bounce = (progress - LANDS) / (1 - LANDS);
  return 1 - 0.09 * Math.sin(Math.PI * bounce);
}
