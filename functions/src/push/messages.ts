/* What each notification says. Results wait to be watched, so nothing here knows how a bet ended: a count is all it is
   given. Short, the app's own words, no exclamation marks, and never an invitation to bet. */
import config from '../../../app.config.ts';
import {pushAddress, type PushMessage, type PushPayload} from '../../../src/model/push.ts';
import type {Bet} from '../../../src/model/types.ts';

export type News =
  | {kind: 'betsRevealed'}
  /** `rival`: whom the member plays next; null when they play nobody */
  | {kind: 'playoffs'; what: 'matchups'; rival: string | null}
  | {kind: 'playoffs'; what: 'champion'};

export const oddsChangedMessage = ({id, legs}: Pick<Bet, 'id' | 'legs'>, seconds: number): PushMessage => ({
  kind: 'oddsChanged',
  title: 'Odds changed',
  body: `${legs.length === 1 ? legs[0].label : 'Your live parlay'}: you have ${seconds} seconds to accept or decline.`,
  tag: 'oddsChanged:' + id,
  path: {screen: 'bets'},
});

export const TEST_MESSAGE: PushMessage = {
  kind: 'test',
  title: 'Notifications are on',
  body: 'This is what one looks like.',
  tag: 'test',
  path: {screen: 'bets'},
};

/**
 * `isHeld`: results of this member's are still unwatched. The app then hides the bracket, so whoever went through and
 * whoever went out are told the same. Null: nothing the app has not shown them already.
 */
export function newsMessage(news: News, isHeld: boolean): PushMessage | null {
  if (news.kind === 'betsRevealed')
    return {
      kind: 'betsRevealed',
      title: 'Betting is closed',
      body: 'Everyone’s bets are visible now.',
      tag: 'betsRevealed',
      path: {screen: 'standings'},
    };
  const about = {kind: 'playoffs', tag: 'playoffs', path: {screen: 'bracket'}} as const;
  if (news.what === 'champion')
    return {...about, title: 'The season has a champion', body: 'The final is settled. See who won it.'};
  if (isHeld) return {...about, title: 'The playoff bracket is set', body: 'See this week’s matchups.'};
  if (news.rival === null) return null;
  return {...about, title: 'Your playoff matchup is set', body: `You play ${news.rival} this week.`};
}

/** `count`: bets settled and not watched. News that waited with them comes along in one sentence. */
export function resultsMessage(count: number, along: PushMessage | null, badge: number | undefined): PushMessage {
  const settled = count === 1 ? '1 bet settled.' : `${count} bets settled.`;
  const rest = along ? `${along.title}.` : count === 1 ? 'See how it went.' : 'See how they went.';
  return {
    kind: 'results',
    title: 'Your results are in',
    body: `${settled} ${rest}`,
    tag: 'results',
    path: {screen: 'result'},
    ...(badge !== undefined && {badge}),
  };
}

export function payloadOf(message: PushMessage): PushPayload {
  const {title, body, tag, path, badge} = message;
  return {
    ...message,
    web_push: 8030,
    ...(badge !== undefined && {app_badge: badge}),
    // silent: the app makes no sound (PRODUCT.md)
    notification: {title, body, tag, lang: 'en', silent: true, navigate: pushAddress(config.siteUrl, path)},
  };
}
