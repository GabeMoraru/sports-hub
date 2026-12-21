<!-- A game's player props: one market at a time, for one team or both, or any player by name. While they load, blank flaps
     keep their place; if that drags on it says so, and the lines above stay usable. -->
<script lang="ts">
  import {hub} from '../../../app/hub.svelte.ts';
  import {afterPaced} from '../../../kit/pace.svelte.ts';
  import {fold, popIn, popOut, reorder, reveal} from '../../../kit/transitions.ts';
  import {STAT_NAMES} from '../../../model/labels.ts';
  import type {Game, PropStat} from '../../../model/types.ts';
  import EmptyState from '../EmptyState.svelte';
  import ErrorState from '../ErrorState.svelte';
  import Icon from '../Icon.svelte';
  import PropRow from './PropRow.svelte';
  import {findProps, isOneWay, SHORT_STAT_NAMES, statsOf, type PropMarket} from './propsView.ts';

  let {game, props}: {game: Game; props: PropMarket[] | null} = $props();

  const LOADING_ROWS = 5;
  const SLOW_MS = 8000;
  let chosenStat = $state<PropStat | null>(null);
  let teamId = $state<string | null>(null);
  let search = $state('');
  let isSlow = $state(false);

  const isSearching = $derived(search.trim() !== '');
  const inTeam = $derived((props ?? []).filter((market) => !teamId || market.prop.teamId === teamId));
  const stats = $derived(statsOf(inTeam));
  const stat = $derived(chosenStat && stats.includes(chosenStat) ? chosenStat : (stats[0] ?? null));
  const found = $derived(findProps(props ?? [], {stat, teamId, search}));
  const isAllOneWay = $derived(found.length > 0 && found.every(isOneWay));
  const teams = $derived([
    [null, 'Both'],
    [game.away.id, game.away.abbreviation],
    [game.home.id, game.home.abbreviation],
  ] as const);
  const wayOffered = $derived(found[0]?.selections[0].side === 'yes' ? 'To score' : 'Over only');

  $effect(() => {
    isSlow = false;
    return props === null ? afterPaced(SLOW_MS, () => (isSlow = true)) : undefined;
  });
</script>

{#if props === null && hub.isOffline}
  <ErrorState title="No props saved for this game" text="They load the next time you open it with a connection." />
{:else if props?.length === 0}
  <EmptyState
    title="No player props yet"
    text="The book hasn’t posted any for this game. They usually go up closer to the start, and show here by themselves."
  />
{:else}
  <div class="browser">
    <div class="finder">
      <div class="search">
        <input
          class="field"
          type="text"
          inputmode="search"
          enterkeyhint="search"
          autocomplete="off"
          autocapitalize="words"
          spellcheck="false"
          placeholder="Find a player"
          aria-label="Find a player"
          disabled={props === null}
          bind:value={search}
        />
        {#if search}
          <button class="clear" aria-label="Clear the search" onclick={() => (search = '')} in:popIn out:popOut>
            <Icon name="close" />
          </button>
        {/if}
      </div>
      <div class="teams" role="group" aria-label="Team">
        {#each teams as [id, name] (name)}
          <button aria-pressed={teamId === id} disabled={props === null} onclick={() => (teamId = id)}>{name}</button>
        {/each}
      </div>
    </div>

    {#if !isSearching}
      <div class="markets" role="group" aria-label="Market" transition:fold>
        {#each stats as one (one)}
          <button
            aria-pressed={stat === one}
            aria-label={STAT_NAMES[one]}
            onclick={() => (chosenStat = one)}
            animate:reorder
            in:popIn
            out:popOut
          >
            {SHORT_STAT_NAMES[one]}
          </button>
        {:else}
          {#each {length: 3}, blank (blank)}<span class="blank"></span>{/each}
        {/each}
      </div>
    {/if}

    {#if isSlow}
      <p class="slow" role="status" transition:fold>
        Still getting the props from the book. The lines above are ready to bet.
      </p>
    {/if}

    {#key `${stat}|${teamId}|${isSearching}`}
      <div class="rows" {@attach reveal}>
        <div class="heads" aria-hidden="true">
          <span>{isSearching ? `${found.length} ${found.length === 1 ? 'line' : 'lines'}` : 'Player'}</span>
          {#if isAllOneWay}
            <span class="wide">{wayOffered}</span>
          {:else}
            <span>Over</span><span>Under</span>
          {/if}
        </div>
        {#if props === null}
          {#each {length: LOADING_ROWS}, row (row)}<div><PropRow market={null} {game} /></div>{/each}
        {:else}
          {#each found as market (market.id)}
            <div class="line" animate:reorder><PropRow {market} {game} withStat={isSearching} /></div>
          {:else}
            <p class="none">No props for “{search.trim()}”{teamId ? ' on this team' : ''}. Try a last name.</p>
          {/each}
        {/if}
      </div>
    {/key}
  </div>
{/if}

<style>
  .browser {
    --flap-column: clamp(66px, 18.5vw, 76px);
    --prop-flaps: calc(var(--flap-column) * 2 + var(--space-1));
    padding-top: var(--space-3);
  }
  .finder {
    display: flex;
    gap: var(--space-2);
  }
  .search {
    position: relative;
    flex: 1;
    min-width: 0;
  }
  .field {
    min-height: var(--tap-min);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-small);
  }
  .clear {
    position: absolute;
    inset: 0 0 auto auto;
    display: grid;
    place-items: center;
    width: var(--tap-min);
    height: var(--tap-min);
    border: 0;
    background: none;
    color: var(--color-text-muted);
  }
  .clear :global(svg) {
    width: 18px;
    height: 18px;
  }
  .teams,
  .markets {
    display: flex;
    gap: var(--space-1);
  }
  .teams button,
  .markets button {
    min-width: var(--tap-min);
    min-height: var(--tap-min);
    padding: 0 10px;
    border: 0;
    border-radius: var(--radius-small);
    background: var(--color-surface);
    font: var(--font-team);
    font-stretch: var(--width-figure);
    white-space: nowrap;
    color: var(--color-text-muted);
    transition:
      background-color var(--duration-fast) var(--ease-out),
      color var(--duration-fast) var(--ease-out);
  }
  .teams button:active,
  .markets button:active {
    background: var(--color-surface-pressed);
  }
  .teams button[aria-pressed='true'],
  .markets button[aria-pressed='true'] {
    background: var(--color-text);
    color: var(--color-on-accent);
  }
  .markets {
    flex-wrap: wrap;
    margin-top: var(--space-2);
  }
  .markets button {
    flex: 1 0 auto;
    padding: 0 12px;
  }
  .blank {
    flex: none;
    width: 104px;
    height: var(--tap-min);
    border-radius: var(--radius-small);
    background: var(--color-surface);
  }
  .heads {
    display: grid;
    grid-template-columns: 1fr var(--flap-column) var(--flap-column);
    gap: var(--space-1);
    padding: var(--space-3) 0 var(--space-2);
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  .heads span:not(:first-child) {
    text-align: center;
  }
  .wide {
    grid-column: span 2;
  }
  .line {
    content-visibility: auto;
    contain-intrinsic-size: auto 62px;
  }
  .slow,
  .none {
    padding-top: var(--space-3);
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
</style>
