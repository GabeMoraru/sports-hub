<!-- The turnover without its table: reduced motion, or no WebGL. The same beats in the same order and words, each with the
     names and chips its picture would show. -->
<script lang="ts">
  import type {Snippet} from 'svelte';
  import {navigator} from '../../../app/navigation.ts';
  import {hub} from '../../../app/hub.svelte.ts';
  import Screen from '../../../kit/ui/Screen.svelte';
  import type {TurnoverBeat} from '../../../model/turnover.ts';
  import {signed} from '../figures.ts';
  import {nameOf} from '../names.ts';
  import Paper from '../Paper.svelte';
  import {sideWords} from './pictures.ts';
  import type {BeatWords} from './turnoverWords.ts';

  let {beats, words, onward}: {beats: readonly TurnoverBeat[]; words: readonly BeatWords[]; onward: Snippet} = $props();

  const MOST_ROWS = 8;
  interface Row {
    memberId: string;
    figure: string;
    note?: string;
  }
  interface List {
    heading: string;
    rows: Row[];
    left: number;
  }
  const chips = (count: number) => count.toLocaleString('en-US');
  /** mine is always among them */
  function listOf(heading: string, rows: Row[]): List {
    const mine = rows.findIndex(({memberId}) => memberId === hub.memberId);
    const shown = mine < MOST_ROWS ? rows.slice(0, MOST_ROWS) : [...rows.slice(0, MOST_ROWS - 1), rows[mine]];
    return {heading, rows: shown, left: rows.length - shown.length};
  }
  function listsOf(beat: TurnoverBeat): List[] {
    if (beat.kind === 'shared')
      return [
        listOf(
          '',
          beat.backers.map(({memberId, chips: stake}) => ({memberId, figure: chips(stake)})),
        ),
      ];
    if (beat.kind === 'split')
      return beat.sides.map((side) => {
        const said = sideWords(side);
        const rows = side.backers.map(({memberId, chips: stake}) => ({memberId, figure: chips(stake)}));
        return listOf(`${said.what}: ${said.chips}`, rows);
      });
    if (beat.kind === 'allIns')
      return [
        listOf(
          '',
          beat.allIns.map(({memberId, pick, chips: stake}) => ({memberId, figure: chips(stake), note: pick})),
        ),
      ];
    if (beat.kind === 'places')
      return [
        listOf(
          '',
          beat.places.map(({memberId, place, isTied, profit}) => ({
            memberId,
            figure: signed(profit),
            note: (isTied ? 'T' : '') + place,
          })),
        ),
      ];
    return [];
  }
</script>

<Screen id="turnover" title="Everyone’s bets" largeTitle onback={() => navigator.pop()}>
  {#each beats as beat, at (beat.kind)}
    <section>
      <span class="lead">{words[at].lead}</span>
      <h2>{words[at].headline}</h2>
      <p>{words[at].detail}</p>
      <div class={['lists', beat.kind === 'split' && 'facing']}>
        {#each listsOf(beat) as { heading, rows, left } (heading)}
          <div>
            {#if heading}<h3>{heading}</h3>{/if}
            <ul>
              {#each rows as { memberId, figure, note } (memberId + (note ?? ''))}
                <li>
                  <Paper edges="left" plain={memberId !== hub.memberId} />
                  {#if note && beat.kind === 'places'}<span class="place">{note}</span>{/if}
                  <span class="name">
                    {nameOf(memberId)}{#if note && beat.kind !== 'places'}<small>{note}</small>{/if}
                  </span>
                  <span class="figure">{figure}</span>
                </li>
              {/each}
            </ul>
            {#if left}<p class="left">and {left} more</p>{/if}
          </div>
        {/each}
      </div>
    </section>
  {/each}
  <div class="onward">{@render onward()}</div>
</Screen>

<style>
  section {
    margin-bottom: var(--space-8);
  }
  .lead {
    display: block;
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  h2 {
    font: var(--font-title);
    font-stretch: var(--width-figure);
    text-wrap: balance;
    overflow-wrap: anywhere;
  }
  h3 {
    margin-bottom: var(--space-1);
    font: var(--font-team);
  }
  p {
    margin-top: var(--space-1);
    font: var(--font-callout);
    text-wrap: pretty;
  }
  .lists {
    display: grid;
    gap: var(--space-3);
    margin-top: var(--space-3);
  }
  .lists > div {
    min-width: 0;
  }
  .facing {
    /* side by side while a name fits half the screen */
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 9.5em), 1fr));
    align-items: start;
  }
  ul {
    display: grid;
    gap: 3px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: calc(36 * var(--pt));
    padding: var(--space-1) var(--space-2) var(--space-1) var(--space-3);
    font: var(--font-team);
    font-stretch: var(--width-condensed);
    color: var(--color-paper-ink);
  }
  li > span:not(:global(.paper)) {
    position: relative;
  }
  .place {
    min-width: 1.8em;
    font-weight: 800;
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  small {
    display: block;
    font: var(--font-caption);
  }
  .figure {
    font-weight: 750;
  }
  .left {
    color: var(--color-text-muted);
  }
  .onward :global(.button) {
    width: 100%;
  }
</style>
