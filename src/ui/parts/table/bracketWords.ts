/* What a bracket's rounds are called, by how many rounds are left after them. */
export const ROUND_NAMES = ['Final', 'Semifinals', 'Quarterfinals'];
const MATCH_NAMES = ['final', 'semifinal', 'quarterfinal'];
/** one match of a round: "semifinal" */
export const matchName = (round: number, rounds: number) => MATCH_NAMES[rounds - round] ?? `round ${round}`;
/** where a round is played: "the semifinals", "the final" */
export const inRound = (round: number, rounds: number) =>
  `the ${(ROUND_NAMES[rounds - round] ?? `round ${round}`).toLowerCase()}`;
export const capital = (words: string) => words[0].toUpperCase() + words.slice(1);
