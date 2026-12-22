<!-- My bets: the week on one board, then every open ticket as it stands right now (an answer wanted first, then holds,
     live ones, and the ones still to come), and the settled ones by week. -->
<script lang="ts">
  import {gameById, hub, showLive} from '../../app/hub.svelte.ts';
  import {myOpenBets, mySettledWeeks, myWeek} from '../../app/mySeason.ts';
  import {navigator, openTab} from '../../app/navigation.ts';
  import {unseenResults} from '../../app/unseenResults.svelte.ts';
  import {fold, rise} from '../../kit/transitions.ts';
  import type {Bet} from '../../model/types.ts';
  import EmptyState from '../parts/EmptyState.svelte';
  import Icon from '../parts/Icon.svelte';
  import HeldBet from '../parts/HeldBet.svelte';
  import {heldStateOf} from '../parts/heldBets.ts';
  import OpenTicket from '../parts/mine/OpenTicket.svelte';
  import WeekPanel from '../parts/mine/WeekPanel.svelte';
  import SectionHeading from '../parts/SectionHeading.svelte';
  import TabScreen from '../parts/TabScreen.svelte';
  import TabStrip, {tabPanel} from '../parts/TabStrip.svelte';
  import {printOfBet} from '../parts/ticketPrint.ts';
  import TicketRow from '../parts/TicketRow.svelte';
  import {createTicker} from '../parts/ticker.svelte.ts';
  import {openTicket} from '../sheets/index.ts';
  import {signed} from '../parts/figures.ts';

  let tab = $state<'open' | 'settled'>('open');
  const open = $derived(myOpenBets());
  const settled = $derived(mySettledWeeks());
  /** out of chips with nothing in play: no way to bet, so nothing asks for one */
  const isOut = $derived(!!myWeek()?.isOut);
  const isHeld = $derived(!!myWeek()?.isHeld);
  const waiting = $derived(unseenResults().length);
  const ticker = createTicker(1000);
  /** an answer wanted first, then the ones the book still holds */
  const held = $derived(
    [...open.offers, ...open.held].flatMap((bet) => {
      const state = heldStateOf(bet, false, ticker.now);
      return state ? [{bet, state}] : [];
    }),
  );
  const openCount = $derived(open.offers.length + open.held.length + open.live.length + open.upcoming.length);
  const sections = $derived(
    [
      {title: 'Live now', bets: open.live},
      {title: 'Still to come', bets: open.upcoming},
    ].filter((section) => section.bets.length),
  );
  /** a player's numbers are read only while someone looks on: here they do */
  const propGameIds = $derived(
    [
      ...new Set(
        open.live.flatMap(({legs}) =>
          legs
            .filter(({prop, result, gameId}) => prop && result === 'open' && gameById(gameId)?.state === 'live')
            .map(({gameId}) => gameId),
        ),
      ),
    ]
      .sort()
      .join(' '),
  );
  $effect(() => {
    const releases = propGameIds ? propGameIds.split(' ').map(showLive) : [];
    return () => releases.forEach((release) => release());
  });
  const rowPrint = (bet: Bet) => {
    const print = printOfBet(bet);
    return bet.isPractice ? {...print, detail: 'practice, ' + print.detail} : print;
  };
</script>

<TabScreen tab="bets" title="My bets">
  <WeekPanel />
  <TabStrip
    label="My bets"
    panel="tickets"
    options={[
      ['open', openCount ? `Open, ${openCount}` : 'Open'],
      ['settled', 'Settled'],
    ]}
    value={tab}
    onchange={(next) => (tab = next)}
  />
  {#if waiting}
    <button class="waiting" onclick={() => navigator.push({screen: 'result'})} transition:fold>
      {waiting === 1 ? 'A result is in' : `${waiting} results are in`}<Icon name="chevron" />
    </button>
  {/if}

  {#if hub.myBets === null}
    <div class="blanks" {...tabPanel('tickets', tab)} aria-busy="true" aria-label="Loading your bets">
      <i></i><i></i><i></i>
    </div>
  {:else if tab === 'open'}
    <div class="panel" {...tabPanel('tickets', tab)} in:rise>
      {#if held.length}
        <section transition:fold>
          <SectionHeading title="Not placed yet" />
          <ul>
            {#each held as { bet, state } (bet.id)}
              <li transition:fold><HeldBet {bet} {state} now={ticker.now} /></li>
            {/each}
          </ul>
        </section>
      {/if}
      {#each sections as { title, bets } (title)}
        <section transition:fold>
          <SectionHeading {title} />
          <ul>
            {#each bets as bet (bet.id)}
              <li transition:fold><OpenTicket {bet} /></li>
            {/each}
          </ul>
        </section>
      {:else}
        {#if held.length}
          <!-- nothing more to say -->
        {:else if isOut}
          <EmptyState title="No open tickets" text="That’s your week. How each ticket went is under Settled." />
        {:else if isHeld}
          <EmptyState title="No open tickets" text="Your results are in. See how they went first." />
        {:else}
          <EmptyState title="No open tickets" text="Pick a price on the odds board and your ticket prints here.">
            {#snippet action()}<button class="button" onclick={() => openTab('odds')}>See the odds</button>{/snippet}
          </EmptyState>
        {/if}
      {/each}
    </div>
  {:else}
    <div class="panel" {...tabPanel('tickets', tab)} in:rise>
      {#each settled as { weekId, title, profit, bets } (weekId)}
        <section>
          <SectionHeading {title}>{#snippet aside()}{profit === null ? '' : signed(profit)}{/snippet}</SectionHeading>
          <ul class="rows">
            {#each bets as bet (bet.id)}
              <li><TicketRow print={rowPrint(bet)} onclick={() => openTicket(bet.id)} /></li>
            {/each}
          </ul>
        </section>
      {:else}
        <EmptyState title="Nothing settled yet" text="Tickets move here when their games are final." />
      {/each}
    </div>
  {/if}
</TabScreen>

<style>
  ul {
    display: grid;
    gap: var(--space-3);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .rows {
    gap: 2px;
  }
  .waiting {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    min-height: 50px;
    margin-top: var(--space-3);
    padding: 0 var(--space-4);
    border: 0;
    border-radius: var(--radius-medium);
    background: var(--color-surface-raised);
    font: var(--font-headline);
    transition: background-color var(--duration-fast) var(--ease-out);
  }
  .waiting:active {
    background: var(--color-surface-pressed);
  }
  .blanks {
    display: grid;
    gap: var(--space-3);
    margin-top: var(--space-6);
  }
  .blanks i {
    height: 104px;
    background: linear-gradient(var(--color-flap-top) 50%, var(--color-flap) 50%);
    border-radius: var(--radius-flap);
  }
</style>
