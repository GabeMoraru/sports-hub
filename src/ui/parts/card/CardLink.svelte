<!-- The way to today's card, on Home and Odds: a stub of it with a place for each game, and in one line where it stands. A
     card that is over and not read yet comes first. Nothing at all on a day without one. -->
<script lang="ts">
  import {sideOn, todaysCard, unreadCard} from '../../../app/dailyCard.svelte.ts';
  import {navigator} from '../../../app/navigation.ts';
  import {isDecided} from '../../../model/dailyCard.ts';
  import {createTicker} from '../ticker.svelte.ts';
  import {standingWords, titleOf} from './cardWords.ts';

  const clock = createTicker(30_000);
  const unread = $derived(unreadCard());
  const card = $derived(unread ?? todaysCard(clock.now));
</script>

{#if card}
  <button class="link" id="openCard" onclick={() => navigator.push({screen: 'card'})}>
    <span class="stock" aria-hidden="true"></span>
    <span class="words">
      <strong>{titleOf(card, clock.now)}{unread ? ' is in' : ''}</strong>
      <span>{unread ? 'See what you got right' : standingWords(card, clock.now)}</span>
    </span>
    <span class="places" aria-hidden="true">
      {#each card.games as game (game.gameId)}
        <i class={[sideOn(game) && 'punched', !unread && isDecided(game) && sideOn(game) === game.result && 'lit']}></i>
      {/each}
    </span>
  </button>
{/if}

<style>
  .link {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    width: 100%;
    min-height: calc(56 * var(--pt));
    margin-top: var(--space-4);
    padding: var(--space-2) var(--space-5) var(--space-2) var(--space-4);
    border: 0;
    background: none;
    color: var(--color-paper-ink);
    text-align: left;
  }
  .stock {
    position: absolute;
    inset: 0;
    background: var(--color-paper-plain);
    clip-path: polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 0 100%);
    view-transition-name: daily-card;
  }
  .link:active .stock {
    background: var(--color-paper-plain-wave);
  }
  .words {
    position: relative;
    display: grid;
    gap: 1px;
    min-width: 0;
    font: var(--font-callout);
    color: var(--color-paper-plain-ink-soft);
  }
  strong {
    font: var(--font-ticket-row);
    font-stretch: var(--width-poster);
    color: var(--color-paper-ink);
  }
  .places {
    position: relative;
    flex: none;
    display: flex;
    gap: 5px;
  }
  i {
    width: 13px;
    height: 13px;
    border: 1.5px dashed var(--color-paper-plain-ink-soft);
    border-radius: 50%;
  }
  .punched {
    border: 0;
    background: var(--color-seam);
    box-shadow: inset 0 1px 1px var(--color-paper-plain-wave);
  }
  .lit {
    background: radial-gradient(
      circle,
      var(--color-lamp) 0 22%,
      color-mix(in srgb, var(--color-lamp) 35%, var(--color-warm)) 46%,
      var(--color-seam) 54%
    );
  }
</style>
