<!-- The way to the bracket, and what waits there: my match if there is one, or how the bracket stands. -->
<script lang="ts">
  import {hub, memberById} from '../../../app/hub.svelte.ts';
  import {navigator} from '../../../app/navigation.ts';
  import {championId, crownHidden} from '../../../app/crowning.ts';
  import {isInMatch, liveRound, projectedBracket, roundsOf} from '../../../model/bracket.ts';
  import Icon from '../Icon.svelte';
  import {ROUND_NAMES} from './bracketWords.ts';

  const real = $derived(hub.bracket ?? []);
  const isProjected = $derived(!real.length);
  const bracket = $derived(isProjected ? projectedBracket(hub.standings ?? []) : real);
  const round = $derived(liveRound(bracket));
  const match = $derived(bracket.find((one) => one.round === round && isInMatch(one, hub.memberId)));
  const opponent = $derived(
    match && memberById((match.higherSeedId === hub.memberId ? match.lowerSeedId : match.higherSeedId) ?? '')?.username,
  );
  const isDecided = $derived(!!championId());
  // a champion nobody has told me about yet is not told here
  const champion = $derived(crownHidden() ? null : memberById(championId() ?? '')?.username);
  const roundName = $derived(round === null ? '' : ROUND_NAMES[roundsOf(bracket) - round]);
</script>

{#if bracket.length}
  <button class="link" onclick={() => navigator.push({screen: 'bracket'})}>
    <span class="words">
      <span class="name">
        {champion ? `${champion} won it all` : isDecided ? 'The season has a champion' : 'Playoff bracket'}
      </span>
      <span class="note">
        {#if isDecided}
          {champion ? 'See the bracket' : 'See who won it'}
        {:else if isProjected}
          {opponent ? `If it ended today, you’d play ${opponent}` : 'Who plays whom if it ended today'}
        {:else}
          {opponent ? `${roundName}: you play ${opponent}` : `${roundName} this week`}
        {/if}
      </span>
    </span>
    <Icon name="chevron" />
  </button>
{/if}

<style>
  .link {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    width: 100%;
    min-height: 56px;
    margin: 0 0 var(--space-6);
    padding: var(--space-2) var(--space-3) var(--space-2) var(--space-4);
    border: 0;
    border-radius: var(--radius-medium);
    background: var(--color-surface-raised);
    text-align: left;
    transition: background-color var(--duration-fast) var(--ease-out);
  }
  .link:active {
    background: var(--color-surface-pressed);
  }
  @media (hover: hover) {
    .link:hover {
      background: var(--color-surface-pressed);
    }
  }
  .words {
    display: grid;
    min-width: 0;
  }
  .name {
    font: var(--font-headline);
  }
  .note {
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
</style>
