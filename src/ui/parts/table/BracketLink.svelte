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
  <button class="linkCard" onclick={() => navigator.push({screen: 'bracket'})}>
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
