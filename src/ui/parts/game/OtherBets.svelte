<!-- Everyone else's bets on this game that may be seen: who, on what, and how it stands. A name opens the member. While
     the same line is still open, their pick can be tailed or faded: it goes on the slip. -->
<script lang="ts">
  import {serverNow} from '../../../app/clock.svelte.ts';
  import {fade, tail} from '../../../app/betSlip.svelte.ts';
  import {gameById, hub, marketsOfGame, memberById, statsOf, type PublicBet} from '../../../app/hub.svelte.ts';
  import {navigator} from '../../../app/navigation.ts';
  import {reorder, rise} from '../../../kit/transitions.ts';
  import {canFade, marketRefusal} from '../../../model/betting.ts';
  import {propProgress} from '../../../model/propProgress.ts';
  import type {Bet, BetLeg} from '../../../model/types.ts';
  import PropCount from '../PropCount.svelte';
  import {printOfBet} from '../ticketPrint.ts';
  import StandingMark from './StandingMark.svelte';
  import {standingOf} from './standingWords.ts';

  let {bets, gameId}: {bets: PublicBet[]; gameId: string} = $props();

  /** the same line as it is offered now: a pregame one goes on as its live market */
  function openMarketFor(leg: BetLeg) {
    const base = leg.marketId.replace(/:live$/, '');
    const game = gameById(leg.gameId);
    return marketsOfGame(leg.gameId).find(
      (market) =>
        market.id.replace(/:live$/, '') === base &&
        !!game &&
        !!hub.week &&
        marketRefusal(market, game, hub.week, serverNow()) === null,
    );
  }
  const isBettingOpen = $derived(!hub.isOffline && hub.week?.status === 'open');
  const canTail = (bet: PublicBet) =>
    isBettingOpen && bet.status === 'open' && bet.legs.every((leg) => !!openMarketFor(leg));
  const chips = (count: number) => count.toLocaleString('en-US');
  const priceOf = (bet: PublicBet) => printOfBet({...bet, stake: bet.stake ?? 0, payout: bet.payout ?? 0});
</script>

<ul>
  {#each bets as bet (bet.id)}
    {const print = $derived(priceOf(bet))}
    {const leg = $derived(bet.legs.find((one) => one.gameId === gameId))}
    {const prop = $derived(leg ? propProgress(leg, statsOf(leg)) : null)}
    {const member = $derived(memberById(bet.memberId))}
    <li animate:reorder in:rise={{y: 10}}>
      <button class="bet" onclick={() => navigator.push({screen: 'member', memberId: bet.memberId})}>
        <span class="who">{member?.username ?? 'A member'}</span>
        <span class="pick">{print.pick} <span class="soft">{print.price}</span></span>
        {#if bet.legs.length > 1 && leg}<span class="soft">{leg.label} in this game</span>{/if}
        {#if prop}<PropCount progress={prop} look="printed" />{/if}
        <span class="how">
          {#if leg}<StandingMark standing={standingOf(leg, gameById(gameId), statsOf(leg))} />{/if}
          <span class="soft">
            {bet.isAllIn ? 'All In' : ''}{bet.isAllIn && bet.stake !== null ? ', ' : ''}{bet.stake === null
              ? ''
              : `${chips(bet.stake)} bet`}
          </span>
        </span>
      </button>
      {#if canTail(bet)}
        <div class="follow">
          <button class="small" aria-label="Tail {member?.username}: {print.pick}" onclick={() => tail(bet)}>
            Tail
          </button>
          {#if canFade(bet as Bet, openMarketFor(bet.legs[0]))}
            <button class="small" aria-label="Fade {member?.username}: against {print.pick}" onclick={() => fade(bet)}>
              Fade
            </button>
          {/if}
        </div>
      {/if}
    </li>
  {/each}
</ul>

<style>
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    box-shadow: var(--shadow-groove);
  }
  li:first-child {
    box-shadow: none;
  }
  .bet {
    flex: 1;
    display: grid;
    gap: 3px;
    min-width: 0;
    min-height: 66px;
    padding: var(--space-3) 0;
    border: 0;
    background: none;
    text-align: left;
    transition: opacity var(--duration-fast) var(--ease-out);
  }
  .bet:active {
    opacity: 0.6;
  }
  .who {
    font: var(--font-team);
    overflow-wrap: anywhere;
  }
  .pick {
    font: var(--font-callout);
    font-weight: 600;
  }
  .soft {
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  .how {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px var(--space-3);
  }
  .follow {
    display: flex;
    gap: var(--space-2);
  }
  .small {
    min-width: 54px;
    min-height: var(--tap-min);
    padding: 0 var(--space-2);
    border: 0;
    border-radius: var(--radius-small);
    background: var(--color-surface-raised);
    font: var(--font-team);
    transition: background-color var(--duration-fast) var(--ease-out);
  }
  .small:active {
    background: var(--color-surface-pressed);
  }
</style>
