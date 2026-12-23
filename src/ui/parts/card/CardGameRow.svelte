<!-- One game on the card: a side to punch on either half. After the start, the score and who took what; once decided, the
     lamp behind a right pick. `isRead` false: the card is being read and has not come to this game yet. -->
<script lang="ts">
  import {untrack} from 'svelte';
  import {isOpenForPicks, pickProblems, pickSide, sideOn} from '../../../app/dailyCard.svelte.ts';
  import {LEAGUE_NAMES} from '../../../app/oddsBoard.svelte.ts';
  import {gameById} from '../../../app/hub.svelte.ts';
  import {fold} from '../../../kit/transitions.ts';
  import {isDecided, type CardGame, type CardSide, type DailyCard} from '../../../model/dailyCard.ts';
  import Icon from '../Icon.svelte';
  import {lineOf, resultWords, timeOf} from './cardWords.ts';
  import {heal, punch} from './punch.ts';
  import PunchSpot from './PunchSpot.svelte';
  import Takers from './Takers.svelte';

  let {
    card,
    game,
    number,
    now,
    isRead = true,
    showsTakers = true,
  }: {card: DailyCard; game: CardGame; number: number; now: number; isRead?: boolean; showsTakers?: boolean} = $props();

  const SIDES: readonly CardSide[] = ['away', 'home'];
  let row: HTMLElement;
  const spots: Partial<Record<CardSide, HTMLElement>> = {};
  const spotOf = (side: CardSide) => (element: HTMLElement) =>
    void (spots[side] = element.querySelector<HTMLElement>('.spot')!);

  const side = $derived(sideOn(game));
  const isOpen = $derived(isOpenForPicks(game, now));
  const problem = $derived(pickProblems[game.gameId]);
  let plugged = $state<CardSide | null>(null);

  const live = $derived(gameById(game.gameId));
  /** the final it was graded on, else the score so far */
  const score = $derived(
    game.score ??
      (live && live.state === 'live' && live.awayScore !== null && live.homeScore !== null
        ? {away: live.awayScore, home: live.homeScore}
        : null),
  );
  const isOver = $derived(isRead && game.result !== 'open');
  const isRight = $derived(isOver && isDecided(game) && side === game.result);
  const status = $derived(
    !isRead
      ? 'Final'
      : isOver
        ? resultWords(game)
        : live?.state === 'live'
          ? live.clockLabel
          : isOpen
            ? timeOf(game.startsAt)
            : game.takers
              ? 'Starting'
              : 'Locked',
  );

  function take(next: CardSide) {
    const before = side;
    void pickSide(card, game.gameId, next).then(() => {
      if (pickProblems[game.gameId] && sideOn(game) !== next) heal(spots[next]!);
    });
    if (before && before !== next) plugged = before;
    else if (plugged === next) plugged = null;
    const stock = row.closest<HTMLElement>('.raceCard')!;
    if (before !== next) punch(stock, row, spots[next]!, before && spots[before]!);
  }
  // a pick that was turned away leaves no plug behind
  $effect(() => {
    if (problem) untrack(() => (plugged = null));
  });
</script>

<li bind:this={row} class={[isOver && !isRight && 'spent']}>
  <div class="top">
    <span><strong>{number}</strong> {LEAGUE_NAMES[game.league]}</span>
    <span class={['status', isRight && 'right']}>
      {#if score && isRead}<span class="score">{score.away}-{score.home}</span>{/if}
      {#if isRight}<Icon name="check" />{/if}{status}
    </span>
  </div>
  <div class="sides" role="group" aria-label="{game.away.name} at {game.home.name}">
    {#each SIDES as one (one)}
      <button
        class={['side', one, side && side !== one && 'other']}
        aria-pressed={side === one}
        disabled={!isOpen}
        onclick={() => take(one)}
        {@attach spotOf(one)}
      >
        <PunchSpot isPunched={side === one} isPlugged={plugged === one} isLit={isRight && side === one} />
        <span class="words" style:--letters={game[one].name.length}>
          <span class="team">{game[one].name}</span>
          <span class="line">{lineOf(game, one)}</span>
        </span>
      </button>
    {/each}
  </div>
  {#if problem}<p class="refused" role="alert" transition:fold>{problem}</p>{/if}
  {#if game.takers && showsTakers}<Takers {game} />{/if}
</li>

<style>
  li {
    position: relative;
    padding: var(--space-2) 0 var(--space-3);
    border-top: 1.5px solid var(--color-race-card-ink);
  }
  .top {
    display: flex;
    justify-content: space-between;
    gap: var(--space-3);
    font: var(--font-caption);
    font-stretch: var(--width-figure);
    color: var(--color-race-card-ink-soft);
  }
  .top strong {
    display: inline-block;
    min-width: 1.1em;
    font-weight: 850;
    color: var(--color-race-card-ink);
  }
  .status {
    display: flex;
    align-items: center;
    gap: 3px;
  }
  .status :global(svg) {
    width: 14px;
    height: 14px;
    stroke-width: 3;
  }
  .right {
    font-weight: 800;
    color: var(--color-race-card-ink);
  }
  .sides {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-2);
  }
  .side {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
    min-height: calc(48 * var(--pt));
    padding: var(--space-1) 0;
    border: 0;
    background: none;
    color: var(--color-race-card-ink);
    text-align: left;
  }
  .side:disabled {
    opacity: 1;
  }
  .words {
    flex: 1;
    display: grid;
    gap: 1px;
    min-width: 0;
    /* a long name is set smaller before it is cut */
    container-type: inline-size;
  }
  .team {
    overflow: hidden;
    font: var(--font-headline);
    font-size: clamp(0.65em, 178cqi / var(--letters), 1.0625em);
    font-stretch: var(--width-condensed);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .line {
    font: var(--font-callout);
    font-stretch: var(--width-figure);
    line-height: 1.1;
    white-space: nowrap;
  }
  [aria-pressed='true'] :is(.team, .line) {
    font-weight: 850;
  }
  .other .words {
    color: var(--color-race-card-ink-soft);
  }
  .score {
    margin-right: var(--space-1);
    font-weight: 800;
    color: var(--color-race-card-ink);
  }
  .refused {
    font: var(--font-caption);
    font-weight: 750;
    color: var(--color-race-card-ink);
  }
</style>
