<!-- Who this is, under their name: their face, their tier and how their season stands. -->
<script lang="ts">
  import {hub} from '../../../app/hub.svelte.ts';
  import {plateHolderId} from '../../../app/plate.ts';
  import type {Member, Standing} from '../../../model/types.ts';
  import Face from '../Face.svelte';
  import {ordinal, recordWords} from '../figures.ts';
  import {TIER_NAMES} from './trophies.ts';

  let {member, standing}: {member: Member; /** null: no season to tell of, or held back */ standing: Standing | null} =
    $props();
  const hasPlate = $derived(plateHolderId() === member.id);
</script>

<header>
  <Face memberId={member.id} size="large" />
  <div>
    <p class="tier">{TIER_NAMES[member.tier]} tier</p>
    {#if standing}
      <p>
        {ordinal(standing.rank)} of {hub.standings?.length}, {recordWords(standing)}{standing.isInPlayoffPosition
          ? ', in playoff position'
          : ''}
      </p>
    {/if}
    {#if hasPlate}<p><span class="nameplate">Plate winner</span></p>{/if}
  </div>
</header>

<style>
  header {
    display: flex;
    align-items: center;
    gap: var(--space-4);
  }
  header div {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  p {
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  .tier {
    font: var(--font-headline);
    color: var(--color-text);
  }
  .nameplate {
    display: inline-block;
  }
</style>
