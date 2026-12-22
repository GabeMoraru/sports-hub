/* A username set on the big board, which is nine letters wide: one line, or two broken where the name itself breaks. */
export const WALL_LETTERS = 9;

/** places a name reads as two words: after an underscore, before a capital or a number */
function breaksIn(username: string): number[] {
  const breaks: number[] = [];
  for (let at = 1; at < username.length; at++) {
    const [before, after] = [username[at - 1], username[at]];
    const isWordStart = /[A-Z]/.test(after) && !/[A-Z]/.test(before);
    const isNumberStart = /\d/.test(after) && !/\d/.test(before);
    if (before === '_' || isWordStart || isNumberStart) breaks.push(at);
  }
  return breaks;
}

export function wallLines(username: string): string[] {
  if (username.length <= WALL_LETTERS) return [username];
  const middle = username.length / 2;
  const fits = (at: number) => at <= WALL_LETTERS && username.length - at <= WALL_LETTERS;
  const at =
    breaksIn(username)
      .filter(fits)
      .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0] ?? Math.ceil(middle);
  return [username.slice(0, at), username.slice(at)];
}
