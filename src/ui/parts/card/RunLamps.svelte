<!-- A run of five or more right picks, worn as lit lamps beside a name. Shorter runs show nothing. -->
<script lang="ts">
  import {RUN_WITH_LAMPS} from '../../../model/dailyCard.ts';

  let {run, most = RUN_WITH_LAMPS}: {run: number; most?: number} = $props();
</script>

{#if run >= RUN_WITH_LAMPS}
  <span class="lamps" role="img" aria-label="{run} right in a row">
    {#each {length: Math.min(run, most)}, lamp (lamp)}<i></i>{/each}
  </span>
{/if}

<style>
  .lamps {
    flex: none;
    display: inline-flex;
    gap: 2px;
    padding: 4px 5px;
    border-radius: var(--radius-flap);
    background: var(--color-flap);
    box-shadow: var(--shadow-recess);
  }
  i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--color-lamp);
  }
</style>
