<!-- A member in a table row: the username, and one short line under it when there is something to say. -->
<script lang="ts">
  import {memberById} from '../../../app/hub.svelte.ts';

  let {memberId, note = ''}: {memberId: string; note?: string} = $props();
</script>

<span class="member">
  <span class="name">{memberById(memberId)?.username ?? 'Member'}</span>
  {#if note}<span class="note">{note}</span>{/if}
</span>

<style>
  .member {
    display: grid;
    min-width: 0;
  }
  .name,
  .note {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .name {
    font: var(--font-headline);
    font-stretch: var(--width-condensed);
  }
  .note {
    font: var(--font-caption);
    font-stretch: var(--width-figure);
    color: var(--color-text-muted);
  }
</style>
