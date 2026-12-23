<!-- The rail under a live game's arena: who else has this game in front of them now, and four slips to throw over it, one
     at a time. What anyone throws flies over the field for everyone there (scenes/railSlips.ts). It says plainly that others
     can see me here. Give it a new one for each game. -->
<script lang="ts">
  import {memberById} from '../../../app/hub.svelte.ts';
  import {standAtRail} from '../../../app/rail.svelte.ts';
  import {haptic} from '../../../kit/haptics.ts';
  import {animate, DURATION} from '../../../kit/motion.ts';
  import {afterPaced} from '../../../kit/pace.svelte.ts';
  import Stage from '../../../kit/stage/Stage.svelte';
  import {fold, rise} from '../../../kit/transitions.ts';
  import {REACTION_NAMES, REACTIONS} from '../../../model/labels.ts';
  import {THROW_REST_MS, type RailThrow} from '../../../model/rail.ts';
  import type {Reaction} from '../../../model/types.ts';
  import type {RailSlipsLink} from '../../scenes/railSlips.ts';
  import Icon from '../Icon.svelte';
  import {thrownWords} from './railWords.ts';

  let {gameId}: {gameId: string} = $props();

  const NAMES_SHOWN = 2;
  const SPOKEN_EVERY_MS = 8000;
  let row: HTMLElement;
  const link: RailSlipsLink = {throwSlip: null};
  const loadScene = () =>
    import('../../scenes/railSlips.ts').then(({railSlipsScene}) => ({default: railSlipsScene(link)}));

  const nameOf = (memberId: string) => memberById(memberId)?.username ?? 'Someone';
  // one game's for good: the screen makes another for the next
  // svelte-ignore state_referenced_locally
  const rail = standAtRail(gameId, (thrown) => {
    for (const {memberId, reaction} of thrown) {
      const thrower = row.querySelector(`[data-member="${CSS.escape(memberId)}"]`);
      // the rest of the crowd stands all along the rail
      if (thrower) fly(thrower, reaction);
      else link.throwSlip?.(0.05 + Math.random() * 0.9, reaction);
      animate(
        thrower,
        [{transform: 'none'}, {transform: 'translateY(-5px)', offset: 0.35}, {transform: 'none'}],
        DURATION.slow,
      );
    }
    speak(thrown);
  });
  const others = $derived(rail.others ?? []);
  const named = $derived(others.slice(0, NAMES_SHOWN));
  const restCount = $derived(others.length - named.length);

  /** what stands after a name */
  const between = (index: number) => (index < named.length - 1 ? (restCount ? ', ' : ' and ') : restCount ? ' ' : '');

  function fly(from: Element, reaction: Reaction) {
    const box = from.getBoundingClientRect();
    const whole = row.getBoundingClientRect();
    link.throwSlip?.((box.left + box.width / 2 - whole.left) / whole.width, reaction);
  }

  /** a whole crowd can throw at once: a screen reader hears one sentence every few seconds at most */
  let spoken = $state('');
  let unspoken: RailThrow[] = [];
  let cancelSpeaking: (() => void) | null = null;
  function speak(thrown: RailThrow[]) {
    unspoken.push(...thrown);
    cancelSpeaking ??= afterPaced(SPOKEN_EVERY_MS, () => {
      spoken = thrownWords(unspoken, nameOf);
      unspoken = [];
      cancelSpeaking = null;
    });
  }

  /** the slip just thrown, while the next ones are printed; the database takes none sooner */
  let thrownNow = $state<Reaction | null>(null);
  let hasFailed = $state(false);
  let cancelRest = () => {};
  $effect(() => () => {
    cancelRest();
    cancelSpeaking?.();
  });
  async function throwOne(reaction: Reaction, button: HTMLElement) {
    if (thrownNow) return;
    haptic();
    hasFailed = false;
    thrownNow = reaction;
    cancelRest = afterPaced(THROW_REST_MS, () => (thrownNow = null));
    fly(button, reaction);
    try {
      await rail.throwSlip(reaction);
    } catch (error) {
      console.warn('The slip was not taken', error);
      hasFailed = true;
    }
  }
</script>

<section class="rail" aria-label="At the rail" bind:this={row}>
  <div class="over" aria-hidden="true"><Stage scene={loadScene} label="" /></div>
  <div class="row">
    <div class="who">
      {#if rail.others === null}
        <p class="names">At the rail</p>
      {:else if others.length}
        <p class="names">
          {#each named as memberId, index (memberId)}
            <span class="name" data-member={memberId} in:rise={{y: 8}}>{nameOf(memberId)}</span>{between(index)}
          {/each}
          {#if restCount}<span>and {restCount} more</span>{/if}
        </p>
        <p class="note">At the rail. They see you too.</p>
      {:else}
        <p class="names">You have the rail to yourself</p>
        <p class="note">Anyone who opens this game sees that you’re here.</p>
      {/if}
    </div>
    {#if others.length}
      <div class="slips" role="group" aria-label="Throw a slip" transition:fold>
        {#each REACTIONS as reaction (reaction)}
          <button
            aria-label="Throw {REACTION_NAMES[reaction]}"
            aria-disabled={!!thrownNow}
            onclick={(event) => throwOne(reaction, event.currentTarget)}
          >
            <span class={['slip', thrownNow && 'printing', thrownNow === reaction && 'thrown']}>
              <Icon name={reaction} />
            </span>
          </button>
        {/each}
      </div>
    {/if}
  </div>
  {#if hasFailed}<p class="problem" role="alert" transition:fold>That slip didn’t make it over. Try again.</p>{/if}
  <p class="srOnly" role="status">{spoken}</p>
</section>

<style>
  .rail {
    position: relative;
    margin-inline: calc(var(--page-gutter) * -1);
    padding: 11px var(--page-gutter) 0;
  }
  /* a white running rail on its posts, along the edge of the field */
  .rail::before {
    content: '';
    position: absolute;
    inset: 0 0 auto;
    height: 9px;
    background:
      linear-gradient(var(--color-paper-plain) 55%, var(--color-paper-plain-wave) 55%) 0 0 / 100% 4px no-repeat,
      linear-gradient(90deg, transparent 47%, var(--color-paper-plain-wave) 47% 53%, transparent 53%) 50% 0 / 56px 9px;
  }
  /* over the field only: the wall with the score stands above it */
  .over {
    position: absolute;
    inset: auto 0 100%;
    height: calc(clamp(196px, var(--screen) * 0.32, 306px) * 0.36);
    pointer-events: none;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 var(--space-3);
  }
  .who {
    flex: 1 1 calc(150 * var(--pt));
    min-width: 0;
    padding-block: 5px;
  }
  .names {
    font: var(--font-callout);
    font-weight: 650;
    line-height: 1.2;
    overflow-wrap: anywhere;
  }
  .name {
    display: inline-block;
  }
  .note {
    font: var(--font-caption);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  .slips {
    flex: none;
    display: flex;
    gap: 1px;
  }
  button {
    display: grid;
    justify-items: center;
    width: var(--tap-min);
    height: 48px;
    padding: 0;
    border: 0;
    background: none;
    /* the slot the slips come out of */
    overflow: hidden;
    box-shadow: inset 0 -2px 0 var(--color-seam);
  }
  .slip {
    display: grid;
    place-items: center;
    width: 34px;
    height: 42px;
    margin-top: 5px;
    background: var(--color-paper-plain);
    color: var(--color-paper-ink);
    mask: radial-gradient(circle at 4.25px 0, transparent 1.8px, black 2.2px) 0 0 / 8.5px 100%;
    transition: transform var(--duration-fast) var(--ease-out);
  }
  .slip :global(svg) {
    width: 21px;
    height: 21px;
  }
  button:active .slip {
    transform: translateY(-3px);
  }
  /* the rest sink into the slot, and come up again once one can be thrown */
  .slip.printing {
    transform: translateY(24px);
    transition-duration: var(--duration-base);
  }
  .slip.thrown {
    transform: translateY(46px);
    transition-duration: 0ms;
    animation: throwOut 110ms var(--ease-in);
  }
  /* out of the slot, and on from there in the scene */
  @keyframes throwOut {
    to {
      transform: translateY(-48px);
    }
  }
  .slip:not(.printing) {
    transition-duration: var(--duration-slow);
  }
  button:active .slip:not(.printing) {
    transition-duration: 60ms;
  }
  @media (prefers-reduced-motion: reduce) {
    .slip,
    .slip.printing {
      transition: opacity var(--duration-fast) linear;
    }
    .slip.printing,
    button:active .slip {
      animation: none;
      transform: none;
    }
    .slip.printing {
      opacity: 0.45;
    }
  }
</style>
