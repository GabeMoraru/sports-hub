<!-- The week is decided: the first three, where I came, and the ways on. A match: its two. -->
<script lang="ts">
  import {hub} from '../../../app/hub.svelte.ts';
  import {navigator, openTab} from '../../../app/navigation.ts';
  import {standingsView} from '../../../app/table.svelte.ts';
  import {isMyWeekHeld, unseenResults} from '../../../app/unseenResults.svelte.ts';
  import {rise} from '../../../kit/transitions.ts';
  import type {Runner} from '../../../model/stretch.ts';
  import {ordinal, signed} from '../figures.ts';
  import {dayAndTime} from '../home/times.ts';
  import {nameOf} from './stretchWords.ts';

  let {field}: {field: Runner[]} = $props();

  const podium = $derived(field.filter(({place}) => place !== null).slice(0, 3));
  const mine = $derived(field.find(({memberId}) => memberId === hub.memberId));
  const listed = $derived(mine && !podium.includes(mine) ? [...podium.slice(0, 2), mine] : podium);
  const waiting = $derived(isMyWeekHeld() ? unseenResults().length : 0);
  function seeStandings() {
    standingsView.tab = 'week';
    openTab('standings');
  }
</script>

<div class="finish" in:rise|global={{y: 24}}>
  <ol>
    {#each listed as runner (runner.memberId)}
      <li class={[runner === mine && 'mine']}>
        <span>{runner.place === null ? '–' : runner.isTied ? 'T' + runner.place : ordinal(runner.place)}</span>
        <span class="name">{runner === mine ? 'You' : nameOf(runner.memberId)}</span>
        <span class="figure">{signed(runner.now)}</span>
      </li>
    {/each}
  </ol>
  {#if hub.week && hub.week.status !== 'final'}
    <p>Every bet is settled. Official {dayAndTime(hub.week.finalizesAt)}.</p>
  {/if}
  <div class="ways">
    {#if waiting}
      <button class="button" onclick={() => navigator.push({screen: 'result'})}>
        See your {waiting === 1 ? 'result' : 'results'}
      </button>
    {/if}
    <button class="button" onclick={seeStandings}>See the standings</button>
  </div>
</div>

<style>
  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: grid;
    grid-template-columns: 2.4em minmax(0, 1fr) auto;
    padding: 4px 0;
    font: var(--font-headline);
    color: var(--color-text-muted);
  }
  li:first-child,
  .mine {
    color: var(--color-text);
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .figure {
    font-variant-numeric: tabular-nums;
  }
  p {
    margin: var(--space-1) 0 var(--space-3);
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  .ways .button {
    padding-inline: var(--space-2);
  }
  .ways {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    gap: var(--space-2);
  }
</style>
