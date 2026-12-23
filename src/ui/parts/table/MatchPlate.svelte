<!-- One match: two members on one hinged plate, the higher seed on top. A finished week's profit is posted on a flap, a
     running one counts in lamps, a hidden one is a blank flap. `size`: 'half' (two abreast: the figure sits under the
     name), 'wide' or 'final' (beside it). `posting`: a seed still to go up is a blank flap without its name. -->
<script lang="ts" module>
  import type {FlapFace} from '../flapFaces.ts';

  export interface Posting {
    isPosted: (memberId: string, round: number) => boolean;
    /** what a seed's flap turns through on its way */
    riffleOf: (memberId: string) => FlapFace[];
  }
</script>

<script lang="ts">
  import {hub, memberById} from '../../../app/hub.svelte.ts';
  import {navigator, openTab} from '../../../app/navigation.ts';
  import type {PlayoffMatch} from '../../../model/types.ts';
  import Face from '../Face.svelte';
  import FlapCard from '../FlapCard.svelte';
  import {BLANK_FACE} from '../flapFaces.ts';
  import Icon from '../Icon.svelte';
  import LampDigits from '../LampDigits.svelte';
  import {placeFace} from './tableFaces.ts';
  import {signed} from '../figures.ts';

  let {
    match,
    size,
    seeds,
    isLive,
    isWaiting,
    isMine,
    leaderId,
    liveProfitOf,
    waitingFor,
    posting,
  }: {
    match: PlayoffMatch;
    size: 'half' | 'wide' | 'final';
    seeds: string[];
    isLive: boolean;
    /** a round nobody has reached yet */
    isWaiting: boolean;
    isMine: boolean;
    leaderId: string | null;
    liveProfitOf: (memberId: string) => number | null;
    waitingFor: (match: PlayoffMatch, side: 0 | 1) => string;
    posting?: Posting;
  } = $props();

  /** a name never says it before its flap has stopped (FlapCard.svelte `--turn`) */
  const STEP_OF_RIFFLE_MS = 104;
  const sides = $derived([
    {memberId: match.higherSeedId, profit: match.higherSeedProfit},
    {memberId: match.lowerSeedId, profit: match.lowerSeedProfit},
  ]);
  const open = (memberId: string) =>
    memberId === hub.memberId ? openTab('profile') : navigator.push({screen: 'member', memberId});

  function labelOf(memberId: string, profit: number | null) {
    const shown = isLive ? liveProfitOf(memberId) : profit;
    return [
      `Seed ${seeds.indexOf(memberId) + 1}, ${memberById(memberId)?.username ?? 'Member'}`,
      shown === null ? (isLive ? 'profit hidden' : '') : `${signed(shown)} chips`,
      match.winnerId === memberId ? 'won' : match.winnerId ? 'lost' : leaderId === memberId ? 'leads' : '',
    ]
      .filter(Boolean)
      .join(', ');
  }
</script>

{#snippet figure(memberId: string, profit: number | null)}
  {@render posted(isLive ? liveProfitOf(memberId) : null, profit)}
{/snippet}

{#snippet posted(live: number | null, profit: number | null)}
  {#if live !== null}
    <span class="figure lamps">
      <LampDigits value={live} figures={4} pitch={2.6} withPlus label="{signed(live)} chips" />
    </span>
  {:else if isLive || profit !== null}
    <span class="figure">
      <FlapCard face={profit === null ? BLANK_FACE : {upper: null, lower: signed(profit)}} size="row" />
    </span>
  {/if}
{/snippet}

<div class={['plate', size, isLive && 'live', isWaiting && 'waiting', isMine && 'withMe']}>
  {#each sides as { memberId, profit }, index (index)}
    {#if memberId}
      {const isPosted = $derived(posting?.isPosted(memberId, match.round) ?? true)}
      <button
        class={[
          'side',
          !isPosted && 'unposted',
          match.winnerId === memberId && 'won',
          match.winnerId && match.winnerId !== memberId && 'lost',
          leaderId === memberId && 'leads',
        ]}
        style:--name-delay={posting && `${posting.riffleOf(memberId).length * STEP_OF_RIFFLE_MS}ms`}
        aria-label={labelOf(memberId, profit)}
        onclick={() => open(memberId)}
      >
        <span class="seed">
          <FlapCard
            face={isPosted
              ? placeFace(
                  seeds.indexOf(memberId) + 1,
                  false,
                  memberId === hub.memberId && !(match.winnerId && match.winnerId !== memberId),
                )
              : BLANK_FACE}
            riffle={posting && (() => posting.riffleOf(memberId))}
            size="row"
          />
        </span>
        {#if size !== 'half'}<Face {memberId} size="small" />{/if}
        {const username = $derived(memberById(memberId)?.username ?? 'Member')}
        {const marks = $derived(match.winnerId === memberId ? 3 : leaderId === memberId ? 6 : 0)}
        <span class="words" style:--letters={username.length + marks}>
          <span class="name">
            <span class="username">{username}</span>
            {#if match.winnerId === memberId}<Icon name="check" />{/if}
            {#if leaderId === memberId}<span class="leading">leads</span>{/if}
          </span>
          {#if size === 'half'}{@render figure(memberId, profit)}{/if}
        </span>
        {#if size !== 'half'}{@render figure(memberId, profit)}{/if}
      </button>
    {:else}
      <div class="side empty">
        <span class="seed"><FlapCard face={BLANK_FACE} size="row" /></span>
        <span class="words">{waitingFor(match, index === 0 ? 0 : 1)}</span>
      </div>
    {/if}
  {/each}
</div>

<style>
  .plate {
    display: grid;
    grid-template-rows: 1fr 1fr;
    height: 100%;
    border-radius: var(--radius-flap);
    background: var(--color-surface);
    box-shadow: inset 0 0 0 1px var(--color-line);
    overflow: hidden;
  }
  .live {
    background: var(--color-surface-raised);
  }
  .waiting {
    background: var(--color-background);
  }
  .side {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
    padding: 0 var(--space-2);
    border: 0;
    background: none;
    text-align: left;
    transition: background-color var(--duration-fast) var(--ease-out);
  }
  .seed ~ :global(*) {
    transition: opacity var(--duration-base) var(--ease-out) var(--name-delay, 0ms);
  }
  .unposted .seed ~ :global(*) {
    opacity: 0;
  }
  .side + .side {
    box-shadow: var(--shadow-groove);
  }
  button.side:active {
    background: var(--color-surface-pressed);
  }
  @media (hover: hover) {
    button.side:hover {
      background: var(--color-surface-pressed);
    }
  }
  .seed {
    flex: none;
    width: 26px;
    height: calc(34 * var(--pt));
  }
  .words {
    flex: 1;
    display: grid;
    gap: 3px;
    min-width: 0;
    /* a long name is set smaller before it is cut */
    container-type: inline-size;
  }
  .name {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    min-width: 0;
    font: var(--font-team);
    font-size: clamp(0.65em, 172cqi / var(--letters), 0.9375em);
    font-stretch: var(--width-condensed);
  }
  .username {
    overflow: hidden;
    padding-block: 1px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .name :global(.icon) {
    width: 15px;
    height: 15px;
    stroke-width: 3;
    color: var(--color-success);
  }
  .leading {
    color: var(--color-success);
  }
  .won .username {
    font-weight: 800;
  }
  .lost .username {
    color: var(--color-text-faint);
  }
  .figure {
    flex: none;
    display: block;
    width: 60px;
    height: calc(20 * var(--pt));
  }
  .lamps {
    width: fit-content;
    height: auto;
  }
  .wide .figure:not(.lamps),
  .final .figure:not(.lamps) {
    width: 66px;
    height: calc(34 * var(--pt));
  }
  .wide .name,
  .final .name {
    font: var(--font-headline);
    font-size: clamp(0.65em, 172cqi / var(--letters), 1.0625em);
    font-stretch: var(--width-condensed);
  }
  .final .seed {
    width: 34px;
    height: calc(42 * var(--pt));
  }
  .final .name {
    font: var(--font-title);
    font-size: clamp(0.65em, 172cqi / var(--letters), 1.375em);
    font-stretch: var(--width-condensed);
  }
  .final .figure:not(.lamps) {
    height: calc(42 * var(--pt));
  }
  .final .leading {
    font: var(--font-headline);
  }
  .empty {
    font: var(--font-callout);
    font-stretch: var(--width-condensed);
    color: var(--color-text-muted);
  }
</style>
