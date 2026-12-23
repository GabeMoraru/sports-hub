<!-- The betting terms the app uses, a line each. The numbers come from the rules. -->
<script lang="ts">
  import {
    BETS_FOR_A_COUNTED_WEEK,
    CHIPS_FOR_A_COUNTED_WEEK,
    GAME_LIMIT,
    LIVE_GAME_LIMIT,
    MAX_LEGS,
  } from '../../model/limits.ts';
  import {LIVE_HOLD_MS, OFFER_MS} from '../../model/liveHold.ts';
  import {BOOST_PERCENT, BOOST_STAKE_LIMIT} from '../../model/odds.ts';

  import {GAMES_FOR_A_CLEAN_CARD} from '../../model/dailyCard.ts';
  import {COUNTING_WORDS, LATE_VOID_WORDS} from '../parts/figures.ts';

  const seconds = (milliseconds: number) => Math.round(milliseconds / 1000);
  const holds = Object.values(LIVE_HOLD_MS).map(seconds);
  const GROUPS: [title: string, terms: [name: string, meaning: string][]][] = [
    [
      'Reading the odds',
      [
        ['Odds', '-150 means 150 chips win 100. +150 means 100 chips win 150.'],
        ['Spread', 'A head start. At -4.5 a team must win by 5 or more. At +4.5 it can lose by up to 4.'],
        ['Total', 'Both teams’ points added up: over the number, or under it.'],
        ['Moneyline', 'Who wins, by any margin.'],
        ['Player prop', 'One player’s own number, such as 25 points or more.'],
        ['Parlay', `Two to ${MAX_LEGS} picks on one ticket. All must win, and it pays more for that.`],
        ['Group parlay', 'A parlay several people build, a pick each. Once it’s locked, each of them can bet it.'],
        [
          'Same game parlay',
          'Two picks from one game, both to win. It has its own price: when two things tend to happen together, they pay less than two separate games would. If one is a push or void, the other stands alone at its own odds.',
        ],
      ],
    ],
    [
      'How a bet can end',
      [
        ['Push', 'It landed exactly on the number. Your stake comes back.'],
        ['Void', 'Called off, as when a game is canceled or a player sits out. Your stake comes back.'],
        [
          'Baseball',
          'If a game ends before nine innings, all but the moneyline is void unless already decided. A prop is void if its player didn’t start.',
        ],
      ],
    ],
    [
      'While a game is on',
      [
        ['Suspended', 'The line is locked for a moment, often after a score. It usually comes back.'],
        [
          'Live hold',
          `A live bet waits ${Math.min(...holds)} to ${Math.max(...holds)} seconds before it is placed, so nobody bets on a play already seen.`,
        ],
        [
          'Odds changed',
          `The price got worse before your bet was placed. You have ${seconds(OFFER_MS)} seconds to accept or decline.`,
        ],
      ],
    ],
    [
      'Only in this app',
      [
        ['Boost', `Adds ${BOOST_PERCENT}% to what a single wins, on its first ${BOOST_STAKE_LIMIT} chips.`],
        ['All In', 'Your whole bankroll on one bet, once a week. If it loses, you’re out until next week.'],
        [
          'Daily card',
          'A few of the day’s games, one side to pick in each. No chips ride on it. A push or a called-off game doesn’t count.',
        ],
        ['Clean card', `Every game on a day’s card right, ${GAMES_FOR_A_CLEAN_CARD} or more.`],
        ['Best eye', 'The most right picks on the week’s cards. If that ties, the higher share right.'],
        ['Tail', 'Make the same bet as someone else.'],
        ['Fade', 'Bet against someone else’s pick.'],
        [
          'Game limit',
          `${GAME_LIMIT} chips on any one game, ${LIVE_GAME_LIMIT} of them live. An All In can pass the ${GAME_LIMIT}.`,
        ],
        [
          'Rival of the week',
          'A neighbour in the standings, drawn on Tuesday. The higher profit that week wins, and a counted week beats one that isn’t. For pride only.',
        ],
        [
          'Counted week',
          `${BETS_FOR_A_COUNTED_WEEK} settled bets and ${CHIPS_FOR_A_COUNTED_WEEK} chips that count. ${COUNTING_WORDS} ${LATE_VOID_WORDS}`,
        ],
      ],
    ],
  ];
</script>

{#each GROUPS as [title, terms] (title)}
  <h3>{title}</h3>
  <dl>
    {#each terms as [name, meaning] (name)}
      <div>
        <dt>{name}</dt>
        <dd>{meaning}</dd>
      </div>
    {/each}
  </dl>
{/each}

<style>
  h3 {
    margin-bottom: var(--space-2);
    font: var(--font-headline);
  }
  dl {
    margin: 0 0 var(--space-6);
  }
  dl div {
    display: grid;
    grid-template-columns: 104px 1fr;
    gap: var(--space-3);
    padding: var(--space-2) 0;
    box-shadow: var(--shadow-groove);
    font: var(--font-callout);
  }
  dt {
    font-weight: 650;
  }
  dd {
    margin: 0;
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
</style>
