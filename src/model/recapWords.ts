/* A week's recap (recap.ts) as at most six beats, each with its few words. Told in the order a week is felt: the pick
   everyone shared, the one that got away, the one that made it, and only then the place. A beat with nothing to say is
   left out, never padded. A bad week is said plainly and kindly, and nothing here asks anyone to bet. */
import {BETS_FOR_A_COUNTED_WEEK, CHIPS_FOR_A_COUNTED_WEEK, WEEKLY_BANKROLL} from './limits.ts';
import {formatPrice} from './odds.ts';
import type {RecapBet, RecapMatch, WeekRecap} from './recap.ts';
import {TIERS} from './season.ts';
import type {Tier} from './types.ts';

export type BeatKind = 'story' | 'worst' | 'best' | 'swing' | 'finish' | 'winner' | 'season' | 'match' | 'plate';
export interface RecapBeat {
  kind: BeatKind;
  /** said first, while the wall is still turning to the answer */
  lead: string;
  headline: string;
  detail: string;
  /** what the wall is made of, big: "4TH", "+110", "-60" */
  figure: string;
}
export const MOST_BEATS = 6;
const FEWEST_BEATS = 2;
const LEADS: Record<BeatKind, string> = {
  story: 'What everyone was on',
  worst: 'The one that got away',
  best: 'The one that came in',
  swing: 'The bet your week turned on',
  finish: 'Where that left you',
  winner: 'And at the top',
  season: 'What it did to your season',
  match: 'Your playoff match',
  plate: 'Where you are for the Plate',
};

const chips = (amount: number) => amount.toLocaleString('en-US');
export const signedChips = (profit: number) => (profit > 0 ? '+' : '') + chips(profit);
export function placeWord(place: number): string {
  const isTeen = place % 100 >= 11 && place % 100 <= 13;
  return place + (isTeen ? 'th' : (['th', 'st', 'nd', 'rd'][place % 10] ?? 'th'));
}
const tierName = (tier: Tier) => tier[0].toUpperCase() + tier.slice(1);
const isBusted = ({profit}: WeekRecap) => profit <= -WEEKLY_BANKROLL;
const isOnlyWinner = ({place, isTied}: WeekRecap) => place === 1 && !isTied;

/** "Bills +110", or "4-leg parlay" */
export const pickOf = ({picks}: Pick<RecapBet, 'picks'>) =>
  picks.length > 1 ? `${picks.length}-leg parlay` : picks[0];
/** a pick inside a sentence: "Your 4-leg parlay" */
const pickInSentence = (bet: Pick<RecapBet, 'picks'>) => (bet.picks.length > 1 ? 'Your ' : '') + pickOf(bet);

type Words = Omit<RecapBeat, 'kind' | 'lead'>;

function storyWords({story}: WeekRecap): Words | null {
  if (!story) return null;
  const {backers, bettors, won, lost, what, isMine} = story;
  const others = backers - Number(isMine);
  const outcome =
    won === backers
      ? 'It came in for every one of them'
      : lost === backers
        ? 'It went down, and took all of them with it'
        : !won && !lost
          ? 'Everyone got their chips back'
          : `It came in for ${won} and went down for ${lost}`;
  const mine = isMine ? `You and ${others} more were on it together.` : 'You were not on it.';
  const headline = backers === bettors ? `All ${bettors} had ${what}` : `${backers} of ${bettors} had ${what}`;
  return {headline, detail: `${outcome}. ${mine}`, figure: `${backers} of ${bettors}`};
}

function worstWords(bet: RecapBet, recap: WeekRecap): Words {
  const figure = `-${chips(bet.stake)}`;
  const detail = `${bet.reason}. It would have paid ${chips(bet.payout)}.`;
  if (bet.missedBy) return {headline: `${pickInSentence(bet)} missed by ${bet.missedBy}`, detail, figure};
  const headline =
    bet.isAllIn && isBusted(recap)
      ? `${pickInSentence(bet)} took the last of it`
      : `${pickInSentence(bet)} was the one that hurt`;
  return {headline, detail: `${bet.reason}. ${chips(bet.stake)} chips.`, figure};
}

function bestWords(bet: RecapBet): Words {
  const how = `${chips(bet.stake)} at ${formatPrice(bet.price)}${bet.isAllIn ? ', all in' : ''}`;
  return {
    headline: `${pickInSentence(bet)} paid ${chips(bet.payout)}`,
    detail: `${how}. ${bet.reason}.`,
    figure: formatPrice(bet.price),
  };
}

function swingWords({swing, best, worst, profit}: WeekRecap): Words | null {
  if (!swing) return null;
  const {bet, isWon, otherPlace} = swing;
  const known = [best, worst].find((one) => one?.id === bet.id);
  const place = placeWord(otherPlace);
  const other = isWon ? `Had it lost, you finish ${place}.` : `Had it won, you finish ${place}.`;
  const paid = known && isWon ? ` paid ${chips(known.payout)} and` : '';
  const did = profit > 0 ? 'made your week' : 'kept you in it';
  const missed = known?.missedBy && !isWon ? ` missed by ${known.missedBy}, and` : '';
  return {
    headline: isWon ? `${pickInSentence(bet)}${paid} ${did}` : `${pickInSentence(bet)}${missed} turned your week`,
    detail: `${known ? known.reason + '. ' : ''}${other}`,
    figure: formatPrice(bet.price),
  };
}

function peopleBeaten({beat, record}: WeekRecap, nameOf: (memberId: string) => string): string {
  const names = beat.map(nameOf);
  const more = record.wins - names.length;
  const all = more > 0 ? [...names, `${more} more`] : names;
  return all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0];
}

function finishWords(recap: WeekRecap, nameOf: (memberId: string) => string): Words {
  const {place, field, profit, ahead, beat, settledBets, countingChips, isTied} = recap;
  if (place === null) {
    if (!settledBets)
      return {
        headline: 'You sat this one out',
        detail: 'No bets settled, so there is nothing to tell. It goes down as a missed week.',
        figure: '0',
      };
    const needed = `A week needs ${BETS_FOR_A_COUNTED_WEEK} settled bets and ${CHIPS_FOR_A_COUNTED_WEEK} chips that count`;
    const had = `yours had ${settledBets} and ${chips(countingChips)}`;
    return {
      headline: 'This one did not count',
      detail: `You ended on ${signedChips(profit)}. ${needed}, and ${had}.`,
      figure: signedChips(profit),
    };
  }
  const of = `${placeWord(place)} of ${field.length}`;
  const figure = placeWord(place).toUpperCase();
  if (isBusted(recap)) {
    const detail = `You finished ${of}. Nobody can say you left any on the table.`;
    return {headline: `All ${chips(WEEKLY_BANKROLL)} chips, gone`, detail, figure};
  }
  const behind = beat.length ? `ahead of ${peopleBeaten(recap, nameOf)}` : '';
  const result = `${signedChips(profit)}${behind ? ', ' + behind : ''}.`;
  if (field.length === 1) return {headline: 'Yours was the only week that counted', detail: result, figure};
  if (isOnlyWinner(recap)) return {headline: 'You won the week', detail: result, figure};
  const near = ahead ? ` ${nameOf(ahead.memberId)} was ${chips(ahead.chips)} chips ahead.` : '';
  return {headline: `You ${isTied ? 'tied for' : 'finished'} ${of}`, detail: result + near, figure};
}

function winnerWords(recap: WeekRecap, nameOf: (memberId: string) => string): Words | null {
  const {winner} = recap;
  if (!winner || recap.place === 1) return null;
  const how = winner.pick && winner.price !== null ? ` Best bet: ${winner.pick}, at ${formatPrice(winner.price)}.` : '';
  const detail = `${signedChips(winner.profit)} on the week.${how}`;
  return {headline: `${nameOf(winner.memberId)} won the week`, detail, figure: signedChips(winner.profit)};
}

function tierWords({tier}: WeekRecap): string {
  if (!tier) return '';
  if (tier.isFinal) return ` You end the season in ${tierName(tier.to)}.`;
  // a drop that may never come is not news
  return TIERS.indexOf(tier.to) > TIERS.indexOf(tier.from) ? ` Hold it and you move up to ${tierName(tier.to)}.` : '';
}

function seasonWords(recap: WeekRecap): Words | null {
  if (!recap.season) return null;
  const {rank, previousRank, members, isInPlayoffPosition} = recap.season;
  const now = placeWord(rank);
  const headline =
    previousRank === null || previousRank === rank
      ? `${previousRank === null ? 'You start' : 'Still'} ${now} in the season`
      : rank < previousRank
        ? `Up to ${now} in the season`
        : `Down to ${now} in the season`;
  const was =
    previousRank !== null && previousRank !== rank
      ? `From ${placeWord(previousRank)}, of ${members}.`
      : `Of ${members}.`;
  const playoffs = isInPlayoffPosition ? ' That is a playoff place.' : '';
  return {headline, detail: was + playoffs + tierWords(recap), figure: now.toUpperCase()};
}

const roundName = (left: number) => (left === 0 ? 'the final' : left === 1 ? 'the semifinal' : 'the quarterfinal');
function matchWords(recap: WeekRecap, match: RecapMatch, nameOf: (memberId: string) => string): Words {
  const {isWon, profit, opponentProfit, roundsLeft} = match;
  const them = nameOf(match.opponentId);
  const score = `${signedChips(profit)} against ${signedChips(opponentProfit)}`;
  const figure = signedChips(profit);
  const tier = recap.tier?.isFinal ? tierWords(recap) : '';
  if (!isWon)
    return {
      headline: roundsLeft ? `${them} knocked you out` : `${them} took the final`,
      detail: `${score}. You went out in ${roundName(roundsLeft)}.${tier}`,
      figure,
    };
  if (!roundsLeft)
    return {headline: 'You won the season', detail: `You beat ${them} in the final, ${score}.${tier}`, figure};
  return {
    headline: `You knocked out ${them}`,
    detail: `${score}. ${roundsLeft === 1 ? 'The final' : 'The semifinal'} is next.`,
    figure,
  };
}

function plateWords(recap: WeekRecap): Words | null {
  if (!recap.plate) return null;
  const {rank, previousRank, members, isOver} = recap.plate;
  const place = placeWord(rank);
  const figure = place.toUpperCase();
  const of = `${place} of ${members}`;
  const tier = recap.tier?.isFinal ? tierWords(recap) : '';
  if (isOver && rank === 1)
    return {
      headline: 'You won the Plate',
      detail: `The best record of the playoff weeks, of ${members} who played for it.${tier}`,
      figure,
    };
  if (isOver)
    return {headline: `You finished ${place} for the Plate`, detail: `Of ${members} who played for it.${tier}`, figure};
  const moved = previousRank === null || previousRank === rank ? '' : ` From ${placeWord(previousRank)}.`;
  return {
    headline: `You’re ${of} for the Plate`,
    detail: `It goes to the best record of the playoff weeks.${moved}`,
    figure,
  };
}

/** At most six. The bet that swung it takes the place of telling it twice, as the best bet or the worst beat.
    `hasSeenStory`: the turnover has shown what everyone was on, so it is told again only when there is little else. */
export function recapBeats(recap: WeekRecap, nameOf: (memberId: string) => string, hasSeenStory = false): RecapBeat[] {
  const {swing, best, worst, match} = recap;
  const beats: [BeatKind, Words | null][] = [
    ['story', storyWords(recap)],
    ['worst', worst && worst.id !== swing?.bet.id ? worstWords(worst, recap) : null],
    ['best', best && best.id !== swing?.bet.id ? bestWords(best) : null],
    ['swing', swingWords(recap)],
    ['finish', finishWords(recap, nameOf)],
    ['winner', winnerWords(recap, nameOf)],
    ['season', seasonWords(recap)],
    ['match', match && matchWords(recap, match, nameOf)],
    ['plate', plateWords(recap)],
  ];
  const all = beats.flatMap(([kind, words]) => (words ? [{kind, lead: LEADS[kind], ...words}] : []));
  const isStoryLeftOut = hasSeenStory && all.length > FEWEST_BEATS && all[0].kind === 'story';
  const told = isStoryLeftOut ? all.slice(1) : all;
  if (told.length <= MOST_BEATS) return told;
  // neither the best nor the worst swung it: those two say more
  return told.filter(({kind}) => kind !== 'swing').slice(0, MOST_BEATS);
}

/** the week in a line or two, under a picture of it that anyone may see: nobody else is named */
export function weekInALine({place, field, profit, settledBets}: WeekRecap): string {
  if (place === null) return settledBets ? `Ended on ${signedChips(profit)}. It did not count.` : 'Sat this one out.';
  if (profit <= -WEEKLY_BANKROLL) return `${placeWord(place)} of ${field.length}, and not a chip left on the table.`;
  return `${placeWord(place)} of ${field.length} with ${signedChips(profit)} chips.`;
}
