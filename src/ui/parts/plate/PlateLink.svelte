<!-- The way to the Plate's table, beside the bracket's: my place in it, or what it is. Nothing without a Plate. -->
<script lang="ts">
  import {hub} from '../../../app/hub.svelte.ts';
  import {navigator} from '../../../app/navigation.ts';
  import {isInPlate, plateTable} from '../../../app/plate.ts';
  import Icon from '../Icon.svelte';
  import {myPlaceWords, WHO_PLAYS} from './plateWords.ts';

  const table = $derived(plateTable());
  const mine = $derived(table && isInPlate(hub.memberId) ? myPlaceWords(table.rows, hub.memberId) : '');
</script>

{#if table}
  <button class="linkCard" id="plateLink" onclick={() => navigator.push({screen: 'plate'})}>
    <span class="words">
      <span class="name">The Plate</span>
      <span class="note">{mine || WHO_PLAYS}</span>
    </span>
    <Icon name="chevron" />
  </button>
{/if}
