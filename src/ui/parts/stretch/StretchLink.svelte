<!-- The way to the home stretch, while betting is closed and bets are open: how much is still to play, never how it
     stands. Nothing otherwise. -->
<script lang="ts">
  import {navigator} from '../../../app/navigation.ts';
  import {currentPhase, isStretchOn, stretchBets, stretchGames} from '../../../app/stretch.svelte.ts';
  import {isUnsettled} from '../../../model/limits.ts';
  import {count} from '../figures.ts';
  import Icon from '../Icon.svelte';

  const isOn = $derived(isStretchOn() && currentPhase() !== null);
  const isOver = $derived(currentPhase() === 'over');
  const games = $derived(isOn ? stretchGames() : []);
  const riding = $derived(isOn ? (stretchBets() ?? []).filter(isUnsettled).length : 0);
  const isLive = $derived(games.some(({game}) => game.state === 'live'));
</script>

{#if isOn}
  <button class="link" id="openStretch" onclick={() => navigator.push({screen: 'stretch'})}>
    <!-- three lanes and who is ahead: the track in small -->
    <svg viewBox="0 0 34 28" aria-hidden="true">
      <path class="lane" d="M0 9h34M0 18.500h34M0 28h34" />
      <path class="runner" d="M14 1h12v6H14ZM5 10.500h12v6H5ZM1 20h12v6H1Z" />
    </svg>
    <span class="words">
      <span class="name">{isOver ? 'The week is decided' : 'Watch the home stretch'}</span>
      <span class="note">
        {#if isOver}See who won it{:else}
          {isLive ? 'Live: ' : ''}{count(games.length, 'game')} left, {count(riding, 'bet')} riding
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
    gap: var(--space-3);
    width: 100%;
    min-height: 60px;
    margin: var(--space-2) 0 var(--space-5);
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
  svg {
    flex: none;
    width: 34px;
  }
  .lane {
    stroke: var(--color-line);
    stroke-width: 1.5;
  }
  .runner {
    fill: var(--color-lamp);
  }
  .words {
    flex: 1;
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
