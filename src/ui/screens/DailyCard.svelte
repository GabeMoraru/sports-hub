<!-- Today's card: my run in lamps, a side to punch in each game, and the week's table. A card that is over and not read yet
     comes first and is read once, light by light; a tap on it ends that, and it can be watched again. -->
<script lang="ts">
  import {untrack} from 'svelte';
  import {markCardRead, sideOn, todaysCard, unreadCard} from '../../app/dailyCard.svelte.ts';
  import {hub, showCardTable} from '../../app/hub.svelte.ts';
  import {navigator} from '../../app/navigation.ts';
  import {focusNext} from '../../kit/screenFocus.ts';
  import Screen from '../../kit/ui/Screen.svelte';
  import {fold} from '../../kit/transitions.ts';
  import CardTable from '../parts/card/CardTable.svelte';
  import RaceCard from '../parts/card/RaceCard.svelte';
  import {createReading, type Reading} from '../parts/card/reading.svelte.ts';
  import RunBoard from '../parts/card/RunBoard.svelte';
  import EmptyState from '../parts/EmptyState.svelte';
  import OfflineLine from '../parts/OfflineLine.svelte';
  import SectionHeading from '../parts/SectionHeading.svelte';
  import {createTicker} from '../parts/ticker.svelte.ts';

  $effect(showCardTable);
  const clock = createTicker(5000);

  // decided as the screen opens, so that nothing changes places while it is looked at
  const waiting = untrack(unreadCard);
  const reading: Reading | null = waiting
    ? createReading(waiting, hub.memberId ?? '', () => markCardRead(waiting.id))
    : null;
  $effect(() => untrack(() => reading?.start()));

  function readAgain() {
    reading?.start();
    void focusNext('#skipReading');
  }
  function skip() {
    reading?.skip();
    void focusNext('#readAgain');
  }

  const today = $derived(todaysCard(clock.now));
  const cards = $derived.by(() => {
    const rest = (hub.cards ?? []).filter((card) => card.id !== waiting?.id);
    return waiting ? [waiting, ...rest] : rest;
  });
  const myRow = $derived(hub.cardTable?.rows.find(({memberId}) => memberId === hub.memberId));
  // what was counted up stays up until the screen is left: today's games have moved the table's number on
  const run = $derived(reading?.run ?? myRow?.run ?? 0);
  const isNew = $derived(hub.cardTable !== undefined && !myRow && !hub.cards?.some((card) => card.games.some(sideOn)));
  const readWords = $derived(
    reading &&
      `${reading.right} of ${reading.counted} right. ${reading.run ? `That made ${reading.run} in a row.` : ''}`,
  );
</script>

<Screen id="card" title="Daily card" onback={() => navigator.pop()}>
  <OfflineLine />
  {#if hub.cards && !cards.length}
    <EmptyState title="No card today" text="There is one on every day with three games or more to pick." />
  {:else}
    {#if isNew}
      <p class="rule">
        Pick a side in each game before it starts. No chips ride on it: it only counts how many you get right, and how
        many in a row. Skip a day and your run waits.
      </p>
    {:else}
      <RunBoard {run} isReading={!!reading && !reading.isOver} />
    {/if}
    {#each cards as card (card.id)}
      <div class="card">
        <RaceCard
          {card}
          now={clock.now}
          isMain={card === cards[0]}
          reading={card.id === waiting?.id ? reading : null}
        />
        {#if reading && card.id === waiting?.id}
          {#if !reading.isOver}
            <!-- anywhere on the card ends the reading -->
            <button class="skip" id="skipReading" aria-label="Skip to the end" onclick={skip}></button>
          {:else}
            <div class="after" in:fold>
              <p role="status">{readWords}</p>
              <button class="again" id="readAgain" onclick={readAgain}>Read it again</button>
            </div>
          {/if}
        {/if}
      </div>
    {/each}
    {#if waiting && !today}<p class="rule">The next card is up in the morning.</p>{/if}
    <SectionHeading title="This week’s card" />
    {#if hub.cardTable !== undefined}<CardTable />{/if}
  {/if}
</Screen>

<style>
  .rule {
    margin-bottom: var(--space-4);
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  .card {
    position: relative;
  }
  .card + .card {
    margin-top: var(--space-5);
  }
  .skip {
    position: absolute;
    inset: 0;
    z-index: 4;
    border: 0;
    background: none;
  }
  .after {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  .again {
    flex: none;
    min-height: var(--tap-min);
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    font-weight: 700;
    color: var(--color-text);
  }
  .again:active {
    color: var(--color-text-muted);
  }
</style>
