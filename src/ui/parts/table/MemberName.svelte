<!-- A member in a table row: the username (on a nameplate for whoever won the last Plate), and one short line under it when there is something to say. -->
<script lang="ts">
  import {memberById} from '../../../app/hub.svelte.ts';
  import {plateHolderId} from '../../../app/plate.ts';

  let {memberId, note = ''}: {memberId: string; note?: string} = $props();
  const username = $derived(memberById(memberId)?.username ?? 'Member');
  const hasPlate = $derived(plateHolderId() === memberId);
</script>

<span class="member" style:--letters={username.length}>
  <span class={['name', hasPlate && 'nameplate']}>{username}</span>
  {#if note}<span class="note">{note}</span>{/if}
</span>

<style>
  .member {
    display: grid;
    min-width: 0;
    /* a long name is set smaller before it is cut */
    container-type: inline-size;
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
</style>
