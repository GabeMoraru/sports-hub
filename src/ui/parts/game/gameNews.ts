/* The one line under the arena: what the wall can't say and a bettor needs to know. Null when there is nothing. */
import type {HubState} from '../../../app/hubState.ts';
import type {Game, League} from '../../../model/types.ts';

const MINUTE = 60_000;
const START_NAMES: Record<League, string> = {
  nfl: 'Kickoff',
  ncaaf: 'Kickoff',
  nba: 'Tip-off',
  ncaab: 'Tip-off',
  mlb: 'First pitch',
};
function timeUntil(at: number, now: number): string {
  const minutes = Math.ceil((at - now) / MINUTE);
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ''}`;
}
/** longer than the wall's clock has room for: "Rain Delay, Top 5th" */
const WALL_CLOCK_LENGTH = 10;

/** shorter than this, the wait is not worth a word */
const WAIT_UNSAID = 2000;
type LiveHub = Pick<HubState, 'liveMarkets' | 'quietLive' | 'isOffline'>;
/** The server reads a live game's prices while somebody watches it, and looks for that once a minute: whoever comes first
    finds the lines locked for a moment. */
const isWaitingForLive = (gameId: string, {liveMarkets, quietLive, isOffline}: LiveHub) =>
  !isOffline && (!liveMarkets[gameId] || !!quietLive[gameId]);

/** `openedAt`: since when the game is on screen */
export function gameNews(game: Game, hub: LiveHub & Pick<HubState, 'week'>, now: number, openedAt: number) {
  if (game.state === 'postponed') return 'Postponed. Its lines are off the board, and bets on it are returned.';
  if (game.state === 'canceled') return 'Canceled. Bets on it are returned.';
  if (hub.week && hub.week.status !== 'open' && game.state !== 'final')
    return `Betting is closed for week ${hub.week.number}.`;
  if (game.state === 'live') {
    if (game.clockLabel.length > WALL_CLOCK_LENGTH) return game.clockLabel;
    return now - openedAt >= WAIT_UNSAID && isWaitingForLive(game.id, hub)
      ? 'Waiting for live prices, up to a minute.'
      : null;
  }
  if (game.isShortened)
    return 'It ended before nine innings. Everything but the moneyline is void, unless it was already decided.';
  if (game.state !== 'scheduled') return null;
  if (now >= game.startsAt) return 'Starting now. Live lines open once the game is under way.';
  const HOURS_SHOWN = 12;
  return game.startsAt - now < HOURS_SHOWN * 60 * MINUTE
    ? `${START_NAMES[game.league]} in ${timeUntil(game.startsAt, now)}. These lines close then.`
    : null;
}
