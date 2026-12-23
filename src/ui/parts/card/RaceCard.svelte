<!-- One day's card, printed on plain stock with a cut corner. With a `reading`, its games are told one after another. -->
<script lang="ts">
  import {animate, DURATION, EASE} from '../../../kit/motion.ts';
  import {isCleanCard, type DailyCard} from '../../../model/dailyCard.ts';
  import {hub} from '../../../app/hub.svelte.ts';
  import CardGameRow from './CardGameRow.svelte';
  import {dateOf, titleOf} from './cardWords.ts';
  import type {Reading} from './reading.svelte.ts';
  import {press, shine} from './shine.ts';

  let {
    card,
    now,
    reading = null,
    isMain = false,
  }: {card: DailyCard; now: number; reading?: Reading | null; isMain?: boolean} = $props();
  let stock: HTMLElement;

  const isRead = (index: number) => !reading || index < reading.read;
  const isClean = $derived((!reading || reading.isOver) && isCleanCard(card, hub.memberId ?? ''));
  $effect(() => {
    if (reading && isClean) shine(stock);
  });

  // each light gives the card a push from behind
  $effect(() => {
    if (!reading?.read) return;
    // on a short phone the last games are under the tab bar
    if (!reading.isOver)
      stock.querySelectorAll('li')[reading.read]?.scrollIntoView({block: 'nearest', behavior: 'smooth'});
    if (!reading.isSettled)
      animate(stock, [{transform: 'none'}, {transform: 'scale(1.006)', offset: 0.3}, {transform: 'none'}], {
        duration: DURATION.base,
        easing: EASE.out,
      });
  });
</script>

<article class="raceCard" bind:this={stock} aria-labelledby="card-{card.id}">
  <span class="stock" aria-hidden="true" style:view-transition-name={isMain ? 'daily-card' : undefined}></span>
  <header>
    <h2 id="card-{card.id}">{titleOf(card, now)}</h2>
    {#if isClean}
      <span class="stamp" {@attach press(!!reading)}>Clean card</span>
    {:else}
      <span class="date">{dateOf(card)}</span>
    {/if}
  </header>
  <ol>
    {#each card.games as game, index (game.gameId)}
      <CardGameRow
        {card}
        {game}
        {now}
        number={index + 1}
        isRead={isRead(index)}
        showsTakers={!reading || reading.isSettled}
      />
    {/each}
  </ol>
</article>

<style>
  .raceCard {
    position: relative;
    padding: var(--space-3) var(--space-4) var(--space-1);
    color: var(--color-paper-ink);
  }
  .stock {
    position: absolute;
    inset: 0;
    background: var(--color-paper-plain);
    /* the cut corner every punched card has, so that a stack of them lies one way */
    clip-path: polygon(0 0, calc(100% - 22px) 0, 100% 22px, 100% 100%, 0 100%);
  }
  header {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
    padding: 0 var(--space-3) var(--space-3) 0;
  }
  h2 {
    font: var(--font-large-title);
    font-stretch: var(--width-poster);
  }
  .date {
    flex: none;
    font: var(--font-callout);
    font-stretch: var(--width-figure);
    color: var(--color-paper-plain-ink-soft);
  }
  .stamp {
    flex: none;
    padding: 3px 7px 2px;
    border: 2.5px solid;
    border-radius: var(--radius-small);
    rotate: -6deg;
    font: var(--font-headline);
    font-stretch: var(--width-tight);
    font-weight: 900;
    white-space: nowrap;
    color: var(--color-stamp);
  }
  ol {
    position: relative;
    margin: 0;
    padding: 0;
    list-style: none;
  }
</style>
