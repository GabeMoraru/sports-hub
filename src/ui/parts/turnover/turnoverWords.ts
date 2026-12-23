/* The turnover in words, the same on the table of slips and in its still version. Names, never a judgment: an All In is
   somebody's stake, not a mistake, and nobody is pointed out for having no chips left. */
import type {BeatOf, PickBacked, TurnoverBeat} from '../../../model/turnover.ts';
import {hub, memberById} from '../../../app/hub.svelte.ts';
import {count, ordinal, signed} from '../figures.ts';

export interface BeatWords {
  /** said while the slips are still on their way */
  lead: string;
  headline: string;
  detail: string;
}

const isMe = (memberId: string) => memberId === hub.memberId;
export const nameOf = (memberId: string) => (isMe(memberId) ? 'You' : (memberById(memberId)?.username ?? 'Someone'));
export const chipsOf = ({backers}: PickBacked) => backers.reduce((sum, {chips}) => sum + chips, 0);

/** "moose, zed and 3 more" */
export function namesInLine(memberIds: readonly string[], most = 3): string {
  const names = memberIds.map(nameOf);
  const left = names.length - most;
  // one more name is as short as "and 1 more"
  const said = left > 1 ? [...names.slice(0, most), `${left} more`] : names;
  return said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said.at(-1)}` : said[0];
}

const OUTCOMES = {
  open: 'Still to be decided.',
  won: 'It came in.',
  lost: 'It didn’t come in.',
  mixed: 'It came down to the line each of them took.',
};
const nameWithGame = ({what, gameLabel}: PickBacked) =>
  /^the (over|under)$/.test(what) ? `${what} in ${gameLabel}` : what;

function sharedWords({backers, bettors, outcome, ...pick}: BeatOf<'shared'>): Omit<BeatWords, 'lead'> {
  const what = nameWithGame({...pick, backers});
  const others = backers.filter(({memberId}) => !isMe(memberId));
  const isMine = others.length < backers.length;
  const headline =
    isMine && others.length === 1
      ? `You and ${nameOf(others[0].memberId)} both took ${what}`
      : isMine
        ? `You and ${others.length} others took ${what}`
        : `${backers.length} of ${bettors} took ${what}`;
  const chips = count(chipsOf({...pick, backers}), 'chip');
  return {
    headline,
    detail: `${chips} on it between them. ${OUTCOMES[outcome]}`.replace('them', isMine ? 'you' : 'them'),
  };
}

function splitWords({sides}: BeatOf<'split'>): Omit<BeatWords, 'lead'> {
  const [one, other] = sides;
  const mine = sides.find(({backers}) => backers.some(({memberId}) => isMe(memberId)));
  const isDuel = one.backers.length === 1 && other.backers.length === 1;
  return {
    headline: isDuel
      ? `${nameOf(one.backers[0].memberId)} against ${nameOf(other.backers[0].memberId)} on ${one.gameLabel}`
      : `${one.backers.length} against ${other.backers.length} on ${one.gameLabel}`,
    detail: `${count(chipsOf(one) + chipsOf(other), 'chip')} riding on it.${mine ? ` You’re on ${mine.what}.` : ''}`,
  };
}

function allInWords({allIns}: BeatOf<'allIns'>): Omit<BeatWords, 'lead'> {
  const [biggest] = allIns;
  const chips = count(biggest.chips, 'chip');
  return {
    headline: `${namesInLine(allIns.map(({memberId}) => memberId))} went all in`,
    detail:
      allIns.length === 1
        ? `${chips} on ${biggest.pick}.`
        : `The biggest is ${isMe(biggest.memberId) ? 'yours' : `from ${nameOf(biggest.memberId)}`}: ${chips} on ${biggest.pick}.`,
  };
}

function placeWords({places, open}: BeatOf<'places'>): Omit<BeatWords, 'lead'> {
  const mine = places.find(({memberId}) => isMe(memberId));
  const [first] = places;
  const leaders = places.filter(({place}) => place === 1).map(({memberId}) => memberId);
  const lead =
    leaders.length > 1
      ? `${namesInLine(leaders)} share the lead`
      : `${nameOf(first.memberId)} ${isMe(first.memberId) ? 'lead' : 'leads'}`;
  const isLeading = mine?.place === 1;
  return {
    headline: isLeading ? lead : mine ? `You’re ${mine.isTied ? 'tied for ' : ''}${ordinal(mine.place)}` : lead,
    detail: [
      isLeading || !mine ? `${signed(first.profit)} for the week.` : `${lead} with ${signed(first.profit)}.`,
      open ? `${count(open, 'bet')} still open.` : 'Every bet is settled.',
    ].join(' '),
  };
}

export function wordsFor(beat: TurnoverBeat): BeatWords {
  switch (beat.kind) {
    case 'turn':
      return {
        lead: 'Betting is closed',
        headline: `${count(beat.bets, 'bet')}, face up`,
        detail: `${count(beat.members, 'person', 'people')} put down ${count(beat.chips, 'chip')}. Until now nobody could see anyone else’s stake.`,
      };
    case 'shared':
      return {lead: 'The pick the most people share', ...sharedWords(beat)};
    case 'split':
      return {lead: 'The game with the biggest split', ...splitWords(beat)};
    case 'allIns':
      return {lead: 'Every chip on one bet', ...allInWords(beat)};
    case 'places':
      return {lead: 'Where that leaves everyone', ...placeWords(beat)};
  }
}
