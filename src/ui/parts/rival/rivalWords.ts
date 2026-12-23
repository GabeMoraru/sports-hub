/* What is said of a rival of the week, before it and after. Usernames as typed. */
import type {RivalShow, RivalVerdict} from '../../../app/rival.svelte.ts';
import {recordWords} from '../figures.ts';

type Series = {wins: number; losses: number; ties: number};

/** "You lead moose 3-2", "moose leads 3-2", "Even with moose at 2-2"; '' before we have met */
export function seriesWith(username: string, {wins, losses, ties}: Series): string {
  if (wins + losses + ties === 0) return '';
  if (wins === losses) return `Even with ${username} at ${recordWords({wins, losses, ties})}`;
  if (wins > losses) return `You lead ${username} ${recordWords({wins, losses, ties})}`;
  return `${username} leads ${recordWords({wins: losses, losses: wins, ties})}`;
}

/** "moose", "moose and zed" */
const together = (names: readonly string[]) => names.join(' and ');

export function drawTitle(names: readonly string[]): string {
  return names.length > 1 ? `${together(names)} are your rivals this week` : `${names[0]} is your rival this week`;
}
export function drawText(names: readonly string[], show: Extract<RivalShow, {kind: 'draw'}>): string {
  const series = show.rivals.map((rival, index) => seriesWith(names[index], rival.series)).filter(Boolean);
  const [first] = series;
  if (!first) return 'You haven’t both counted a week before. The higher profit takes the first one.';
  return `${together(series)}. The higher profit takes the week.`;
}

/** `isLeadShown`: the series has just turned over to a lead of mine */
export function verdictTitle(names: readonly string[], {rivals}: RivalVerdict, isLeadShown: boolean): string {
  const who = (outcome: string) => together(names.filter((_, index) => rivals[index].outcome === outcome));
  if (rivals.length === 1 && isLeadShown) return `You take the lead over ${names[0]}`;
  return [
    who('won') && `You beat ${who('won')}`,
    who('lost') && `${who('lost')} beat you`,
    who('tied') && `Level with ${who('tied')}`,
  ]
    .filter(Boolean)
    .join('. ');
}
export function verdictText(names: readonly string[], {mine, rivals}: RivalVerdict): string {
  const sentences = rivals.flatMap(({theirs, after}, index) => {
    const isByCount = mine.isCounted !== theirs.isCounted;
    const why = mine.isCounted ? 'Your week counted and theirs didn’t' : 'Their week counted and yours didn’t';
    return [isByCount && why, seriesWith(names[index], after)].filter(Boolean);
  });
  return [...new Set(sentences)].map((sentence) => sentence + '.').join(' ');
}
