<!-- Settled tickets I haven't looked at, face down in a pile: says how many, never how they went. Opens the reveal. -->
<script lang="ts">
  import {navigator} from '../../../app/navigation.ts';
  import Icon from '../Icon.svelte';
  import Paper from '../Paper.svelte';

  let {count}: {count: number} = $props();
  const underneath = $derived(Math.min(count - 1, 2));
</script>

<button class="waiting" id="seeResults" onclick={() => navigator.push({screen: 'result'})}>
  {#each {length: underneath}, index (index)}
    <span class={['sheet', index === underneath - 1 ? 'second' : 'third']}><Paper edges="left" /></span>
  {/each}
  <span class="sheet"><Paper edges="left" /></span>
  <span class="words">
    <span class="title">{count === 1 ? '1 result is in' : `${count} results are in`}</span>
    <span class="text">{count === 1 ? 'See how it went' : 'See how they went'}</span>
  </span>
  <Icon name="chevron" />
</button>

<style>
  .waiting {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    min-height: 62px;
    margin: var(--space-2) 0 var(--space-5);
    padding: 0 var(--space-4) 0 22px;
    border: 0;
    background: none;
    color: var(--color-paper-ink);
    text-align: left;
    transition: transform var(--duration-fast) var(--ease-out);
  }
  .waiting:active {
    transform: scale(0.98);
  }
  .sheet {
    position: absolute;
    inset: 0;
  }
  /* the tickets underneath stick out a little, turned */
  .second {
    transform: translateY(5px) rotate(-0.8deg);
    filter: brightness(0.82);
  }
  .third {
    transform: translateY(3px) rotate(1deg);
    filter: brightness(0.7);
  }
  .words {
    position: relative;
    display: grid;
    gap: 1px;
  }
  .waiting :global(svg.icon) {
    position: relative;
  }
  .title {
    font: var(--font-ticket-row);
    font-stretch: var(--width-figure);
  }
  .text {
    font: var(--font-callout);
    color: var(--color-paper-ink-soft);
  }
</style>
