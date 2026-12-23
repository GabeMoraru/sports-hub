<!-- On a member's page: this week, if they are my rival, and the weeks they were, newest first. Nothing if they never were.
     It reads their history, which the page holds. -->
<script lang="ts">
  import {seasonNumber} from '../../../app/crowning.ts';
  import {hub} from '../../../app/hub.svelte.ts';
  import {meetingsWith, rivalIds} from '../../../app/rival.svelte.ts';
  import type {Member} from '../../../model/types.ts';
  import {signed} from '../figures.ts';
  import SectionHeading from '../SectionHeading.svelte';

  let {member}: {member: Member} = $props();
  const isRival = $derived(rivalIds().includes(member.id));
  const meetings = $derived(meetingsWith(member.id));
</script>

{#if isRival || meetings.length}
  <SectionHeading title="Rival of the week" />
  <ul>
    {#if isRival}
      <li>
        <strong>This week</strong>
        <p>The higher profit takes it.</p>
      </li>
    {/if}
    {#each meetings as { seasonId, number, mine, theirs, outcome } (`${seasonId} ${number}`)}
      <li>
        <strong>{seasonId === hub.week?.seasonId ? '' : `Season ${seasonNumber(seasonId)}, `}Week {number}</strong>
        <p>
          {{won: 'You won', lost: `${member.username} won`, tied: 'Level'}[outcome]}: you {signed(mine.profit)}, them {signed(
            theirs.profit,
          )}
        </p>
      </li>
    {/each}
  </ul>
{/if}

<style>
  ul {
    display: grid;
    gap: var(--space-3);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  strong {
    font: var(--font-headline);
    color: var(--color-text);
  }
</style>
