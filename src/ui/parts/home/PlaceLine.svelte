<!-- Where I stand, in one line: my place on a flap, what it is in and how I came to it, and this week's profit (a blank flap
     while it waits on results I haven't seen). A tap opens the whole table. No `mine`: blank, loading. `isPosting`: the
     flaps turn over from blank as Home shows. -->
<script lang="ts">
  import type {MyPlace} from '../../../app/homeWeek.ts';
  import FlapCard from '../FlapCard.svelte';
  import {BLANK_FACE} from '../flapFaces.ts';
  import {ordinal, signed} from '../figures.ts';

  let {id, mine, isPosting, onopen}: {id: string; mine: MyPlace | null; isPosting: boolean; onopen: () => void} =
    $props();

  const face = (text: string | null) => (text === null ? BLANK_FACE : {upper: null, lower: text});
  const WHERE = {season: 'in the season', week: 'this week', plate: 'for the Plate'};
  function titleOf({place, in: where, profit}: MyPlace) {
    if (place !== null) return `${ordinal(place)} ${WHERE[where]}`;
    return where === 'week' && profit !== null ? 'No place this week' : 'No place yet';
  }
  function noteOf({place, previousPlace, record}: MyPlace) {
    const isMoved = place !== null && previousPlace !== null && place !== previousPlace;
    const moved = isMoved && `${place < previousPlace ? 'up' : 'down'} from ${ordinal(previousPlace)}`;
    return [record, moved].filter(Boolean).join(', ');
  }
</script>

{#if mine}
  <button class="placeLine" {id} onclick={onopen}>
    <span class="flap place" aria-hidden="true">
      <FlapCard
        size="row"
        face={face(mine.place === null ? null : String(mine.place))}
        postDelay={isPosting ? 260 : undefined}
      />
    </span>
    <span class="words">
      <span class="title">{titleOf(mine)}</span>
      {#if noteOf(mine)}<span class="note">{noteOf(mine)}</span>{/if}
    </span>
    <span class="profit">
      <span class="srOnly">{mine.profit === null ? 'Your results come first' : `${signed(mine.profit)} chips`}</span>
      <span class="flap" aria-hidden="true">
        <FlapCard
          size="row"
          face={face(mine.profit === null ? null : signed(mine.profit))}
          postDelay={isPosting ? 440 : undefined}
        />
      </span>
      <span class="note">{mine.in === 'week' ? 'Profit' : 'This week'}</span>
    </span>
  </button>
{:else}
  <div class="placeLine">
    <span class="flap place"><FlapCard size="row" face={BLANK_FACE} /></span>
    <span></span>
    <span class="flap"><FlapCard size="row" face={BLANK_FACE} /></span>
  </div>
{/if}

<style>
  .placeLine {
    display: grid;
    grid-template-columns: calc(44 * var(--pt)) minmax(0, 1fr) calc(80 * var(--pt));
    align-items: center;
    gap: var(--space-3);
    width: 100%;
    min-height: calc(56 * var(--pt));
    margin-top: var(--space-4);
    padding: 0;
    border: 0;
    background: none;
    color: var(--color-text);
    text-align: left;
  }
  .flap {
    display: block;
    height: calc(34 * var(--pt));
  }
  .place {
    height: calc(44 * var(--pt));
  }
  .words {
    display: grid;
    min-width: 0;
  }
  .title {
    font: var(--font-headline);
    font-stretch: var(--width-figure);
  }
  .note {
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  .profit {
    display: grid;
    gap: 2px;
    text-align: center;
  }
  button.placeLine {
    transition: transform var(--duration-fast) var(--ease-out);
  }
  button.placeLine:active {
    transform: scale(0.98);
  }
</style>
