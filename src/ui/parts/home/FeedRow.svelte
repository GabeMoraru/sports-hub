<!-- One thing a member did: who, what, when; how people reacted; and Tail, which puts the same pick on my slip. My
     reaction shows at once and goes back if the server refuses it. -->
<script lang="ts">
  import {slip, tail} from '../../../app/betSlip.svelte.ts';
  import {betOfItem, canTail} from '../../../app/homeWeek.ts';
  import {callMessage, hub, memberById, react} from '../../../app/hub.svelte.ts';
  import {navigator} from '../../../app/navigation.ts';
  import {haptic} from '../../../kit/haptics.ts';
  import {fold, pulse} from '../../../kit/transitions.ts';
  import type {FeedItem, Reaction} from '../../../model/types.ts';
  import Icon from '../Icon.svelte';
  import {timeAgo} from './times.ts';

  let {item, now}: {item: FeedItem; now: number} = $props();

  const REACTIONS: [Reaction, string][] = [
    ['fire', 'Fire'],
    ['laugh', 'Laugh'],
    ['skull', 'Skull'],
    ['respect', 'Respect'],
  ];
  const member = $derived(memberById(item.memberId));
  const name = $derived(item.memberId === hub.memberId ? 'You' : (member?.username ?? 'Someone'));
  /** "is on Lions" follows a name; after "You" it would not */
  const text = $derived(name === 'You' ? item.text.replace(/^is /, 'are ') : item.text);
  const bet = $derived(betOfItem(item));
  const isTailable = $derived(!!bet && canTail(bet));
  const isTailed = $derived(!!bet && slip.tailedBetId === bet.id);
  const legs = $derived(bet && bet.legs.length > 1 ? bet.legs.map((leg) => leg.label).join(', ') : '');

  const has = (reaction: Reaction) => !!item.reactions[reaction]?.includes(hub.memberId ?? '');
  const saved = $derived(REACTIONS.map(([reaction]) => reaction).find(has) ?? null);
  /** undefined: nothing in the air */
  let asked = $state<Reaction | null>();
  const mine = $derived(asked === undefined ? saved : asked);
  const countOf = (reaction: Reaction) =>
    (item.reactions[reaction]?.length ?? 0) - Number(has(reaction)) + Number(mine === reaction);

  let problem = $state('');
  async function choose(reaction: Reaction) {
    haptic();
    const next = mine === reaction ? null : reaction;
    asked = next;
    problem = '';
    try {
      await react(item.id, next);
    } catch (error) {
      if (asked === next) problem = callMessage(error);
    } finally {
      // a later tap is still in the air: it decides
      if (asked === next) asked = undefined;
    }
  }
  function tailIt() {
    if (!bet) return;
    problem = '';
    if (isTailed) navigator.push({screen: 'slip'});
    else if (!tail(bet)) problem = 'That line is off the board now.';
  }
</script>

<article class="item">
  <button
    class="who"
    aria-label="{name}: see their page"
    onclick={() => navigator.push({screen: 'member', memberId: item.memberId})}
  >
    <span class="text"><strong>{name}</strong> {text}</span>
    <span class="when">{timeAgo(item.at, now)}</span>
    {#if legs}<span class="legs">{legs}</span>{/if}
  </button>
  <div class="actions">
    <div class="reactions" role="group" aria-label="Reactions">
      {#each REACTIONS as [reaction, label] (reaction)}
        {const count = $derived(countOf(reaction))}
        <button
          class={['reaction', mine === reaction && 'mine']}
          aria-label="{label}, {count}"
          aria-pressed={mine === reaction}
          onclick={() => choose(reaction)}
          {@attach pulse(mine === reaction)}
        >
          <Icon name={reaction} /><span class="count">{count || ''}</span>
        </button>
      {/each}
    </div>
    {#if isTailable}
      <button class="tail" onclick={tailIt} {@attach pulse(isTailed)}>
        {#if isTailed}<Icon name="check" />On your slip{:else}<Icon name="plus" />Tail{/if}
      </button>
    {/if}
  </div>
  {#if problem}<p class="problem" role="alert" transition:fold>{problem}</p>{/if}
</article>

<style>
  .item {
    padding: 6px 0 2px;
    box-shadow: var(--shadow-groove);
  }
  .who {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 2px var(--space-3);
    width: 100%;
    min-height: var(--tap-min);
    align-content: center;
    padding: 0;
    border: 0;
    background: none;
    font: var(--font-callout);
    color: var(--color-text);
    text-align: left;
    transition: opacity var(--duration-fast) var(--ease-out);
  }
  .who:active {
    opacity: 0.7;
  }
  .text {
    overflow-wrap: anywhere;
    text-wrap: pretty;
  }
  strong {
    font-weight: 700;
  }
  .when,
  .legs {
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  .when {
    padding-top: 3px;
  }
  .legs {
    grid-column: 1 / -1;
  }
  .actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-left: calc(var(--space-2) * -1);
  }
  .reactions {
    display: flex;
  }
  .reaction,
  .tail {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    height: var(--tap-min);
    border: 0;
    border-radius: var(--radius-small);
    background: none;
    font: var(--font-caption);
    color: var(--color-text-muted);
    transition:
      color var(--duration-fast) var(--ease-out),
      background-color var(--duration-fast) var(--ease-out);
  }
  .reaction {
    justify-content: flex-start;
    min-width: 50px;
    padding: 0 var(--space-2);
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
  .tail {
    padding: 0 var(--space-3);
    background: var(--color-surface-raised);
    font: var(--font-callout);
    font-weight: 650;
    color: var(--color-text);
  }
  .tail:active {
    background: var(--color-surface-pressed);
  }
  .tail :global(svg) {
    width: 16px;
    height: 16px;
  }
  .problem {
    padding-bottom: var(--space-2);
  }
</style>
