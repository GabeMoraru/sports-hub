<!-- The five tabs. My bets counts results not seen yet. -->
<script lang="ts">
  import {currentTab, openTab, TABS, type Tab} from '../../app/navigation.ts';
  import {unseenResults} from '../../app/unseenResults.svelte.ts';
  import {popIn, popOut, pulse} from '../../kit/transitions.ts';
  import Icon from './Icon.svelte';
  import type {IconName} from './icons.ts';

  const LOOKS: Record<Tab, {label: string; icon: IconName}> = {
    home: {label: 'Home', icon: 'home'},
    odds: {label: 'Odds', icon: 'odds'},
    bets: {label: 'My bets', icon: 'ticket'},
    standings: {label: 'Standings', icon: 'standings'},
    profile: {label: 'Profile', icon: 'person'},
  };
  const active = $derived(currentTab());
  const newResults = $derived(unseenResults().length);
</script>

<nav class="tabBar" aria-label="Main">
  {#each TABS as tab (tab)}
    <button id="tab-{tab}" aria-current={active === tab ? 'page' : undefined} onclick={() => openTab(tab)}>
      <Icon name={LOOKS[tab].icon} />
      {LOOKS[tab].label}
      {#if tab === 'bets' && newResults}
        <span class="count" in:popIn out:popOut {@attach pulse(newResults)}>
          {newResults}<span class="srOnly"> new {newResults === 1 ? 'result' : 'results'}</span>
        </span>
      {/if}
    </button>
  {/each}
</nav>

<style>
  .tabBar {
    position: relative;
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    height: calc(var(--tab-bar-height) + var(--bottom-clear));
    padding: 0 calc(var(--space-1) + var(--safe-right)) var(--bottom-clear) calc(var(--space-1) + var(--safe-left));
    background: var(--color-surface);
    box-shadow: 0 -1px 0 var(--color-seam);
  }
  button {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    padding: 0;
    border: 0;
    background: none;
    font: var(--font-tab);
    font-size: min(0.6875em, 4vw);
    color: var(--color-text-muted);
    transition: color var(--duration-fast) var(--ease-out);
  }
  button[aria-current],
  button:active {
    color: var(--color-text);
  }
  @media (hover: hover) {
    button:hover {
      color: var(--color-text);
    }
  }
  .count {
    position: absolute;
    top: 3px;
    left: calc(50% + 4px);
    min-width: 18px;
    padding: 2px 5px;
    border-radius: var(--radius-pill);
    background: var(--color-warm);
    color: var(--color-on-accent);
    font: var(--font-tab);
    font-size: 1em;
    font-weight: 800;
    text-align: center;
  }
</style>
