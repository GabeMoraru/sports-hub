/* My season as the trophy case shows it: what is pressed into each piece, and the words under it. Which ones are earned
   comes from src/model/honours.ts. */
import {LONGSHOT_PRICE, PARLAY_TROPHY_LEGS, wonPrice, type Honour, type HonourKind} from '../../../model/honours.ts';
import {formatPrice} from '../../../model/odds.ts';
import type {Bet, Member, Standing} from '../../../model/types.ts';
import type {FoilFinish} from '../../scenes/trophyArt.ts';
import type {CasePiece} from '../../scenes/trophyCase.ts';
import {ordinal, recordWords, signed} from './progressWords.ts';

export interface TrophyPlace {
  kind: HonourKind;
  title: string;
  /** what was done, or what it takes */
  note: string;
  /** the whole story, once it is picked up */
  story: string;
  isEarned: boolean;
  betId: string | null;
}

const TITLES: Record<HonourKind, string> = {
  bestWeek: 'Best week',
  longshot: 'Longshot',
  parlay: 'Parlay',
  allIn: 'All In',
  playoffs: 'Playoffs',
  champion: 'Champion',
};
const WHAT_IT_TAKES: Record<HonourKind, string> = {
  bestWeek: 'A counted week in profit',
  longshot: `A win at ${formatPrice(LONGSHOT_PRICE)} or longer`,
  parlay: `A parlay of ${PARLAY_TROPHY_LEGS} or more`,
  allIn: 'An All In that won',
  playoffs: 'A place in the bracket',
  champion: 'The last one standing',
};
const FINISHES: Record<HonourKind, FoilFinish> = {
  bestWeek: 'gold',
  longshot: 'bronze',
  parlay: 'silver',
  allIn: 'platinum',
  playoffs: 'silver',
  champion: 'gold',
};

const profitOf = (bet: Bet) => signed(bet.payout - bet.stake);
const wonLegCount = (bet: Bet) => bet.legs.filter((leg) => leg.result === 'won').length;

/** the words pressed into the metal, the note under it, and the story */
function tellOf({kind, bet, week}: Honour): {words: string[]; note: string; story: string} {
  if (kind === 'bestWeek' && week)
    return {
      words: [signed(week.profit!)],
      note: `Week ${week.number}, ${signed(week.profit!)}`,
      story: `${signed(week.profit!)} chips on ${week.settledBets} bets in week ${week.number}, your best of the season.`,
    };
  if (kind === 'playoffs')
    return {words: ['PLAYOFFS'], note: 'In the bracket', story: 'You made this season’s playoff bracket.'};
  if (kind === 'champion') return {words: ['1'], note: 'Won the season', story: 'You won the playoffs.'};
  if (!bet) throw new Error(`The ${kind} trophy needs its bet`);
  const price = formatPrice(wonPrice(bet));
  const legs = wonLegCount(bet);
  const pick = bet.legs.length > 1 ? `a ${legs}-leg parlay` : bet.legs[0].label;
  if (kind === 'longshot')
    return {
      words: [price],
      note: `Won at ${price}`,
      story: `${bet.stake} chips on ${pick} at ${price} made ${profitOf(bet)}.`,
    };
  if (kind === 'parlay')
    return {
      words: [String(legs), 'LEGS'],
      note: `${legs} legs, ${profitOf(bet)}`,
      story: `${bet.legs.map((leg) => leg.label).join(', ')}. Every one won.`,
    };
  return {
    words: ['ALL', 'IN'],
    note: `Won ${profitOf(bet)}`,
    story: `Every chip you had, ${bet.stake} of them, on ${pick} at ${price}. It won.`,
  };
}

export function trophyPlaces(honours: readonly Honour[]): TrophyPlace[] {
  return honours.map((honour) => ({
    kind: honour.kind,
    title: TITLES[honour.kind],
    isEarned: honour.isEarned,
    betId: honour.bet?.id ?? null,
    ...(honour.isEarned ? tellOf(honour) : {note: WHAT_IT_TAKES[honour.kind], story: ''}),
  }));
}

export const TIER_NAMES: Record<Member['tier'], string> = {
  bronze: 'Bronze',
  silver: 'Silver',
  gold: 'Gold',
  platinum: 'Platinum',
  diamond: 'Diamond',
};

/** the season ticket first, then the earned trophies in their places */
export function casePieces(
  honours: readonly Honour[],
  member: Pick<Member, 'username' | 'tier'>,
  standing: Standing | null,
  members: number,
): CasePiece[] {
  const hasPlayed = !!standing && standing.wins + standing.losses + standing.ties > 0;
  return [
    {
      id: 'seasonTicket',
      shape: 'seasonTicket',
      finish: member.tier,
      place: null,
      words: [
        member.username,
        hasPlayed ? recordWords(standing) : '',
        TIER_NAMES[member.tier].toUpperCase(),
        hasPlayed ? ordinal(standing.rank) : '',
        hasPlayed ? `of ${members}` : 'New',
      ],
    },
    ...honours.flatMap((honour, place): CasePiece[] =>
      honour.isEarned
        ? [{id: honour.kind, shape: honour.kind, finish: FINISHES[honour.kind], place, words: tellOf(honour).words}]
        : [],
    ),
  ];
}
