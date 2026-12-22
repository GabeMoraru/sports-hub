<!-- The table before it loads: blank flaps in place. -->
<script lang="ts">
  import FlapCard from '../FlapCard.svelte';
  import {BLANK_FACE} from '../flapFaces.ts';
</script>

<div class="skeleton" role="status" aria-label="Loading the table">
  {#each {length: 8}, index (index)}
    <div class="row">
      <span class="place"><FlapCard face={BLANK_FACE} size="row" /></span>
      <span class="chips"><FlapCard face={BLANK_FACE} size="row" /></span>
    </div>
  {/each}
</div>

<style>
  .skeleton {
    padding-top: var(--space-6);
  }
  .row {
    display: flex;
    justify-content: space-between;
    padding: var(--space-2) var(--space-1);
    box-shadow: var(--shadow-groove);
  }
  .place,
  .chips {
    height: calc(36 * var(--pt));
  }
  .place {
    width: 40px;
  }
  .chips {
    width: 66px;
  }
</style>
