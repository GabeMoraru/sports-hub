<!-- How my bets on this member's picks went this season, and how often anyone tailed them. Counts, never chips; nothing when
     there is nothing to tell. -->
<script lang="ts">
  import {myFollowRecord, timesTailed} from '../../../app/follows.ts';
  import {hub, showHistory} from '../../../app/hub.svelte.ts';
  import type {Member} from '../../../model/types.ts';
  import {count} from '../figures.ts';
  import {tallyWords} from '../followWords.ts';

  let {member}: {member: Member} = $props();
  $effect(() => (hub.memberId ? showHistory(hub.memberId) : undefined));

  const mine = $derived(myFollowRecord(member.id));
  const times = $derived(timesTailed(member.id));
  const lines = $derived(
    [
      mine && tallyWords('tailed', member.username, mine.tailed),
      mine && tallyWords('faded', member.username, mine.faded),
      times > 0 && `Tailed ${count(times, 'time')} this season in all.`,
    ].filter((line): line is string => !!line),
  );
</script>

{#if lines.length}
  <div class="followTally">
    {#each lines as line (line)}<p>{line}</p>{/each}
  </div>
{/if}

<style>
  .followTally {
    display: grid;
    gap: var(--space-1);
    margin-top: var(--space-4);
    font: var(--font-callout);
    text-align: center;
    text-wrap: balance;
  }
  p:last-child {
    color: var(--color-text-muted);
  }
</style>
