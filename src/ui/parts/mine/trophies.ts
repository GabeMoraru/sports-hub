/* My season, and the ones before it, as the trophy case shows them: what is pressed into each piece, and the words under
   it. Which ones are earned comes from src/model/honours.ts. */
import {
  LONGSHOT_PRICE,
  PARLAY_TROPHY_LEGS,
  profitOfKept,
  type Honour,
  type HonourKind,
  type KeptBet,
  type PastSeason,
} from '../../../model/honours.ts';
import {formatPrice} from '../../../model/odds.ts';
import type {Member, Standing} from '../../../model/types.ts';
import type {FoilFinish} from '../../scenes/trophyArt.ts';
import type {CupWords} from '../../scenes/cupEngraving.ts';
import type {CasePiece} from '../../scenes/trophyCase.ts';
import {ordinal, recordWords, signed} from '../figures.ts';

export interface TrophyPlace {
  id: string;
  shape: HonourKind;
  title: string;
  /** what was done, or what it takes */
  note: string;
  /** the whole story, once it is picked up */
  story: string;
  isEarned: boolean;
  /** a season gone by, which can't be earned any more */
  isPast: boolean;
  betId: string | null;
}

const TITLES: Record<HonourKind, string> = {
  bestWeek: 'Best week',
  longshot: 'Longshot',
  parlay: 'Parlay',
  allIn: 'All In',
  playoffs: 'Playoffs',
  champion: 'Champion',
  plate: 'The Plate',
};
const WHAT_IT_TAKES: Record<HonourKind, string> = {
  bestWeek: 'A counted week in profit',
  longshot: `A win at ${formatPrice(LONGSHOT_PRICE)} or longer`,
  parlay: `A parlay of ${PARLAY_TROPHY_LEGS} or more`,
  allIn: 'An All In that won',
  playoffs: 'A place in the bracket',
  champion: 'The last one standing',
  plate: 'The best record outside the final',
};
const FINISHES: Record<HonourKind, FoilFinish> = {
  bestWeek: 'gold',
  longshot: 'bronze',
  parlay: 'silver',
  allIn: 'platinum',
  playoffs: 'silver',
  champion: 'gold',
  plate: 'silver',
};

const profitOf = (bet: KeptBet) => signed(profitOfKept(bet));

/** the words pressed into the metal, the note under it, and the story */
function tellOf({kind, bet, week}: Honour): {words: string[]; note: string; story: string} {
  if (kind === 'bestWeek' && week)
    return {
      words: [signed(week.profit)],
      note: `Week ${week.number}, ${signed(week.profit)}`,
      story: `${signed(week.profit)} chips on ${week.settledBets} bets in week ${week.number}, your best of the season.`,
    };
  if (kind === 'playoffs')
    return {words: ['PLAYOFFS'], note: 'In the bracket', story: 'You made this season’s playoff bracket.'};
  if (kind === 'plate')
    return {
      words: [],
      note: 'Best record outside the final',
      story: 'You had the best record of the playoff weeks among everyone but the two finalists.',
    };
  if (kind === 'champion') return {words: ['1'], note: 'Won the season', story: 'You won the playoffs.'};
  if (!bet) throw new Error(`The ${kind} trophy needs its bet`);
  const price = formatPrice(bet.price);
  const legs = bet.picks.length;
  const pick = legs > 1 ? `a ${legs}-leg parlay` : bet.picks[0];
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
      story: `${bet.picks.join(', ')}. Every one won.`,
    };
  return {
    words: ['ALL', 'IN'],
    note: `Won ${profitOf(bet)}`,
    story: `Every chip you had, ${bet.stake} of them, on ${pick} at ${price}. It won.`,
  };
}

/** `hasTicket`: is the bet still on this phone, to open? */
export function trophyPlaces(honours: readonly Honour[], hasTicket: (betId: string) => boolean): TrophyPlace[] {
  return honours.map((honour) => ({
    id: honour.kind,
    shape: honour.kind,
    title: TITLES[honour.kind],
    isEarned: honour.isEarned,
    isPast: false,
    betId: honour.bet && hasTicket(honour.bet.id) ? honour.bet.id : null,
    ...(honour.isEarned ? tellOf(honour) : {note: WHAT_IT_TAKES[honour.kind], story: ''}),
  }));
}

// ---- seasons gone by

/** two shelves of them: more than a year */
export const PAST_SEASONS_SHOWN = 6;

const inShort = ({kind, bet, week}: Honour): string => {
  if (kind === 'bestWeek') return `a ${signed(week?.profit ?? 0)} week`;
  if (kind === 'longshot') return `a longshot at ${formatPrice(bet?.price ?? 0)}`;
  if (kind === 'parlay') return `a ${bet?.picks.length}-leg parlay`;
  if (kind === 'allIn') return `an All In for ${bet ? profitOf(bet) : ''}`;
  if (kind === 'plate') return 'the Plate';
  return 'a place in the playoffs';
};
const listWords = new Intl.ListFormat('en', {type: 'conjunction'});

/** "3rd of 12. ChalkWitch won it." */
export function finishWords({end}: PastSeason, memberId: string, nameOf: (id: string) => string | null): string {
  const place = end.rank === null ? '' : `${ordinal(end.rank)} of ${end.members}`;
  if (end.championId === memberId) return `Champion, ${place} in the regular season.`;
  const champion = end.championId && nameOf(end.championId);
  return champion ? `${place}. ${champion} won it.` : `${place}.`;
}
/** what else it left behind: a champion's place in the playoffs goes without saying. '' for nothing */
export function honourList({honours}: PastSeason): string {
  const isChampion = honours[0]?.kind === 'champion';
  return listWords.format(
    honours.filter(({kind}) => !isChampion || (kind !== 'champion' && kind !== 'playoffs')).map(inShort),
  );
}

export function pastPlaces(
  seasons: readonly PastSeason[],
  memberId: string,
  nameOf: (id: string) => string | null,
): TrophyPlace[] {
  return seasons.slice(0, PAST_SEASONS_SHOWN).map((season): TrophyPlace => {
    const {seasonId, number, end, honours} = season;
    const isChampion = end.championId === memberId;
    const took = honourList(season);
    return {
      id: seasonId,
      shape: honours[0]?.kind ?? 'champion',
      title: `Season ${number}`,
      note: isChampion
        ? 'Champion'
        : honours[0]?.kind === 'plate'
          ? 'The Plate'
          : `${ordinal(end.rank ?? 0)} of ${end.members}`,
      story: [finishWords(season, memberId, nameOf), took && `You took ${took}.`].filter(Boolean).join(' '),
      isEarned: honours.length > 0,
      isPast: true,
      betId: null,
    };
  });
}

export const TIER_NAMES: Record<Member['tier'], string> = {
  bronze: 'Bronze',
  silver: 'Silver',
  gold: 'Gold',
  platinum: 'Platinum',
  diamond: 'Diamond',
};

/** the season ticket first, then the earned trophies in their places, then each past season's best */
export function casePieces(
  honours: readonly Honour[],
  member: Pick<Member, 'username' | 'tier'>,
  standing: Standing | null,
  members: number,
  past: readonly PastSeason[],
  /** my place and record wait for results I have not seen */
  isHeld = false,
  /** what is engraved on the cup of a season I won; no id: this one */
  cupOf: (seasonId?: string) => CupWords | undefined = () => undefined,
): CasePiece[] {
  /** the Plate carries its winner's name, like the cup */
  const wordsOn = (honour: Honour, seasonId?: string) =>
    honour.kind === 'plate' ? [member.username, cupOf(seasonId)?.season.toUpperCase() ?? ''] : tellOf(honour).words;
  const hasPlayed = !isHeld && !!standing && standing.wins + standing.losses + standing.ties > 0;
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
        hasPlayed ? `of ${members}` : isHeld ? '' : 'New',
      ],
    },
    ...honours.flatMap((honour, place): CasePiece[] =>
      honour.isEarned
        ? [
            {
              id: honour.kind,
              shape: honour.kind,
              finish: FINISHES[honour.kind],
              place,
              words: wordsOn(honour),
              ...(honour.kind === 'champion' && {cup: cupOf()}),
            },
          ]
        : [],
    ),
    ...past.slice(0, PAST_SEASONS_SHOWN).flatMap(({seasonId, number, honours: [best]}, index): CasePiece[] => {
      if (!best) return [];
      const {kind} = best;
      const words = kind === 'champion' ? [`S${number}`] : wordsOn(best, seasonId);
      const cup = kind === 'champion' ? cupOf(seasonId) : undefined;
      return [{id: seasonId, shape: kind, finish: FINISHES[kind], place: honours.length + index, words, cup}];
    }),
  ];
}
