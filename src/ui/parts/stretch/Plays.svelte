<!-- What one play would do: each score that could come next in a game, and the place it would put `who` in. Tapped, the
     track shows it for a moment, marked as a question. -->
<script lang="ts">
  import {stretchRunners} from '../../../app/stretch.svelte.ts';
  import {playsIn, withPlay, type Play} from '../../../model/stretch.ts';
  import type {Game, PlayoffMatch} from '../../../model/types.ts';
  import {ordinal} from '../figures.ts';
  import {reprint} from '../reprint.ts';
  import type {Asked} from './show.svelte.ts';

  let {
    game,
    who,
    match,
    asked,
    onask,
  }: {
    game: Game;
    who: {id: string; name: string; place: number | null};
    match: PlayoffMatch | null;
    asked: Asked | null;
    onask: (play: Play) => void;
  } = $props();

  const SHORT: Record<string, string> = {'field goal': 'FG', touchdown: 'TD', basket: '2', three: '3', run: 'run'};
  const plays = $derived(
    playsIn(game).map((play) => {
      const after = stretchRunners({changed: withPlay(game, play), match});
      const place = after.find(({memberId}) => memberId === who.id)?.place ?? null;
      const leaderId = after[0]?.memberId;
      return {play, place, leaderId};
    }),
  );
  const isAsked = ({side, points}: Play) =>
    asked?.game.id === game.id && asked.side === side && asked.points === points;
</script>

<div class="plays" role="group" aria-label="If the next play is" {@attach reprint(game.id)}>
  {#each plays as { play, place } (play.side + play.points)}
    {const team = $derived(game[play.side])}
    {const isUp = $derived(place !== null && who.place !== null && place < who.place)}
    {const isDown = $derived(place !== null && who.place !== null && place > who.place)}
    <button
      class={[isAsked(play) && 'asked']}
      aria-pressed={isAsked(play)}
      aria-label="{team.name} {play.name}: {who.name} {place === null ? 'not placed' : ordinal(place)}"
      onclick={() => onask(play)}
    >
      <span class="play">{team.abbreviation} {SHORT[play.name] ?? '+' + play.points}</span>
      <span class={['place', isUp && 'up', isDown && 'down']} {@attach reprint(place)}>
        {#if isUp || isDown}<svg viewBox="0 0 10 9" aria-hidden="true">
            <path d={isUp ? 'M5 0 10 9H0Z' : 'M5 9 0 0h10Z'} />
          </svg>{/if}
        {place === null ? '–' : ordinal(place)}
      </span>
    </button>
  {/each}
</div>

<style>
  .plays {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--space-2);
  }
  button {
    display: grid;
    justify-items: center;
    gap: 1px;
    min-height: 50px;
    padding: 6px 2px;
    align-content: center;
    border: 0;
    border-radius: var(--radius-medium);
    background: var(--color-surface-raised);
    transition: background-color var(--duration-fast) var(--ease-out);
  }
  button:active {
    background: var(--color-surface-pressed);
  }
  .asked {
    background: var(--color-text);
    color: var(--color-on-accent);
  }
  .play {
    font: var(--font-caption);
    font-stretch: var(--width-condensed);
    white-space: nowrap;
  }
  .place {
    display: flex;
    align-items: center;
    gap: 4px;
    font: var(--font-team);
  }
  svg {
    width: 9px;
    fill: currentColor;
  }
  .up {
    color: var(--color-success);
  }
  .down {
    color: var(--color-warm);
  }
  .asked .place {
    color: inherit;
  }
</style>
