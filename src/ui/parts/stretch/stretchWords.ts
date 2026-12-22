/* The home stretch in words: what a member is chasing, how an open bet stands and what it still needs, and what a score
   has just done to the places. "Now" and "as it stands" are always said: nothing here is a result yet. */
import {memberById, statsOf, gameById, hub} from '../../../app/hub.svelte.ts';
import type {StretchGame} from '../../../app/stretch.svelte.ts';
import {placeChanges, type BetNowState, type PlaceChange, type Runner} from '../../../model/stretch.ts';
import {propProgress, propWords} from '../../../model/propProgress.ts';
import {legStandingNow} from '../../../model/reasons.ts';
import type {BetLeg, Game, Team} from '../../../model/types.ts';
import {count, ordinal, signed} from '../figures.ts';
import {luminance} from '../../../kit/contrast.ts';
import {litTeamColor} from '../../scenes/arenaBoard.ts';
import type {Show} from './show.svelte.ts';

export const nameOf = (memberId: string) => memberById(memberId)?.username ?? 'Someone';
const isMe = (memberId: string) => memberId === hub.memberId;
const placeOf = ({place, isTied}: Pick<Runner, 'place' | 'isTied'>) =>
  place === null ? null : (isTied ? 'tied for ' : '') + ordinal(place);

/** "You’re 2nd, 17 off the lead" */
export function standingWords(runner: Runner, field: readonly Runner[]): string {
  const [who, are, lead] = isMe(runner.memberId)
    ? ['You', 'You’re', 'lead']
    : [nameOf(runner.memberId), `${nameOf(runner.memberId)} is`, 'leads'];
  if (runner.place === null) return `${are} not in it: too few bets, or chips that count, for the week`;
  const others = field.filter((one) => one !== runner && one.place !== null);
  const next = others.reduce<Runner | null>((best, one) => (!best || one.now > best.now ? one : best), null);
  if (runner.place === 1) {
    if (!next) return `${who} ${lead}`;
    if (runner.isTied) return `${who} ${lead}, level with ${nameOf(next.memberId)}`;
    const gap = runner.now - next.now;
    return gap ? `${who} ${lead} by ${gap.toLocaleString('en-US')}` : `${who} ${lead} on the higher seed`;
  }
  const gap = field[0].now - runner.now;
  if (!gap) return `${are} level with ${isMe(field[0].memberId) ? 'you' : nameOf(field[0].memberId)}, behind on seed`;
  return `${are} ${placeOf(runner)}, ${gap.toLocaleString('en-US')} off the lead`;
}

/** what the track is painted in when a team scores: its own color, unless that is close to the track's own dark */
export function floodColor(team: Team): string {
  if (luminance(team.color) > 0.05) return team.color;
  return luminance(team.alternateColor) > 0.05 ? team.alternateColor : litTeamColor(team);
}

const STATE_WORDS: Record<BetNowState, string> = {
  winning: 'Winning now',
  losing: 'Losing now',
  level: 'Level now',
  riding: 'Still riding',
};

const ASKED_WORDS: Record<BetNowState, string> = {
  winning: 'Would be winning',
  losing: 'Would be losing',
  level: 'Would be level',
  riding: 'Still riding',
};
export const stateWords = (state: BetNowState, isAsked: boolean) => (isAsked ? ASKED_WORDS : STATE_WORDS)[state];

/** how one pick stands on the score as it is: "Needs 4 more points". `changed`: a game on a score only asked about */
export function legWords(leg: BetLeg, changed: Game | null = null): string {
  if (leg.result === 'won') return 'Hit';
  if (leg.result !== 'open') return leg.result === 'lost' ? 'Missed' : 'Off the ticket';
  const game = leg.gameId === changed?.id ? changed : gameById(leg.gameId);
  if (!game || game.state === 'scheduled') return 'Hasn’t started';
  const prop = propProgress(leg, statsOf(leg));
  if (prop) return propWords(leg, prop);
  if (leg.marketKind === 'playerProp') return 'Counted at the final';
  return legStandingNow(leg, game) ?? 'No score yet';
}

/** what a score, real or asked about, does to the places: about me first, then the lead */
export function changeWords(changes: readonly PlaceChange[], after: readonly Runner[], who = hub.memberId): string {
  const mine = changes.find(({memberId}) => memberId === who);
  if (mine) {
    const place = placeOf(after.find((one) => one.memberId === mine.memberId)!);
    const [name, up, down] = isMe(mine.memberId)
      ? ['You', 'go up', 'drop']
      : [nameOf(mine.memberId), 'goes up', 'drops'];
    if (mine.to === 1) return `${name} ${isMe(mine.memberId) ? 'take' : 'takes'} the lead`;
    return `${name} ${mine.to < mine.from ? up : down} from ${ordinal(mine.from)} to ${place}`;
  }
  const leader = changes.find(({to}) => to === 1);
  if (leader) return `${nameOf(leader.memberId)} takes the lead`;
  if (!changes.length) return 'No place changes';
  return changes.length === 1 ? '1 place changes' : `${changes.length} places change`;
}

/** the row as VoiceOver reads it */
export function spokenRunner(runner: Runner, isFinal: boolean): string {
  const name = isMe(runner.memberId) ? 'You' : nameOf(runner.memberId);
  const chips = (profit: number) => (profit < 0 ? 'minus ' : 'plus ') + Math.abs(profit).toLocaleString('en-US');
  const place = placeOf(runner) ?? 'not counted';
  if (isFinal || !runner.bets.length) return `${name}, ${place}, ${chips(runner.now)}, all settled`;
  return `${name}, ${place} as it stands, ${chips(runner.now)} if the games ended now, ${chips(runner.settled)} settled, ${runner.riding.toLocaleString('en-US')} riding`;
}

/** the screen's one line of news: what is on stage right now, and whether it is real */
export function headline(show: Show, games: readonly StretchGame[]): {title: string; line: string; isNews: boolean} {
  const {asked, news, winner, live} = show;
  if (show.isReplaying) {
    const day = show.replayedAt && new Date(show.replayedAt).toLocaleDateString([], {weekday: 'long'});
    return {title: day || 'Everyone starts level', line: 'The week so far, settled bets only', isNews: true};
  }
  if (winner) {
    const [who, verb] = isMe(winner.memberId) ? ['You', 'win'] : [nameOf(winner.memberId), 'wins'];
    const what = hub.week?.stage === 'playoffs' ? 'The match' : `Week ${hub.week?.number}`;
    const line = winner.isTied ? `${what}, level at the top` : `${what}, finished ${signed(winner.now)}`;
    return {title: `${who} ${verb}`, line, isNews: true};
  }
  if (asked) {
    const line = changeWords(placeChanges(live, show.runners), show.runners);
    return {title: `What if: ${asked.game[asked.side].abbreviation} ${asked.name}`, line, isNews: false};
  }
  if (news) return {...news, isNews: true};
  if (show.phase === 'settling') return {title: 'The last game is over', line: 'Settling the last bets', isNews: false};
  if (show.phase === 'over') return {title: 'Every bet is settled', line: 'Here is how it ended', isNews: false};
  const riding = live.reduce((sum, {bets}) => sum + bets.length, 0);
  return {
    title: 'If it ended now',
    line: `${count(games.length, 'game')} left, ${count(riding, 'bet')} riding`,
    isNews: false,
  };
}
