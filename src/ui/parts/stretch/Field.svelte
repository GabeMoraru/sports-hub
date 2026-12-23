<!-- The lanes as rows that can be tapped, read aloud and scrolled, laid exactly over the 3D track (scenes/stretch.ts), which
     follows `scroll`. My row sticks to the edge it would leave by. `isFlat`: no WebGL, so the rows draw themselves. -->
<script lang="ts">
  import {hub} from '../../../app/hub.svelte.ts';
  import {reorder} from '../../../kit/transitions.ts';
  import type {Runner} from '../../../model/stretch.ts';
  import {signed} from '../figures.ts';
  import {nameOf, spokenRunner} from './stretchWords.ts';

  let {
    runners,
    rowHeight,
    range,
    selectedId,
    isFlat,
    isFinal,
    onselect,
    scroll = $bindable(),
  }: {
    runners: Runner[];
    rowHeight: number;
    range: readonly [number, number];
    selectedId: string | null;
    isFlat: boolean;
    isFinal: boolean;
    onselect: (memberId: string) => void;
    scroll: number;
  } = $props();

  const shareOf = (chips: number) => Math.max(0, Math.min(100, ((chips - range[0]) / (range[1] - range[0])) * 100));
</script>

<ol
  class={['lanes', isFlat && 'flat']}
  style:--row="{rowHeight}px"
  onscroll={(event) => (scroll = event.currentTarget.scrollTop)}
>
  {#each runners as runner (runner.memberId)}
    {const isMine = $derived(runner.memberId === hub.memberId)}
    <li class={[isMine && 'mine']} animate:reorder>
      <button
        class={[runner.memberId === selectedId && 'selected']}
        aria-label={spokenRunner(runner, isFinal)}
        aria-pressed={runner.memberId === selectedId}
        onclick={() => onselect(runner.memberId)}
      >
        {#if isFlat}
          <span class="place">{runner.place === null ? '' : (runner.isTied ? 'T' : '') + runner.place}</span>
          <span class="name">{nameOf(runner.memberId)}</span>
          <span class="figure">{signed(runner.now)}</span>
          <span class="bar" style:transform="scaleX({shareOf(runner.now) / 100})"></span>
        {/if}
      </button>
    </li>
  {/each}
</ol>

<style>
  .lanes {
    height: 100%;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    touch-action: var(--screen-touch-action);
    overscroll-behavior: contain;
    list-style: none;
    scrollbar-width: none;
  }
  li {
    height: var(--row);
  }
  .mine {
    position: sticky;
    top: 0;
    bottom: 0;
    z-index: 1;
  }
  button {
    display: block;
    position: relative;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    border-radius: var(--radius-small);
    background: none;
    transition: background-color var(--duration-fast) var(--ease-out);
  }
  button.selected {
    background: color-mix(in srgb, var(--color-text) 9%, transparent);
  }
  button:active {
    background: color-mix(in srgb, var(--color-text) 14%, transparent);
  }
  .flat button {
    display: grid;
    grid-template-columns: 2.6em minmax(0, 1fr) auto;
    align-items: center;
    padding: 0 var(--page-gutter);
    font: var(--font-team);
    text-align: left;
  }
  .flat .mine button {
    background: var(--color-accent);
    color: var(--color-on-accent);
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .figure {
    font-variant-numeric: tabular-nums;
  }
  .bar {
    position: absolute;
    left: 0;
    bottom: 1px;
    width: 100%;
    height: 3px;
    background: currentColor;
    transform-origin: left;
    transition: transform var(--duration-slow) var(--ease-out);
  }
  /* kit.css lets colors still change, and a runner's own would take this long */
  @media (prefers-reduced-motion: reduce) {
    .bar {
      transition: none;
    }
  }
</style>
