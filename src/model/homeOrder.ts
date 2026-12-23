/* What Home shows, and in which order: the one place that decides it. DESIGN.md, "What Home says first", says why. */

export type HomePart =
  // what waits to be watched
  | 'results'
  | 'playoffBeat'
  | 'crowning'
  | 'plateWinner'
  | 'recap'
  // the week
  | 'clock'
  | 'turnover'
  | 'stretch'
  | 'outOfChips'
  | 'match'
  | 'rival'
  | 'openBets'
  | 'nextBet'
  | 'today'
  | 'place'
  | 'plate'
  | 'bracketNote'
  | 'inviteFriends'
  | 'countedWeek'
  | 'boostedGame'
  | 'feed';

export interface HomeFacts {
  areResultsWaiting: boolean;
  isPlayoffBeatTold: boolean;
  isCrowningWaiting: boolean;
  isPlateWinnerWaiting: boolean;
  isRecapWaiting: boolean;
  /** last week's verdict or this week's draw is still to be told, or it is not known yet */
  isRivalShowWaiting: boolean;
  /** one of them has gone up since Home opened: it keeps its place */
  isRivalShowUp: boolean;
  isBettingOpen: boolean;
  isTurnoverWaiting: boolean;
  isStretchOn: boolean;
  isOutOfChips: boolean;
  /** 'untold': the bracket, or something above, says first how it went */
  playoffs: 'none' | 'playing' | 'forPlate' | 'out' | 'untold';
  openBets: 'none' | 'upcoming' | 'live';
  hasBetThisWeek: boolean;
  hasPlace: boolean;
  hasBoostedGame: boolean;
  isAlone: boolean;
  areFewIn: boolean;
}

type Rule = readonly [HomePart, boolean];

/** The parts that show, from the top. What is waiting to be watched comes first, then the week in the order its phase asks for. */
export function homeOrder(facts: HomeFacts): HomePart[] {
  const {playoffs, openBets, isBettingOpen, isOutOfChips, isAlone} = facts;
  const isKnockedOut = playoffs === 'forPlate' || playoffs === 'out' || playoffs === 'untold';
  const isLiveNight = isBettingOpen && openBets === 'live';

  const waiting: Rule[] = [
    ['results', facts.areResultsWaiting],
    ['playoffBeat', facts.isPlayoffBeatTold],
    // one ending at a time
    ['crowning', facts.isCrowningWaiting],
    ['plateWinner', !facts.isCrowningWaiting && facts.isPlateWinnerWaiting],
    ['rival', facts.isRivalShowUp],
    [
      'recap',
      !facts.isCrowningWaiting && !facts.isPlateWinnerWaiting && !facts.isRivalShowWaiting && facts.isRecapWaiting,
    ],
  ];
  const head: Rule[] = [
    ['clock', true],
    ['turnover', facts.isTurnoverWaiting],
    ['stretch', !facts.isTurnoverWaiting && facts.isStretchOn],
    ['outOfChips', isOutOfChips],
  ];
  const against: Rule[] = [
    ['match', playoffs === 'playing'],
    ['rival', !facts.isRivalShowUp],
  ];
  const bets: Rule[] = [
    ['openBets', openBets !== 'none'],
    // a result nobody has seen, or a bracket just lost, is no moment to ask for a bet
    ['nextBet', openBets === 'none' && isBettingOpen && !isOutOfChips && !facts.areResultsWaiting && !isKnockedOut],
    ['inviteFriends', isAlone],
  ];
  const today: Rule = ['today', !facts.areResultsWaiting];
  const place: Rule[] = [
    ['place', playoffs === 'none' && facts.hasPlace],
    ['plate', playoffs === 'forPlate'],
    ['bracketNote', playoffs === 'out'],
  ];
  const week: Rule[] = isOutOfChips
    ? // the card is the one thing left to play
      [today, ...against, ...bets, ...place]
    : !isBettingOpen
      ? // the week is being decided
        [...against, ...place, ...bets, today]
      : isLiveNight
        ? // a match of the playoffs is what the bets are for
          [against[0], ...bets, against[1], today, ...place]
        : [...against, ...bets, today, ...place];
  const rest: Rule[] = [
    // it starts to matter with the first bet: a newcomer is told one thing at a time
    [
      'countedWeek',
      (facts.hasBetThisWeek || !isBettingOpen || isOutOfChips) && (!isKnockedOut || playoffs === 'forPlate'),
    ],
    ['boostedGame', facts.hasBoostedGame && isBettingOpen && !isOutOfChips],
    ['inviteFriends', !isAlone && facts.areFewIn && playoffs === 'none'],
    ['feed', true],
  ];
  return [...waiting, ...head, ...week, ...rest].flatMap(([part, isShown]) => (isShown ? [part] : []));
}
