<!-- Under the cup: who won, how far I came myself, whom the champion beat and by how much, the bet that decided it, and when
     the next season starts. `isTold`: it has just been revealed, so the finals turn over one after another. -->
<script lang="ts">
  import {usernameOf, type Crowning} from '../../../app/crowning.ts';
  import {hub} from '../../../app/hub.svelte.ts';
  import {rise} from '../../../kit/transitions.ts';
  import FlapCard from '../FlapCard.svelte';
  import {signed} from '../figures.ts';
  import Paper from '../Paper.svelte';
  import {capital, matchName} from '../table/bracketWords.ts';
  import TicketLine from '../TicketLine.svelte';
  import {
    decidingNote,
    decidingTitle,
    finishWords,
    nextSeasonWords,
    printOfKept,
    scoreOf,
    whyThrough,
  } from './crownWords.ts';

  let {crowning, seasonId, isTold}: {crowning: Crowning; seasonId: string; isTold: boolean} = $props();

  const {isMine, run, number, seed, members, deciding} = $derived(crowning);
  const champion = $derived(usernameOf(crowning.championId));
  const nameOf = (id: string) => (id === hub.memberId ? 'you' : usernameOf(id));
  const own = $derived(finishWords(crowning.finish, usernameOf));
  const rounds = $derived(run.length);
  const late = (index: number) => ({y: 18, delay: isTold ? 120 + index * 110 : 0});
  const face = (profit: number) => ({upper: null, lower: signed(profit)});
  const flapDelay = (index: number) => (isTold ? 700 + index * 260 : undefined);
</script>

<div class="story">
  <div in:rise|global={late(0)}>
    <h2 tabindex="-1">{isMine ? `You won season ${number}` : `${champion} won season ${number}`}</h2>
    <p class="seed">
      {#if seed === 1}The top seed, and nobody took it away.{:else}From the {seed} seed, in a season of {members}.{/if}
    </p>
  </div>

  {#if own}
    <div class="own" in:rise|global={late(1)}>
      <h3>{own.title}</h3>
      <p>{own.text}</p>
    </div>
  {/if}

  <section in:rise|global={late(2)} aria-label={isMine ? 'Your run' : `How ${champion} won it`}>
    <ol>
      {#each run as step, index (step.matchId)}
        <li>
          <span class="who">
            <span class="rival">Beat {nameOf(step.rivalId)}</span>
            <span class="note">
              {capital(matchName(step.round, rounds))}, {step.rivalSeed} seed{whyThrough(step)
                ? `. ${whyThrough(step)}`
                : ''}
            </span>
          </span>
          <span class="srOnly">{scoreOf(step)}</span>
          <span class="score" aria-hidden="true">
            <span class="flap"><FlapCard face={face(step.profit)} postDelay={flapDelay(index)} /></span>
            <span class="flap lost"><FlapCard face={face(step.rivalProfit)} postDelay={flapDelay(index + 0.4)} /></span>
          </span>
        </li>
      {/each}
    </ol>
  </section>

  {#if deciding}
    <section in:rise|global={late(3)}>
      <h3>{decidingTitle(deciding, isMine)}</h3>
      <!-- paper is mine alone: another member's winner is told on enamel -->
      <div class={['bet', !isMine && 'theirs']}>
        {#if isMine}<Paper edges="left" />{/if}
        <TicketLine print={printOfKept(deciding)} note="Won" tone={isMine ? '' : 'won'} />
      </div>
      {#if deciding.isDecisive}<p class="after">{decidingNote(deciding, nameOf(run.at(-1)!.rivalId))}</p>{/if}
    </section>
  {/if}

  <p class="next" in:rise|global={late(4)}>{nextSeasonWords(number, seasonId, hub.week)}</p>
</div>

<style>
  .story {
    display: grid;
    gap: var(--space-5);
  }
  h2 {
    outline: none;
    font: var(--font-large-title);
    font-stretch: var(--width-condensed);
    text-align: center;
    overflow-wrap: anywhere;
    text-wrap: balance;
  }
  .seed {
    margin-top: var(--space-1);
    text-align: center;
    color: var(--color-text-muted);
    text-wrap: balance;
  }
  h3 {
    font: var(--font-headline);
  }
  .own p,
  .after,
  .next {
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  .own {
    text-align: center;
  }
  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding-block: 7px;
    box-shadow: var(--shadow-groove);
  }
  .who {
    display: grid;
    gap: 1px;
    min-width: 0;
  }
  .rival {
    font: var(--font-headline);
    font-stretch: var(--width-condensed);
    overflow-wrap: anywhere;
  }
  .note {
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  .score {
    flex: none;
    display: flex;
    gap: var(--space-1);
  }
  .flap {
    width: calc(66 * var(--pt));
  }
  .lost {
    opacity: 0.62;
  }
  .bet {
    position: relative;
    margin-top: var(--space-2);
    padding: var(--space-3) var(--space-4) var(--space-3) 22px;
    color: var(--color-paper-ink);
  }
  .theirs {
    --ticket-soft: var(--color-text-muted);
    padding-left: var(--space-4);
    border-radius: var(--radius-flap);
    background: var(--color-surface);
    color: var(--color-text);
  }
  .after {
    margin-top: var(--space-2);
  }
  .next {
    text-align: center;
    text-wrap: balance;
  }
</style>
