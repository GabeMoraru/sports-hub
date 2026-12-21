<!-- The game's three lines on flaps: spread, total, moneyline. The live ones once it has started. -->
<script lang="ts">
  import {boardMarket} from '../../../app/oddsBoard.svelte.ts';
  import {selectionLabel} from '../../../model/labels.ts';
  import type {Game, SelectionSide} from '../../../model/types.ts';
  import FlapPair from '../FlapPair.svelte';
  import TeamShield from '../TeamShield.svelte';

  let {game}: {game: Game} = $props();

  const COLUMNS = [
    {kind: 'spread', name: 'Spread', sides: ['away', 'home']},
    {kind: 'total', name: 'Total', sides: ['over', 'under']},
    {kind: 'moneyline', name: 'Moneyline', sides: ['away', 'home']},
  ] as const;
  function labelOf(kind: (typeof COLUMNS)[number]['kind'], side: SelectionSide) {
    const line = boardMarket(game, kind)?.selections.find((selection) => selection.side === side)?.line ?? null;
    if (line === null && kind !== 'moneyline')
      return kind === 'total' ? `Total ${side}` : `${game[side as 'home'].name} spread`;
    return selectionLabel({kind, side, line, prop: null}, game);
  }
</script>

<section class="lines" aria-label={game.state === 'live' ? 'Live lines' : 'Lines'}>
  <div class="heads" aria-hidden="true">
    <span class="phase">{game.state === 'live' ? 'Live lines' : 'Lines'}</span>
    {#each COLUMNS as { kind, name } (kind)}<span>{name}</span>{/each}
  </div>
  <div class="grid">
    <div class="teams">
      {#each ['away', 'home'] as const as side (side)}
        <div class="team">
          <TeamShield team={game[side]} size={28} />
          <span class="name">{game[side].name}</span>
        </div>
      {/each}
    </div>
    {#each COLUMNS as { kind, sides } (kind)}
      <FlapPair market={boardMarket(game, kind)} {sides} labelOf={(side) => labelOf(kind, side)} />
    {/each}
  </div>
</section>

<style>
  .lines {
    --flap-column: clamp(66px, 18.5vw, 76px);
    margin-inline: calc(var(--space-1) * -1);
  }
  .heads,
  .grid {
    display: grid;
    grid-template-columns: 1fr repeat(3, var(--flap-column));
    gap: var(--space-1);
  }
  .heads {
    padding: var(--space-3) 0 var(--space-2);
    font: var(--font-caption);
    text-align: center;
    color: var(--color-text-muted);
  }
  .phase {
    padding-left: 2px;
    text-align: left;
    color: var(--color-text);
  }
  .teams {
    display: grid;
    grid-template-rows: 46px 46px;
    gap: var(--space-1);
    min-width: 0;
  }
  .team {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    padding-right: 6px;
  }
  .name {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    min-width: 0;
    overflow: hidden;
    overflow-wrap: anywhere;
    font: var(--font-team);
    font-stretch: var(--width-condensed);
  }
</style>
