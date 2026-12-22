<!-- Over a decided bracket: who won it, and the way back to their crowning. -->
<script lang="ts">
  import {hub, memberById} from '../../../app/hub.svelte.ts';
  import {navigator} from '../../../app/navigation.ts';
  import {runOf, seedOf} from '../../../model/crowning.ts';
  import type {Member, PlayoffMatch} from '../../../model/types.ts';
  import {scoreOf} from './crownWords.ts';

  let {champion, bracket}: {champion: Member; bracket: PlayoffMatch[]} = $props();
  const final = $derived(runOf(bracket, champion.id).at(-1)!);
  const beaten = $derived(memberById(final.rivalId)?.username ?? 'Member');
</script>

<div class="champion">
  <h2>{champion.id === hub.memberId ? 'You won the season' : `${champion.username} won the season`}</h2>
  <p>The {seedOf(bracket, champion.id)} seed beat {beaten} in the final, {scoreOf(final)}.</p>
  <button
    class="button"
    id="seeCrowning"
    onclick={() => navigator.push({screen: 'crowning', seasonId: hub.week!.seasonId})}
  >
    See the cup
  </button>
</div>

<style>
  .champion {
    padding: var(--space-2) var(--space-1) var(--space-6);
  }
  h2 {
    font: var(--font-large-title);
    font-stretch: var(--width-condensed);
    overflow-wrap: anywhere;
    text-wrap: balance;
  }
  p {
    margin: var(--space-1) 0 var(--space-4);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
</style>
