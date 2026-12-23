<!-- What a ticket is on, under its pick. The picks of a same game parlay stand under each other, held together by a bracket
     that points at their game. -->
<script lang="ts">
  import type {TicketPrint} from './ticketPrint.ts';

  let {detail, sameGame}: Pick<TicketPrint, 'detail' | 'sameGame'> = $props();
</script>

{#if sameGame}
  <span class="bracketed">
    <span class="legs">
      {#each sameGame.picks as pick (pick)}<span>{pick}</span>{/each}
    </span>
    <span class="game">{sameGame.gameLabel}</span>
  </span>
{:else}
  <span class="market">{detail}</span>
{/if}

<style>
  .market {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    line-height: 1.15;
  }
  .bracketed {
    display: grid;
    grid-template-columns: auto auto;
    align-items: center;
    gap: var(--space-2);
    line-height: 1.2;
  }
  .legs {
    display: grid;
    gap: 2px;
    padding-right: 14px;
    /* the bracket: from the middle of the first pick to the middle of the last */
    background:
      linear-gradient(currentcolor, currentcolor) right 0.6em / 8px 1.5px no-repeat,
      linear-gradient(currentcolor, currentcolor) right calc(100% - 0.6em) / 8px 1.5px no-repeat,
      linear-gradient(currentcolor, currentcolor) right 50% / 1.5px calc(100% - 1.2em) no-repeat;
  }
  .game {
    white-space: nowrap;
  }
</style>
