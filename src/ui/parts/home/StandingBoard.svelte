<!-- Where I stand: the one ahead, me, the one behind. Places and profits are flaps; a profit that is still hidden (or
     mine, while it waits on results I haven't seen) is a blank one. Mine is the big row. Null rows: blank, loading.
     `isPosting`: the flaps turn over from blank as the board shows. -->
<script lang="ts">
  import type {StandingRow} from '../../../app/homeWeek.ts';
  import {navigator} from '../../../app/navigation.ts';
  import {areBankrollsWaiting} from '../../../app/table.svelte.ts';
  import {isMySeasonHeld} from '../../../app/unseenResults.svelte.ts';
  import {reorder} from '../../../kit/transitions.ts';
  import Face from '../Face.svelte';
  import FlapCard from '../FlapCard.svelte';
  import {BLANK_FACE} from '../flapFaces.ts';
  import {ordinal, signed} from '../figures.ts';

  let {
    rows,
    isBettingOpen,
    isPosting,
    placeOf,
  }: {
    rows: StandingRow[] | null;
    /** the season's places, and the week still hidden */
    isBettingOpen: boolean;
    isPosting: boolean;
    /** what the places are in, when it is not the season or the week: 'the Plate' */
    placeOf?: string;
  } = $props();

  const ROW_DELAY_MS = 90;
  /** as many as fit my flap at its large size */
  const MOST_BIG_FIGURES = 4;
  const LONG_NAME = 12;
  const single = (text: string) => ({upper: null, lower: text});
  const postDelay = (index: number) => (isPosting ? 260 + index * ROW_DELAY_MS : undefined);
  function movedFrom({place, previousPlace}: StandingRow) {
    if (place === null || previousPlace === null || place === previousPlace) return '';
    return `${place < previousPlace ? 'up' : 'down'} from ${ordinal(previousPlace)}`;
  }
  function describe(row: StandingRow) {
    const {profit} = row;
    return [
      row.isMe ? `You, ${row.username}` : row.username,
      row.place === null
        ? 'no place yet'
        : `${ordinal(row.place)} ${placeOf ? `for ${placeOf}` : isBettingOpen ? 'in the season' : 'this week'}`,
      row.record && `record ${row.record}`,
      profit === null ? 'this week hidden' : `${signed(profit)} chips this week`,
    ]
      .filter(Boolean)
      .join(', ');
  }
</script>

<div class="board">
  <div class="columns" aria-hidden="true">
    <span>{isBettingOpen && !placeOf ? 'Season' : 'Place'}</span><span>This week</span>
  </div>
  {#if rows}
    {#each rows as row, index (row.memberId)}
      {const {profit} = $derived(row)}
      <button
        class={['row', row.isMe && 'mine']}
        aria-label={describe(row)}
        animate:reorder
        onclick={() => navigator.push({screen: 'member', memberId: row.memberId})}
      >
        <span class="place">
          <FlapCard
            size={row.isMe ? 'final' : 'row'}
            face={row.place === null ? BLANK_FACE : single(String(row.place))}
            postDelay={postDelay(index)}
          />
        </span>
        <Face memberId={row.memberId} size={row.isMe ? 'row' : 'small'} />
        <span class="who" style:--letters={row.username.length}>
          <span class={['name', row.username.length > LONG_NAME && 'long']}>{row.username}</span>
          {#if row.isMe || row.record}
            <span class="record">
              {[row.record, row.isMe && movedFrom(row)].filter(Boolean).join(', ') ||
                (isMySeasonHeld() ? 'Your results first' : 'No results yet')}
            </span>
          {/if}
        </span>
        <span class="profit">
          <FlapCard
            size={row.isMe && profit !== null && signed(profit).length <= MOST_BIG_FIGURES ? 'final' : 'row'}
            face={profit === null ? BLANK_FACE : single(signed(profit))}
            postDelay={postDelay(index + 1)}
          />
        </span>
      </button>
    {/each}
  {:else}
    {#each [false, true, false] as isMine, index (index)}
      <div class={['row', isMine && 'mine']}>
        <span class="place"><FlapCard size={isMine ? 'final' : 'row'} face={BLANK_FACE} /></span>
        <span></span>
        <span class="who"></span>
        <span class="profit"><FlapCard size="row" face={BLANK_FACE} /></span>
      </div>
    {/each}
  {/if}
  {#if isBettingOpen && !areBankrollsWaiting() && rows && rows.length > 1}
    <p class="hiddenNote">Everyone else’s week stays blank until betting closes.</p>
  {/if}
</div>

<style>
  .board {
    /* my name is sized by the board's width (cqi) once that is what limits it */
    container-type: inline-size;
    margin-top: var(--space-3);
  }
  .columns {
    display: flex;
    justify-content: space-between;
    padding-bottom: var(--space-1);
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  .columns span {
    min-width: 54px;
    text-align: center;
  }
  .columns span + span {
    min-width: 88px;
  }
  .hiddenNote {
    padding-top: var(--space-1);
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  .row {
    display: grid;
    /* faces share a column, so the names start in line */
    grid-template-columns: 54px var(--face-row) 1fr 88px;
    align-items: center;
    justify-items: stretch;
    gap: var(--space-2);
    width: 100%;
    height: calc(48 * var(--pt));
    padding: 5px 0;
    border: 0;
    background: none;
    color: var(--color-text-muted);
    text-align: left;
    box-shadow: var(--shadow-groove);
    transition: color var(--duration-fast) var(--ease-out);
  }
  .row:active {
    color: var(--color-text);
  }
  .mine {
    height: calc(68 * var(--pt));
    padding: 7px 0;
    color: var(--color-text);
  }
  .place,
  .profit {
    height: 100%;
  }
  .who {
    display: grid;
    gap: 1px;
    min-width: 0;
    /* a name is set smaller before it is cut */
    container-type: inline-size;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: var(--font-team);
    font-size: clamp(0.65em, 172cqi / var(--letters), 0.9375em);
    font-stretch: var(--width-condensed);
  }
  .mine .name {
    font: var(--font-title);
    font-size: clamp(0.65em, 172cqi / var(--letters), 1.375em);
    font-stretch: var(--width-condensed);
  }
  .mine .long {
    font: var(--font-ticket-row);
    font-size: min(1.125em, 5.2cqi);
    font-stretch: var(--width-poster);
  }
  .record {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
</style>
