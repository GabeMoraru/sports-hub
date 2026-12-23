<!-- Everyone else's bets on this game that may be seen: who, on what, and how it stands. A name opens the member. While
     the same line is still open, their pick can be tailed or faded: it goes on the slip. -->
<script lang="ts">
  import {fade, isSending, tail} from '../../../app/betSlip.svelte.ts';
  import {canFadeNow, canTail, hasOpenLines} from '../../../app/following.ts';
  import {gameById, memberById, statsOf, type PublicBet} from '../../../app/hub.svelte.ts';
  import {navigator} from '../../../app/navigation.ts';
  import {fold, reorder, rise} from '../../../kit/transitions.ts';
  import {propProgress} from '../../../model/propProgress.ts';
  import Face from '../Face.svelte';
  import {followWords} from '../followWords.ts';
  import PropCount from '../PropCount.svelte';
  import ReasonBadge from '../ReasonBadge.svelte';
  import {printOfBet} from '../ticketPrint.ts';
  import StandingMark from './StandingMark.svelte';
  import {standingOf} from './standingWords.ts';

  let {bets, gameId}: {bets: PublicBet[]; gameId: string} = $props();

  const chips = (count: number) => count.toLocaleString('en-US');
  const priceOf = (bet: PublicBet) => printOfBet({...bet, stake: bet.stake ?? 0, payout: bet.payout ?? 0});
</script>

{#if isSending()}
  <p class="soft" role="status" transition:fold>Sending your bet. You can tail or fade again in a moment.</p>
{/if}
<ul>
  {#each bets as bet (bet.id)}
    {const print = $derived(priceOf(bet))}
    {const leg = $derived(bet.legs.find((one) => one.gameId === gameId))}
    {const prop = $derived(leg ? propProgress(leg, statsOf(leg)) : null)}
    {const member = $derived(memberById(bet.memberId))}
    {const follows = $derived(followWords(bet))}
    <li animate:reorder in:rise={{y: 10}}>
      <button class="bet" onclick={() => navigator.push({screen: 'member', memberId: bet.memberId})}>
        <span class="face"><Face memberId={bet.memberId} /></span>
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
        {#if bet.pickReason || follows}
          <span class="how">
            {#if bet.pickReason}<ReasonBadge reason={bet.pickReason} />{/if}
            {#if follows}<span class="soft">{follows}</span>{/if}
          </span>
        {/if}
      </button>
      {#if canTail(bet) && hasOpenLines(bet)}
        <div class="follow">
          <button
            class="small"
            aria-label="Tail {member?.username}: {print.pick}"
            disabled={isSending()}
            onclick={() => tail(bet)}
          >
            Tail
          </button>
          {#if canFadeNow(bet)}
            <button
              class="small"
              aria-label="Fade {member?.username}: against {print.pick}"
              disabled={isSending()}
              onclick={() => fade(bet)}
            >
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
    grid-template-columns: auto minmax(0, 1fr);
    gap: 3px var(--space-3);
    min-width: 0;
    min-height: 66px;
    padding: var(--space-3) 0;
    border: 0;
    background: none;
    text-align: left;
    transition: opacity var(--duration-fast) var(--ease-out);
  }
  .bet > :global(*) {
    grid-column: 2;
  }
  .bet > .face {
    grid-column: 1;
    grid-row: 1 / span 2;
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
  .small:disabled {
    color: var(--color-text-muted);
  }
  .small:active {
    background: var(--color-surface-pressed);
  }
</style>
