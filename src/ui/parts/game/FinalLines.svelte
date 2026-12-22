<!-- A finished game's closing lines and which side of each one won: the number the book closed at, on a flap, and the
     result in words. Nothing here can be bet. -->
<script lang="ts">
  import {marketsOfGame} from '../../../app/hub.svelte.ts';
  import {selectionLabel} from '../../../model/labels.ts';
  import {gradeLeg} from '../../../model/settlement.ts';
  import type {Game, Market} from '../../../model/types.ts';

  let {game}: {game: Game} = $props();

  const KINDS = [
    ['spread', 'Spread'],
    ['total', 'Total'],
    ['moneyline', 'Moneyline'],
  ] as const;
  function outcomeOf(market: Market): string {
    const [first] = market.selections;
    const graded = market.selections.map((selection) => ({
      label: selectionLabel({kind: market.kind, side: selection.side, line: selection.line, prop: null}, game),
      result: gradeLeg(
        {marketKind: market.kind, side: selection.side, line: selection.line, prop: null},
        {...game, players: null},
      ),
    }));
    const winner = graded.find((one) => one.result === 'won');
    if (winner) return winner.label.replace(/ to win$/, ' won');
    if (first && graded[0].result === 'void') return 'Void';
    return first && graded[0].result === 'push' ? `Push on ${Math.abs(first.line ?? 0)}` : '';
  }
  const rows = $derived(
    KINDS.flatMap(([kind, name]) => {
      const market = marketsOfGame(game.id).find((one) => one.kind === kind && one.phase === 'pregame');
      const outcome = market && outcomeOf(market);
      return outcome ? [{kind, name, outcome}] : [];
    }),
  );
</script>

{#if rows.length}
  <section class="closing" aria-label="How the closing lines finished">
    <h2>How it finished</h2>
    <dl>
      {#each rows as { kind, name, outcome } (kind)}
        <div>
          <dt>{name}</dt>
          <dd>{outcome}</dd>
        </div>
      {/each}
    </dl>
  </section>
{/if}

<style>
  .closing {
    padding-top: var(--space-4);
  }
  h2 {
    font: var(--font-headline);
  }
  dl {
    margin: var(--space-2) 0 0;
  }
  dl div {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-3) 0;
    box-shadow: var(--shadow-groove);
  }
  dt {
    color: var(--color-text-muted);
  }
  dd {
    margin: 0;
    font: var(--font-team);
    text-align: right;
  }
</style>
