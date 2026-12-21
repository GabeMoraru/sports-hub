<!-- Another member: record, head-to-head, bets anyone may see. Placeholder. -->
<script lang="ts">
  import {memberById} from '../../app/hub.svelte.ts';
  import {navigator} from '../../app/navigation.ts';
  import Screen from '../../kit/ui/Screen.svelte';
  import EmptyState from '../parts/EmptyState.svelte';

  let {memberId}: {memberId: string} = $props();
  const member = $derived(memberById(memberId));
</script>

<Screen id="member" title={member?.username ?? 'Member'} onback={() => navigator.pop()}>
  <EmptyState title={member?.username ?? 'Member not found'} text="Their record and bets go here." />
</Screen>
