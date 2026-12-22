<!-- My playoff match: both players, their seeds and their week. The other side's week is a blank flap until betting closes. -->
<script lang="ts">
  import type {MyMatch} from '../../../app/homeWeek.ts';
  import {navigator} from '../../../app/navigation.ts';
  import FlapCard from '../FlapCard.svelte';
  import {BLANK_FACE} from '../flapFaces.ts';
  import {signed} from '../figures.ts';

  let {match, isPosting}: {match: MyMatch; isPosting: boolean} = $props();

  const face = (text: string | null) => (text === null ? BLANK_FACE : {upper: null, lower: text});
  const profitOf = (player: MyMatch['players'][number]) => (player.profit === null ? null : signed(player.profit));
  const delayOf = (index: number) => (isPosting ? 260 + index * 140 : undefined);
</script>

<div class="match">
  <div class="top">
    <h3>{match.roundName}</h3>
    <button class="bracketLink" id="seeBracket" onclick={() => navigator.push({screen: 'bracket'})}>
      See the bracket
    </button>
  </div>
  {#each match.players as player, index (index)}
    <div class="player">
      <span class="seed">
        <span class="srOnly">{player.seed ? `Seed ${player.seed}` : ''}</span>
        <FlapCard size="final" face={face(player.seed ? String(player.seed) : null)} postDelay={delayOf(index)} />
      </span>
      <span class="who">
        <span class={['name', player.isMe && 'mine']}>{player.username ?? 'To be decided'}</span>
        <span class="note">
          {player.isMe ? 'You' : player.username ? 'Your opponent' : 'The other match is still on'}
        </span>
      </span>
      <span class="week">
        <span class="srOnly">{profitOf(player) ?? 'Hidden'} this week</span>
        <FlapCard size="final" face={face(profitOf(player))} postDelay={delayOf(index + 1)} />
      </span>
    </div>
  {/each}
</div>

<style>
  .match {
    container-type: inline-size;
    margin-top: var(--space-3);
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  h3 {
    font: var(--font-headline);
  }
  .bracketLink {
    min-height: var(--tap-min);
    padding: 0 var(--space-2);
    margin-right: calc(var(--space-2) * -1);
    border: 0;
    background: none;
    font: var(--font-callout);
    font-weight: 600;
    color: var(--color-text-muted);
  }
  .bracketLink:active {
    color: var(--color-text);
  }
  .player {
    display: grid;
    grid-template-columns: 54px 1fr min(112px, 28cqi);
    align-items: center;
    gap: var(--space-3);
    padding: 7px 0;
    box-shadow: var(--shadow-groove);
  }
  .who {
    display: grid;
    gap: 1px;
    min-width: 0;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: var(--font-title);
    font-size: min(1.375em, 6cqi);
    font-stretch: var(--width-condensed);
    color: var(--color-text-muted);
  }
  .mine {
    color: var(--color-text);
  }
  .note {
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
</style>
