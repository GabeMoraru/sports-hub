<!-- One game on the odds board: when it is (or its clock), both teams, and three columns of flaps. The line at the top
     opens the game and its props. A live game is followed while its row shows. No `game`: a blank row, loading.
     `postDelay`: when its first flap turns, if the board is being posted. `showsLeagueAndDay`: on a board that mixes them. -->
<script lang="ts">
  import {showLive} from '../../app/hub.svelte.ts';
  import {serverNow} from '../../app/clock.svelte.ts';
  import {dayKey} from '../../app/days.ts';
  import {hasOwnBoost} from '../../app/mySeason.ts';
  import {navigator} from '../../app/navigation.ts';
  import {boardMarket, LEAGUE_NAMES} from '../../app/oddsBoard.svelte.ts';
  import {selectionLabel} from '../../model/labels.ts';
  import {BOOST_PERCENT} from '../../model/odds.ts';
  import type {Game, SelectionSide} from '../../model/types.ts';
  import FlapPair from './FlapPair.svelte';
  import Icon from './Icon.svelte';
  import LampDigits from './LampDigits.svelte';
  import TeamShield from './TeamShield.svelte';

  let {
    game,
    postDelay,
    showsLeagueAndDay = false,
  }: {game: Game | null; postDelay?: number; showsLeagueAndDay?: boolean} = $props();

  const uid = $props.id();
  const COLUMNS = [
    {kind: 'spread', sides: ['away', 'home']},
    {kind: 'total', sides: ['over', 'under']},
    {kind: 'moneyline', sides: ['away', 'home']},
  ] as const;
  const COLUMN_DELAY_MS = 35;
  const isLive = $derived(game?.state === 'live');
  const gameId = $derived(game?.id);
  const isBoosted = $derived(!!gameId && hasOwnBoost(gameId));

  $effect(() => {
    return gameId && isLive ? showLive(gameId) : undefined;
  });

  const scoreOf = (one: Game, side: 'home' | 'away') => (side === 'home' ? one.homeScore : one.awayScore);
  /** "7:30 PM", or "Sun 7:30 PM" where the day is not over the row */
  const startTime = (at: number) =>
    new Date(at).toLocaleString([], {
      weekday: showsLeagueAndDay && dayKey(at) !== dayKey(serverNow()) ? 'short' : undefined,
      hour: 'numeric',
      minute: '2-digit',
    });
  function labelOf(kind: (typeof COLUMNS)[number]['kind'], side: SelectionSide) {
    if (!game) return 'Loading';
    const line = boardMarket(game, kind)?.selections.find((selection) => selection.side === side)?.line ?? null;
    if (line === null && kind !== 'moneyline')
      return kind === 'total' ? `Total ${side}` : `${game[side as 'home'].name} spread`;
    return selectionLabel({kind, side, line, prop: null}, game);
  }
</script>

<article class="game" aria-label={game ? `${game.away.name} at ${game.home.name}` : 'Loading'}>
  {#if game}
    <button
      class="opener"
      aria-label="{game.away.name} at {game.home.name}{showsLeagueAndDay
        ? `, ${LEAGUE_NAMES[game.league]}`
        : ''}{isBoosted ? `, one extra ${BOOST_PERCENT}% boost` : ''}: props and more"
      aria-describedby="{uid}-when"
      onclick={() => navigator.push({screen: 'game', gameId: game.id})}
    >
      {#if showsLeagueAndDay}<span class="league">{LEAGUE_NAMES[game.league]}</span>{/if}
      {#if isLive}
        <span class="live" id="{uid}-when"><i></i><span class="srOnly">Live, </span>{game.clockLabel}</span>
      {:else}
        <span class="clock" id="{uid}-when">{startTime(game.startsAt)}</span>
      {/if}
      {#if isBoosted}<span class="boost">Extra {BOOST_PERCENT}% boost</span>{/if}
      <span class="props">Props<Icon name="chevron" /></span>
    </button>
  {:else}
    <div class="opener"></div>
  {/if}
  <div class="grid">
    <div class="teams">
      {#each ['away', 'home'] as const as side (side)}
        <div class="team">
          {#if game}
            <TeamShield team={game[side]} size={28} />
            <span class={['name', isLive && 'beside']}>{game[side].name}</span>
            <span class={['abbreviation', isLive && 'beside']} aria-hidden="true">{game[side].abbreviation}</span>
            {#if isLive}
              <LampDigits
                value={scoreOf(game, side)}
                figures={2}
                label="{game[side].name} {scoreOf(game, side) ?? 'no score'}"
              />
            {/if}
          {/if}
        </div>
      {/each}
    </div>
    {#each COLUMNS as { kind, sides }, column (kind)}
      <FlapPair
        market={game && boardMarket(game, kind)}
        {sides}
        labelOf={(side) => labelOf(kind, side)}
        postDelay={postDelay === undefined ? undefined : postDelay + column * COLUMN_DELAY_MS}
      />
    {/each}
  </div>
</article>

<style>
  .game {
    padding-bottom: var(--space-3);
    box-shadow: var(--shadow-groove);
    container-type: inline-size;
  }
  .opener {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    width: 100%;
    min-height: var(--tap-min);
    padding: 0 2px;
    border: 0;
    background: none;
    font: var(--font-caption);
    color: var(--color-text-muted);
    text-align: left;
    transition: color var(--duration-fast) var(--ease-out);
  }
  button.opener:active {
    color: var(--color-text);
  }
  .clock {
    white-space: nowrap;
  }
  .live {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-weight: 700;
    color: var(--color-text);
  }
  .live i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--color-danger);
  }
  .league,
  .boost {
    font-weight: 650;
    color: var(--color-text);
  }
  .props {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    margin-left: auto;
  }
  .props :global(svg) {
    width: 14px;
    height: 14px;
  }
  .grid {
    display: grid;
    grid-template-columns: 1fr repeat(3, var(--flap-column));
    gap: var(--space-1);
  }
  .teams {
    display: grid;
    grid-template-rows: repeat(2, calc(46 * var(--pt)));
    gap: var(--space-1);
    min-width: 0;
  }
  .team {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    padding-right: 6px;
  }
  .name,
  .abbreviation {
    flex: 1;
    min-width: 0;
    font: var(--font-team);
    font-stretch: var(--width-condensed);
  }
  .name {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  .abbreviation {
    display: none;
  }
  /* a small phone: a live row has no room for a name and a score */
  @container (max-width: 22.25em) {
    .name.beside {
      display: none;
    }
    .abbreviation.beside {
      display: block;
    }
  }
  /* the narrowest, or large text: letters for every team, and a live one is its shield and its score */
  @container (max-width: 19.5em) {
    .name,
    .abbreviation.beside {
      display: none;
    }
    .abbreviation {
      display: block;
    }
    .team {
      justify-content: space-between;
    }
  }
</style>
