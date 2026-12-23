<!-- The foot of a story: when, who reacted, and the reactions. Mine lands at once, like a stamp; if the server refuses it, it
     comes off again and the reason is said. Taps while one is on its way are sent as one, the last. -->
<script lang="ts">
  import {callMessage, hub, react} from '../../../app/hub.svelte.ts';
  import {haptic} from '../../../kit/haptics.ts';
  import {animate, DURATION, EASE} from '../../../kit/motion.ts';
  import {fold, popIn, popOut, pulse, reorder} from '../../../kit/transitions.ts';
  import type {FeedStory} from '../../../model/feedStories.ts';
  import type {Reaction} from '../../../model/types.ts';
  import Icon from '../Icon.svelte';
  import {namesOf} from '../names.ts';
  import {reprint} from '../reprint.ts';
  import {timeAgo} from './times.ts';

  let {story, now}: {story: FeedStory; now: number} = $props();

  const LABELS: Record<Reaction, string> = {fire: 'Fire', laugh: 'Laugh', skull: 'Skull', respect: 'Respect'};
  const ALL: Reaction[] = ['fire', 'laugh', 'skull', 'respect'];
  /** a loss is met with respect first */
  const order = $derived<Reaction[]>(story.weight === 'badBeat' ? ['respect', 'fire', 'laugh', 'skull'] : ALL);

  const othersOf = (reaction: Reaction) => (story.reactions[reaction] ?? []).filter((id) => id !== hub.memberId);
  const saved = $derived(ALL.find((one) => story.reactions[one]?.includes(hub.memberId ?? '')) ?? null);
  /** undefined: nothing in the air */
  let asked = $state<Reaction | null>();
  let isSending = $state(false);
  const mine = $derived(asked === undefined ? saved : asked);
  const countOf = (reaction: Reaction) => othersOf(reaction).length + Number(mine === reaction);
  const names = $derived(namesOf([...(mine ? [hub.memberId ?? ''] : []), ...ALL.flatMap(othersOf)]));
  $effect(() => {
    // the answer may come before the news of it: mine stays until both are in
    if (!isSending && asked === saved) asked = undefined;
  });

  /** all four to choose from; otherwise only the ones someone gave */
  let isChoosing = $state(false);
  const shown = $derived(order.filter((reaction) => isChoosing || countOf(reaction) > 0));
  let problem = $state('');
  let row = $state<HTMLElement>();

  function land(reaction: Reaction) {
    haptic();
    const stamp = row?.querySelector(`[data-reaction=${reaction}]`);
    animate(
      stamp?.querySelector('svg'),
      [
        {transform: 'scale(2.6) rotate(-22deg) translateY(-6px)', opacity: 0.2},
        {transform: 'scale(0.82) rotate(4deg)', opacity: 1, offset: 0.45},
        {transform: 'none', opacity: 1},
      ],
      {duration: DURATION.slow, easing: EASE.out},
    );
    // the counter it lands on gives a little
    animate(stamp, [{translate: '0 0'}, {translate: '0 3px', offset: 0.45}, {translate: '0 0'}], {
      duration: DURATION.slow,
      easing: EASE.out,
    });
  }

  function choose(reaction: Reaction) {
    asked = mine === reaction ? null : reaction;
    problem = '';
    if (asked) land(asked);
    else haptic();
    isChoosing = false;
    void send();
  }
  async function send() {
    if (isSending) return;
    isSending = true;
    let sent: Reaction | null | undefined;
    try {
      // where my reaction is already, else on whoever did it first
      const target = story.items.find((item) => saved && item.reactions[saved]?.includes(hub.memberId ?? ''));
      while (asked !== undefined && asked !== sent) {
        sent = asked;
        await react((target ?? story.tellings[0].item).id, sent);
      }
    } catch (error) {
      asked = undefined;
      problem = `Your reaction came off. ${callMessage(error)}`;
    }
    isSending = false;
  }
</script>

<div class="foot">
  <!-- its room changes with the reactions beside it -->
  <p class="told" {@attach reprint(`${names} ${shown.length} ${isChoosing}`)}>
    <span class="when">{timeAgo(story.at, now)}</span>
    {#if names}<span class="names">{names}</span>{/if}
  </p>
  <div class="reactions" role="group" aria-label="Reactions" bind:this={row}>
    {#each shown as reaction (reaction)}
      {const count = $derived(countOf(reaction))}
      <button
        class={['reaction', mine === reaction && 'mine']}
        data-reaction={reaction}
        aria-label="{LABELS[reaction]}, {count}"
        aria-pressed={mine === reaction}
        onclick={() => choose(reaction)}
        in:popIn
        out:popOut
        animate:reorder
      >
        <Icon name={reaction} /><span class="count" {@attach pulse(count)}>{count || ''}</span>
      </button>
    {/each}
    <button class="reaction" aria-expanded={isChoosing} onclick={() => (isChoosing = !isChoosing)}>
      <span {@attach pulse(isChoosing)}>{isChoosing ? 'Close' : 'React'}</span>
    </button>
  </div>
</div>
{#if problem}<p class="problem" role="alert" transition:fold>{problem}</p>{/if}

<style>
  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    padding-block: var(--space-1);
  }
  .told {
    flex: 1;
    container-type: inline-size;
    display: grid;
    align-content: center;
    min-width: 0;
    /* the time and two lines of names, whether there are any or not: nothing below moves when someone reacts */
    min-height: calc(48 * var(--pt));
    font: var(--font-caption);
    line-height: 1.2;
    color: var(--color-text-muted);
  }
  .when {
    overflow: hidden;
    white-space: nowrap;
  }
  .names {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    overflow-wrap: anywhere;
    color: var(--color-text);
  }
  /* the smallest phone with the largest text and all four given: letters of a name say nothing */
  @container (width < 5em) {
    .names {
      display: none;
    }
  }
  .reactions {
    display: flex;
    flex: none;
    margin-right: calc(var(--space-2) * -1);
  }
  .reaction {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-width: var(--tap-min);
    height: var(--tap-min);
    padding: 0 var(--space-2);
    border: 0;
    border-radius: var(--radius-small);
    background: none;
    font: var(--font-caption);
    color: var(--color-text-muted);
    transition:
      color var(--duration-fast) var(--ease-out),
      background-color var(--duration-fast) var(--ease-out);
  }
  .reaction:active,
  .reaction.mine {
    color: var(--color-text);
  }
  .reaction.mine {
    background: var(--color-surface-raised);
    font-weight: 750;
  }
  .reaction :global(svg) {
    width: 19px;
    height: 19px;
    stroke-width: 1.8;
  }
  .count:empty {
    display: none;
  }
  .problem {
    padding-bottom: var(--space-2);
  }
</style>
