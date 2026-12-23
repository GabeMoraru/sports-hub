<!-- Who took which side, once the game has started: one bar split in two, the names under their side. Mine comes first. -->
<script lang="ts">
  import {tick} from 'svelte';
  import {animate} from '../../../kit/motion.ts';
  import {hub, memberById} from '../../../app/hub.svelte.ts';
  import {fold} from '../../../kit/transitions.ts';
  import {reprint} from '../reprint.ts';
  import type {CardGame, CardSide} from '../../../model/dailyCard.ts';

  let {game}: {game: CardGame} = $props();

  const SHOWN = 3;
  let isWhole = $state(false);
  const namesOf = (side: CardSide) =>
    (game.takers?.[side] ?? [])
      .flatMap((id) => (id === hub.memberId ? 'You' : (memberById(id)?.username ?? [])))
      .sort((a, b) => Number(b === 'You') - Number(a === 'You') || a.localeCompare(b));
  const away = $derived(namesOf('away'));
  const home = $derived(namesOf('home'));
  /** the names are there at once and the games below slide to make room */
  async function toggle({currentTarget}: MouseEvent) {
    const rows = [...(currentTarget as HTMLElement).closest('ol')!.children];
    const topOf = (row: Element) => row.getBoundingClientRect().top;
    const before = rows.map(topOf);
    isWhole = !isWhole;
    await tick();
    rows.forEach((row, index) => {
      const moved = before[index] - topOf(row);
      if (moved) animate(row, [{transform: `translateY(${moved}px)`}, {transform: 'none'}]);
    });
  }
</script>

{#snippet lists()}
  {#each [away, home] as names, side (side)}
    {const left = $derived(names.length - SHOWN)}
    <span {@attach reprint(isWhole)}>
      <strong>{names.length}</strong>
      {names.slice(0, isWhole ? undefined : SHOWN).join(', ')}
      {#if left > 0}<strong class="more">{isWhole ? 'Show fewer' : `and ${left} more`}</strong>{/if}
    </span>
  {/each}
{/snippet}

<div class="takers" transition:fold>
  {#if away.length + home.length}
    <div
      class="bar"
      role="img"
      aria-label="{away.length} took the {game.away.name}, {home.length} the {game.home.name}. In that order:"
    >
      <i style:flex-grow={away.length}></i><i class="home" style:flex-grow={home.length}></i>
    </div>
    {#if Math.max(away.length, home.length) > SHOWN}
      <!-- all of it is the button: one of its own under every game would be most of the card -->
      <button class="names" aria-expanded={isWhole} onclick={toggle}>{@render lists()}</button>
    {:else}
      <div class="names">{@render lists()}</div>
    {/if}
  {:else}
    <p>Nobody picked this one.</p>
  {/if}
</div>

<style>
  .takers {
    padding-top: var(--space-2);
    font: var(--font-caption);
    font-stretch: var(--width-figure);
    color: var(--color-paper-plain-ink-soft);
  }
  .bar {
    display: flex;
    gap: 2px;
    height: 6px;
  }
  i {
    flex: 0 1 0;
    background: var(--color-paper-ink);
    transition: flex-grow var(--duration-base) var(--ease-out);
  }
  .home {
    background: var(--color-stamp);
  }
  .names {
    display: grid;
    align-items: start;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3);
    padding-top: var(--space-1);
  }
  .names span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  strong {
    font-weight: 800;
    color: var(--color-paper-ink);
  }
  .more {
    white-space: nowrap;
  }
  button {
    width: 100%;
    min-height: var(--tap-min);
    padding: 0 0 var(--space-1);
    border: 0;
    background: none;
    font: inherit;
    font-stretch: inherit;
    color: inherit;
    text-align: left;
  }
  button:active {
    color: var(--color-paper-ink);
  }
</style>
