<!-- The way to results I have not seen, wherever they would show: how many, never how they went. `betId`: that bet alone.
     Nothing else on the same screen may give them away (app/unseenResults.svelte.ts). -->
<script lang="ts">
  import {navigator} from '../../app/navigation.ts';
  import Icon from './Icon.svelte';

  let {
    count,
    betId,
    onopen,
  }: {count: number; betId?: string; /** before it leaves: a sheet closes */ onopen?: () => void} = $props();

  function open() {
    onopen?.();
    navigator.push({screen: 'result', betId});
  }
</script>

<button class="results" onclick={open}>
  {count === 1 ? 'A result is in' : `${count} results are in`}<Icon name="chevron" />
</button>

<style>
  .results {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    min-height: 50px;
    padding: 0 var(--space-4);
    border: 0;
    border-radius: var(--radius-medium);
    background: var(--color-surface-raised);
    font: var(--font-headline);
    transition: background-color var(--duration-fast) var(--ease-out);
  }
  .results:active {
    background: var(--color-surface-pressed);
  }
</style>
