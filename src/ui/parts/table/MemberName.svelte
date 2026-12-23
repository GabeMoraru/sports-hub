<!-- A member in a table row: their face where the column has room for one, the username (on a nameplate for whoever won the last Plate), and one short line under it when there is something to say. `mark`: a word that line opens with. -->
<script lang="ts">
  import {memberById} from '../../../app/hub.svelte.ts';
  import {plateHolderId} from '../../../app/plate.ts';
  import Face from '../Face.svelte';

  let {memberId, note = '', mark = ''}: {memberId: string; note?: string; mark?: string} = $props();
  const username = $derived(memberById(memberId)?.username ?? 'Member');
  const hasPlate = $derived(plateHolderId() === memberId);
</script>

<span class="member">
  <span class="line">
    <span class="face"><Face {memberId} size="small" /></span>
    <span class="words" style:--letters={username.length}>
      <span class={['name', hasPlate && 'nameplate']}>{username}</span>
      {#if mark || note}
        <span class="note">
          {#if mark}<span class="mark">{mark}</span>{/if}
          {note}
        </span>
      {/if}
    </span>
  </span>
</span>

<style>
  .member {
    min-width: 0;
    container-type: inline-size;
  }
  .line {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .words {
    flex: 1;
    display: grid;
    min-width: 0;
    /* a long name is set smaller before it is cut */
    container-type: inline-size;
  }
  /* the name comes first */
  @container (width < 8em) {
    .face {
      display: none;
    }
  }
  .name,
  .note {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .name {
    font: var(--font-headline);
    font-size: clamp(0.65em, 172cqi / var(--letters), 1.0625em);
    font-stretch: var(--width-condensed);
  }
  .note {
    font: var(--font-caption);
    font-stretch: var(--width-figure);
    color: var(--color-text-muted);
  }
  .mark {
    margin-right: 2px;
    padding: 0 5px;
    border-radius: var(--radius-flap);
    background: var(--color-flap);
    color: var(--color-text);
  }
</style>
