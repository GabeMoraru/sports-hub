<!-- A bet, printed on canary stock: pick and price, then stake and what it pays under the perforation. Its state shows on
     the paper itself: won is stamped and has its corner torn off (paid), lost is punched, torn through and gray, push
     and void are stamped. Moving to a state plays it; `isRevealed` plays the state it first shows with. It is as wide as
     its parent and 234 px tall. `onstake`: the stake is a button that asks for an exact one. Stamps stay below the perforation: ink may cross a figure, never the pick. -->
<script lang="ts">
  import {arrive, reducedMotion, REDUCED_FADE_MS} from '../../kit/motion.ts';
  import Icon from './Icon.svelte';
  import Paper from './Paper.svelte';
  import {reprint} from './reprint.ts';
  import type {TicketPrint, TicketState} from './ticketPrint.ts';

  let {
    print,
    isRevealed = false,
    onstake,
    isStakeLocked = false,
  }: {
    print: TicketPrint;
    isRevealed?: boolean;
    /** makes the stake a control */ onstake?: () => void;
    isStakeLocked?: boolean;
  } = $props();

  const STAMPS: Partial<Record<TicketState, string>> = {won: 'WON', push: 'PUSH', void: 'VOID'};
  const stamp = $derived(print.stamp ?? STAMPS[print.state]);
  const isLost = $derived(print.state === 'lost');
  // a short pick is set as large as it goes; a long one steps down and may take two lines
  const pickSize = $derived(print.pick.length <= 13 ? 'large' : print.pick.length <= 19 ? 'medium' : 'small');
  const longestFigure = $derived(Math.max(String(print.stake).length, String(print.figure).length));
  const inkId = $props.id();

  /** where the paper gives way: a ragged line from top to bottom, the same for every ticket */
  const tear = (() => {
    const points: string[] = [];
    let across = 58;
    for (let down = 0; down <= 100; down += 2) {
      across += Math.sin(down * 12.9898) * 1.1 - 0.12;
      points.push(`${across.toFixed(2)}% ${down}%`);
    }
    return points.join(', ');
  })();

  let lastState: string | undefined;
  /** plays an ending when it happens (or is revealed), not when an old ticket is drawn again */
  const plays = (run: (element: HTMLElement) => void) => (element: HTMLElement) => {
    const isNew = lastState === undefined ? isRevealed : lastState !== print.state + (stamp ?? '');
    if (isNew) run(element);
  };
  $effect(() => {
    lastState = print.state + (stamp ?? '');
  });
  const press = plays((element) => {
    if (reducedMotion.matches) return void element.animate([{opacity: 0}, {}], {duration: REDUCED_FADE_MS});
    element.classList.add('pressing');
  });
  const ripApart = plays((element) => {
    if (reducedMotion.matches) return void arrive(element, []);
    element.classList.add('ripping');
  });
</script>

{#snippet printed()}
  <Paper spent={isLost} />
  <span class="code" aria-hidden="true" {@attach reprint(print.code)}>{print.code}</span>
  <span class="serial" {@attach reprint(print.serial)}><span>SPORTS HUB</span><span>{print.serial}</span></span>
  <span class={['pick', pickSize]} {@attach reprint(print.pick + print.price)}>
    <span class="name">{print.pick}</span><span class="price">{print.price}</span>
  </span>
  <span class="detail" {@attach reprint(print.detail + print.previousPrice)}>
    <span class="market">{print.detail}</span>
    {#if print.previousPrice}<span class="previous">was {print.previousPrice}</span>{/if}
  </span>
  <span class="perforation"></span>
  <span class={['figures', longestFigure > 5 && 'long']}>
    <svelte:element
      this={onstake ? 'button' : 'span'}
      class="figure"
      role={onstake ? 'button' : undefined}
      aria-label={onstake ? `Stake ${print.stake.toLocaleString('en-US')}, type an exact stake` : undefined}
      disabled={onstake ? isStakeLocked : undefined}
      onclick={onstake}
    >
      <span class="name">
        Stake{#if onstake}<Icon name="pencil" />{/if}
      </span><strong {@attach reprint(print.stake)}>
        {print.stake.toLocaleString('en-US')}
      </strong>
    </svelte:element>
    <span class="figure">
      <span class="name">{print.figureLabel}</span><strong {@attach reprint(print.figure)}>
        {print.figure.toLocaleString('en-US')}
      </strong>
    </span>
  </span>
{/snippet}

<div class={['ticket', print.state]} style:--tear={tear}>
  {#if isLost}
    <div class="torn left" {@attach ripApart}>{@render printed()}</div>
    <div class="torn right" aria-hidden="true" {@attach ripApart}>{@render printed()}</div>
  {:else}
    <div class="whole">{@render printed()}</div>
    {#if stamp}
      <svg class="inkFilter" width="0" height="0" aria-hidden="true">
        <!-- dry spots and rough edges, as a rubber stamp leaves -->
        <filter id={inkId} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="2" seed="4" result="grain" />
          <feColorMatrix in="grain" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -4 3.3" result="dry" />
          <feDisplacementMap in="SourceGraphic" in2="grain" scale="2.2" result="rough" />
          <feComposite in="rough" in2="dry" operator="in" />
        </filter>
      </svg>
      <span class="stamp" style:filter="url(#{inkId})" {@attach press}>{stamp}</span>
    {/if}
  {/if}
</div>

<style>
  .ticket {
    position: relative;
    height: 234px;
    color: var(--color-paper-ink);
    filter: drop-shadow(0 8px 12px rgb(0 0 0 / 0.4));
  }
  /* a round bite out of each side, where the stub tears off */
  .whole,
  .torn {
    position: absolute;
    inset: 0;
    --notch-left: radial-gradient(circle at 0 122px, transparent 6.6px, black 7px);
    --notch-right: radial-gradient(circle at 100% 122px, transparent 6.6px, black 7px);
    mask: var(--notch-left), var(--notch-right);
    mask-composite: intersect;
  }
  /* paid: the corner is torn off so it can't be paid twice */
  .won .whole {
    clip-path: polygon(
      0 0,
      87% 0,
      88.5% 4%,
      90% 5%,
      92% 9.5%,
      94% 11%,
      96.5% 15.5%,
      98% 16%,
      100% 19.5%,
      100% 100%,
      0 100%
    );
  }
  .won .serial {
    right: 15%;
  }
  .code {
    position: absolute;
    inset: 119px 0 auto;
    text-align: center;
    font: var(--font-ticket-figure);
    font-size: 7.4em;
    font-weight: 900;
    font-stretch: var(--width-poster);
    color: var(--color-paper-wave);
    opacity: 0.45;
  }
  .lost .code {
    color: var(--color-paper-perforation);
    opacity: 0.16;
  }
  .serial,
  .pick,
  .detail,
  .figures {
    position: absolute;
    inset-inline: 18px;
    display: flex;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .serial {
    top: 14px;
    font: var(--font-serial);
    color: var(--color-paper-ink-soft);
  }
  .pick {
    top: 34px;
    height: 42px;
    align-items: center;
    font: var(--font-ticket-pick);
    font-stretch: var(--width-poster);
    letter-spacing: -0.015em;
  }
  .pick .price {
    white-space: nowrap;
  }
  .medium {
    font-size: 1.75em;
  }
  .small {
    font-size: 1.2em;
    font-weight: 750;
  }
  .small .name {
    text-wrap: balance;
  }
  .detail {
    top: 84px;
    font: var(--font-callout);
    font-weight: 550;
    color: var(--color-paper-ink-soft);
  }
  .market {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    line-height: 1.15;
  }
  .previous {
    flex: none;
    font-weight: 700;
  }
  .perforation {
    position: absolute;
    inset: 121px 14px auto;
    border-top: 2.5px dotted var(--color-paper-perforation);
  }
  .figures {
    top: 138px;
  }
  .figure {
    display: grid;
    gap: 5px;
    font: var(--font-callout);
    font-weight: 600;
    color: var(--color-paper-ink-soft);
  }
  button.figure {
    min-width: var(--tap-min);
    padding: 0;
    border: 0;
    background: none;
    text-align: left;
  }
  .figure:disabled :global(svg) {
    opacity: 0;
  }
  button.figure:active {
    opacity: 0.6;
  }
  .figure .name :global(svg) {
    display: inline-block;
    width: 15px;
    height: 15px;
    margin-left: 5px;
    transition: opacity var(--duration-fast) var(--ease-out);
    vertical-align: -2px;
  }
  .figure + .figure {
    text-align: right;
  }
  strong {
    font: var(--font-ticket-figure);
    font-stretch: var(--width-condensed);
    letter-spacing: -0.02em;
    color: var(--color-paper-ink);
  }
  .long strong {
    font-size: 2.2em;
  }
  .inkFilter {
    position: absolute;
  }
  .stamp {
    position: absolute;
    left: 50%;
    top: 139px;
    padding: 5px 13px 4px;
    border: 5px solid;
    border-radius: var(--radius-small);
    translate: -50% 0;
    rotate: -9deg;
    font: var(--font-stamp);
    font-stretch: var(--width-condensed);
    white-space: nowrap;
    color: var(--color-stamp);
  }
  .push .stamp,
  .void .stamp,
  .draft .stamp {
    font-size: 2.2em;
  }
  /* the animation runs once, when the ending happens: the class is added by press() */
  .stamp:global(.pressing) {
    animation: press 210ms var(--ease-flap) both;
  }
  @keyframes press {
    from {
      opacity: 0;
      scale: 2.1;
      rotate: -15deg;
    }
    62% {
      opacity: 1;
      scale: 0.95;
      rotate: -9deg;
    }
  }

  /* lost: one bite of the punch, then torn through; the halves settle a little apart */
  .torn {
    --punch: radial-gradient(circle at 71% 190px, transparent 10.5px, black 11px);
    mask: var(--notch-left), var(--notch-right), var(--punch);
    mask-composite: intersect;
  }
  .left {
    clip-path: polygon(0 0, var(--tear), 0 100%);
    transform-origin: 30% 100%;
    transform: translate(-1px, 3px) rotate(-1.8deg) scale(0.97);
  }
  .right {
    clip-path: polygon(100% 0, var(--tear), 100% 100%);
    transform-origin: 80% 100%;
    transform: translate(2px, 6px) rotate(2.2deg) scale(0.97);
  }
  .torn:global(.ripping) {
    animation: rip 620ms var(--ease-out) both;
  }
  @keyframes rip {
    from {
      transform: none;
    }
  }
</style>
