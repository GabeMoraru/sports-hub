/* Names as holes in paper, the way perforating machines signed tickets: seven dots tall. */
import {FIGURE_COLUMNS, FIGURE_ROWS, FIGURES} from '../lampPanel.ts';

/** seven rows a letter, each a number in base 32 whose bits are the dots */
const LETTERS: Record<string, string> = {
  ...{A: 'EHHVHHH', B: 'UHHUHHU', C: 'EHGGGHE', D: 'UHHHHHU', E: 'VGGUGGV', F: 'VGGUGGG', G: 'EHGNHHF'},
  ...{H: 'HHHVHHH', I: 'E44444E', J: '72222IC', K: 'HIKOKIH', L: 'GGGGGGV', M: 'HRLLHHH', N: 'HPLJHHH'},
  ...{O: 'EHHHHHE', P: 'UHHUGGG', Q: 'EHHHLID', R: 'UHHUKIH', S: 'FGGE11U', T: 'V444444', U: 'HHHHHHE'},
  ...{V: 'HHHHHA4', W: 'HHHLLRH', X: 'HHA4AHH', Y: 'HHA4444', Z: 'V1248GV', _: '000000V'},
};
const rowsOf = (character: string): string =>
  FIGURES[character] ??
  [...LETTERS[character.toUpperCase()]]
    .map((row) => parseInt(row, 32).toString(2).padStart(FIGURE_COLUMNS, '0'))
    .join('');

const ADVANCE = FIGURE_COLUMNS + 1;
/** letters' room between two names */
const BETWEEN = 1;
const lettersIn = (names: readonly string[]) => names.join('').length + (names.length - 1) * BETWEEN;

/** as many names as fit in `letters`, then "+3" for the rest */
export function namesThatFit(names: readonly string[], letters: number): string[] {
  for (let count = names.length; count > 0; count--) {
    const left = names.length - count;
    const said = [...names.slice(0, count), ...(left ? ['+' + left] : [])];
    if (lettersIn(said) <= letters) return said;
  }
  return [];
}

/** one path a letter, each dot a stroke of no length, and how wide it all is, in dots */
export function punchedLetters(names: readonly string[]): {paths: string[]; columns: number} {
  const paths: string[] = [];
  let left = 0;
  for (const name of names) {
    for (const character of name) {
      const dots = [...rowsOf(character)].flatMap((bit, index) =>
        bit === '1' ? [`M${left + (index % FIGURE_COLUMNS) + 0.5} ${Math.floor(index / FIGURE_COLUMNS) + 0.5}h0`] : [],
      );
      paths.push(dots.join(''));
      left += ADVANCE;
    }
    left += BETWEEN * ADVANCE;
  }
  return {paths, columns: left - BETWEEN * ADVANCE - 1};
}
export const PUNCH_ROWS = FIGURE_ROWS;
export const lettersFor = (width: number, pitch: number) => Math.floor((width / pitch + 1) / ADVANCE);
