<!-- Under the Plate: who won it and on what record, where I came, and what its winner has through the next season. -->
<script lang="ts">
  import {usernameOf} from '../../../app/crowning.ts';
  import type {WonPlate} from '../../../app/plate.ts';
  import {rise} from '../../../kit/transitions.ts';
  import {ordinal, recordWords} from '../figures.ts';

  let {won}: {won: WonPlate} = $props();

  const {isMine, rows, mine, number} = $derived(won);
  const [first] = $derived(rows);
  const username = $derived(usernameOf(won.winnerId));
  const nearest = $derived(isMine ? rows[1] : undefined);
  const late = (index: number) => ({y: 16, delay: index * 90});
</script>

<div class="story">
  <div in:rise|global={late(0)}>
    <h2 tabindex="-1">{isMine ? 'You won the Plate' : `${username} won the Plate`}</h2>
    <p>
      {recordWords(first)} over the playoff weeks, the best of {rows.length} who played for it in season {number}.
    </p>
  </div>
  {#if nearest}
    <p in:rise|global={late(1)}>{usernameOf(nearest.memberId)} came closest, on {recordWords(nearest)}.</p>
  {:else if mine && !isMine}
    <div in:rise|global={late(1)}>
      <h3>You finished {ordinal(mine.place!)} of {rows.length}</h3>
      <p>Your playoff weeks came to {recordWords(mine)}.</p>
    </div>
  {/if}
  <div class="until" in:rise|global={late(2)}>
    <span class="nameplate">{username}</span>
    <p>{isMine ? 'Your' : 'Their'} name stands like this in the tables until the next Plate is won.</p>
  </div>
</div>

<style>
  .story {
    display: grid;
    gap: var(--space-5);
    text-align: center;
  }
  h2 {
    outline: none;
    font: var(--font-title);
    font-stretch: var(--width-condensed);
    overflow-wrap: anywhere;
    text-wrap: balance;
  }
  h3 {
    font: var(--font-headline);
  }
  p {
    margin-top: var(--space-1);
    font: var(--font-callout);
    color: var(--color-text-muted);
    overflow-wrap: anywhere;
    text-wrap: balance;
  }
  .until {
    display: grid;
    justify-items: center;
    gap: var(--space-2);
  }
  .until .nameplate {
    justify-self: center;
    overflow: hidden;
    text-overflow: ellipsis;
    font: var(--font-headline);
    font-stretch: var(--width-condensed);
  }
</style>
