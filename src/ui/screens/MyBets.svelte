<!-- My bets: the week on one board, then every open ticket as it stands right now (an answer wanted first, then holds,
     live ones, and the ones still to come), and the settled ones by week. -->
<script lang="ts">
  import {gameById, hub, showLive} from '../../app/hub.svelte.ts';
  import {myOpenBets, mySettledWeeks, myWeek} from '../../app/mySeason.ts';
  import {openTab} from '../../app/navigation.ts';
  import {unseenResults} from '../../app/unseenResults.svelte.ts';
  import {fold} from '../../kit/transitions.ts';
  import type {Bet} from '../../model/types.ts';
  import EmptyState from '../parts/EmptyState.svelte';
  import HeldBet from '../parts/HeldBet.svelte';
  import {heldStateOf} from '../parts/heldBets.ts';
  import OpenTicket from '../parts/mine/OpenTicket.svelte';
  import WeekPanel from '../parts/mine/WeekPanel.svelte';
  import ResultsLink from '../parts/ResultsLink.svelte';
  import SectionHeading from '../parts/SectionHeading.svelte';
  import TabScreen from '../parts/TabScreen.svelte';
  import TabStrip, {sectionsBeside, tabPanel, turnIn} from '../parts/TabStrip.svelte';
  import {printOfBet} from '../parts/ticketPrint.ts';
  import TicketRow from '../parts/TicketRow.svelte';
  import {createTicker} from '../parts/ticker.svelte.ts';
  import {openTicket} from '../sheets/index.ts';
  import {signed} from '../parts/figures.ts';

  const TICKETS = ['open', 'settled'] as const;
  let tab = $state<(typeof TICKETS)[number]>('open');
  const open = $derived(myOpenBets());
  // new odds stand for seconds: they are never behind the other tab
  $effect(() => {
    if (open.offers.length) tab = 'open';
  });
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

<TabScreen tab="bets" title="My bets" sections={sectionsBeside('tickets', TICKETS, tab, (next) => (tab = next))}>
  <WeekPanel />
  <div class="pinnedHead">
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
  </div>
  {#if waiting}
    <div class="waiting" transition:fold><ResultsLink count={waiting} /></div>
  {/if}

  {#if hub.myBets === null}
    <div class="blanks" {...tabPanel('tickets', tab)} aria-busy="true" aria-label="Loading your bets">
      <i></i><i></i><i></i>
    </div>
  {:else if tab === 'open'}
    <div class="panel" {...tabPanel('tickets', tab)} {@attach turnIn(0)}>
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
    <div class="panel" {...tabPanel('tickets', tab)} {@attach turnIn(1)}>
      {#each settled as { weekId, title, profit, bets } (weekId)}
        <section>
          <SectionHeading {title}>
            {#snippet aside()}{profit === null || weekId === hub.week?.id ? '' : signed(profit)}{/snippet}
          </SectionHeading>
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
    padding-top: var(--space-3);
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
