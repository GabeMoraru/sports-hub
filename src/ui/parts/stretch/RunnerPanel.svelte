<!-- One runner up close: who they are chasing, and each open bet with how it stands on the score now and what it needs. -->
<script lang="ts">
  import type {Runner} from '../../../model/stretch.ts';
  import type {BetLeg, Game} from '../../../model/types.ts';
  import {arrive, DURATION} from '../../../kit/motion.ts';
  import {signed} from '../figures.ts';
  import {reprint} from '../reprint.ts';
  import {legWords, standingWords, stateWords} from './stretchWords.ts';

  let {
    runner,
    field,
    changed = null,
  }: {runner: Runner; field: Runner[]; /** a game on a score only asked about */ changed?: Game | null} = $props();
  const words = (leg: BetLeg) => legWords(leg, changed);

  const title = $derived(standingWords(runner, field));
  const chips = (amount: number | null) => (amount ?? 0).toLocaleString('en-US');
  const enter = (element: HTMLElement) =>
    void arrive(element, [{opacity: 0, transform: 'translateY(6px)'}, {}], DURATION.base);
</script>

{#key runner.memberId}
  <section class="runner" {@attach enter}>
    <h2 {@attach reprint(title)}>{title}</h2>
    {#if runner.bets.length}
      <ul>
        {#each runner.bets as { bet, now } (bet.id)}
          <li>
            <span class="pick">{bet.legs.length > 1 ? `${bet.legs.length}-leg parlay` : bet.legs[0].label}</span>
            <span class="money">{chips(bet.stake)} to win {chips((bet.payout ?? 0) - (bet.stake ?? 0))}</span>
            <span class={['state', now.state]} {@attach reprint(stateWords(now.state, !!changed))}>
              <svg viewBox="0 0 10 10" aria-hidden="true">
                {#if now.state === 'winning'}<circle cx="5" cy="5" r="5" />
                {:else}<circle class="ring" cx="5" cy="5" r="3.8" />{/if}
              </svg>
              {stateWords(now.state, !!changed)}
            </span>
            <span class="needs" {@attach reprint(bet.legs.map(words).join())}>
              {#if bet.legs.length === 1}{words(bet.legs[0])}{/if}
            </span>
            {#if bet.legs.length > 1}
              {#each bet.legs as leg (leg.marketId + leg.side)}
                <span class="leg">{leg.label}: {words(leg).toLowerCase()}</span>
              {/each}
            {/if}
          </li>
        {/each}
      </ul>
    {:else}
      <p class="done">Nothing riding: {signed(runner.settled)} is settled.</p>
    {/if}
  </section>
{/key}

<style>
  h2 {
    margin: 0;
    font: var(--font-headline);
    text-wrap: pretty;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 1px var(--space-3);
    padding: var(--space-2) 0 2px;
  }
  .pick {
    font: var(--font-team);
  }
  .money,
  .needs {
    justify-self: end;
    text-align: right;
  }
  .money,
  .state,
  .needs,
  .leg {
    font: var(--font-caption);
  }
  .money,
  .leg,
  .done {
    color: var(--color-text-muted);
  }
  .leg {
    grid-column: 1 / -1;
  }
  .state {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--color-text-muted);
  }
  .winning {
    color: var(--color-success);
  }
  .losing {
    color: var(--color-warm);
  }
  .state svg {
    width: 9px;
    fill: currentColor;
  }
  .ring {
    fill: none;
    stroke: currentColor;
    stroke-width: 2.2;
  }
  .done {
    margin: var(--space-1) 0 0;
    font: var(--font-callout);
  }
</style>
