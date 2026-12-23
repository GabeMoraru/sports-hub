<!-- One story of the feed, at its weight (model/feedStories.ts): a longshot that came in is a ticket, a shared bet can be
     tailed, a bad beat stands apart in a well of its own, an All In or an empty bankroll is a plain line, and a place
     taken or someone new is one quiet line. A tap on the words opens whoever it is about. -->
<script lang="ts">
  import {isSending, slip, tail} from '../../../app/betSlip.svelte.ts';
  import {canTail} from '../../../app/following.ts';
  import {betOfItem} from '../../../app/homeWeek.ts';
  import {hub} from '../../../app/hub.svelte.ts';
  import {navigator} from '../../../app/navigation.ts';
  import {fold, pulse} from '../../../kit/transitions.ts';
  import {pickInNews} from '../../../model/feed.ts';
  import type {FeedStory} from '../../../model/feedStories.ts';
  import Face from '../Face.svelte';
  import {followWords} from '../followWords.ts';
  import Icon from '../Icon.svelte';
  import {allNamesOf, nameOf, namesOf} from '../names.ts';
  import ReasonBadge from '../ReasonBadge.svelte';
  import {reprint} from '../reprint.ts';
  import Reactions from './Reactions.svelte';
  import {timeAgo} from './times.ts';
  import WinningTicket from './WinningTicket.svelte';

  let {story, now}: {story: FeedStory; now: number} = $props();

  const MOST_NAMED = 4;
  const lead = $derived(story.tellings[0]);
  const memberIds = $derived([...new Set(story.tellings.map(({item}) => item.memberId))]);
  const isMany = $derived(story.tellings.length > 1);
  const hasList = $derived(isMany && story.weight === 'pick');
  const news = $derived(story.weight === 'win' || story.weight === 'pick' ? pickInNews(lead.item.text) : null);
  /** "is on Lions" follows one name; after "You", or two of them, it would not */
  const isPlural = $derived(memberIds.length > 1 || memberIds[0] === hub.memberId);
  const verb = $derived(isPlural ? 'are' : 'is');
  const text = $derived(lead.item.text.replace(/^is /, verb + ' '));
  const bet = $derived(betOfItem(lead.item));
  // a group parlay is everyone's who had it
  const names = $derived((bet?.groupParlay ? allNamesOf : namesOf)(memberIds));
  const legs = $derived(bet && bet.legs.length > 1 ? bet.legs.map((leg) => leg.label).join(', ') : '');
  /** each one's own numbers where the line had moved, reason and whose pick they followed */
  const riders = $derived(
    story.tellings.slice(0, MOST_NAMED).map(({item}) => {
      const own = betOfItem(item);
      const its = pickInNews(item.text);
      return {
        id: item.id,
        memberId: item.memberId,
        numbers: its?.pick !== news?.pick ? `${its?.pick} ${its?.price}` : its?.price === news?.price ? '' : its?.price,
        reason: own?.pickReason ?? null,
        follows: own ? followWords(own) : '',
      };
    }),
  );

  /** of several on one pick, the first is the one to tail */
  const isTailable = $derived(!!bet && canTail(bet));
  const isTailed = $derived(!!bet && slip.tailedBetId === bet.id);
  let isGone = $state(false);
  function tailIt() {
    if (!bet) return;
    isGone = false;
    if (isTailed) navigator.push({screen: 'slip'});
    else isGone = !tail(bet);
  }
  const open = (memberId: string) => navigator.push({screen: 'member', memberId});
</script>

{#if story.weight === 'quiet'}
  <button class="item quiet" onclick={() => open(lead.item.memberId)}>
    <Face memberId={lead.item.memberId} size="small" />
    <span class="text"><strong>{names}</strong> {text}</span>
    <span class="when">{timeAgo(story.at, now)}</span>
  </button>
{:else}
  <article class={['item', story.weight]} {@attach reprint(isTailed)}>
    <div class="line">
      <button
        class="who"
        aria-label="{names} {text}{legs ? `: ${legs}` : ''}: see {memberIds.length > 1
          ? nameOf(memberIds[0]) + '’s'
          : 'their'} page"
        onclick={() => open(memberIds[0])}
      >
        <!-- several on one pick have theirs in the list below -->
        {#if !hasList}<Face memberId={memberIds[0]} />{/if}
        <span class="words">
          {#if news}
            <span class="text"><strong>{names}</strong> {story.weight === 'win' ? 'hit' : `${verb} on`}</span>
            {#if story.weight === 'pick'}
              <span class="pick">{news.pick} <span class="price">{news.price}</span></span>
            {/if}
          {:else}
            <span class="text">
              <strong>{names}</strong>
              {text}{lead.isBust ? `, and ${verb} out of chips for the week` : ''}
            </span>
          {/if}
          {#if legs && story.weight !== 'win'}<span class="small">{legs}</span>{/if}
          {#if lead.isAllIn}<span class="small">All In</span>{/if}
          {#if !isMany && (riders[0].reason || riders[0].follows)}
            <span class="why">
              {#if riders[0].reason}<ReasonBadge reason={riders[0].reason} />{/if}
              {#if riders[0].follows}<span class="small">{riders[0].follows}</span>{/if}
            </span>
          {/if}
        </span>
      </button>
      {#if isTailable && story.weight === 'pick'}
        <button
          class="tail"
          aria-label={isTailed
            ? undefined
            : isSending()
              ? 'Tail, once your bet is sent'
              : `Tail ${nameOf(memberIds[0])}`}
          disabled={isSending() && !isTailed}
          onclick={tailIt}
          {@attach pulse(`${isTailed} ${isSending()}`)}
        >
          {#if isTailed}<Icon name="check" /><!-- short beside several names, which would wrap anew -->{hasList
              ? 'On slip'
              : 'On your slip'}{:else if isSending()}Sending…{:else}<Icon name="plus" />Tail{/if}
        </button>
      {/if}
    </div>
    {#if story.weight === 'win' && news}
      <WinningTicket id={story.id} pick={news.pick} price={news.price} {legs} />
    {/if}
    {#if hasList}
      <ul>
        {#each riders as rider (rider.id)}
          <li>
            <Face memberId={rider.memberId} size="small" />
            <span class="rider">
              {nameOf(rider.memberId)}{#if rider.numbers}&nbsp;<span class="price">{rider.numbers}</span>{/if}
            </span>
            {#if rider.reason}<ReasonBadge reason={rider.reason} />{/if}
            {#if rider.follows}<span class="small">{rider.follows}</span>{/if}
          </li>
        {/each}
        {#if story.tellings.length > MOST_NAMED}
          <li class="small">and {story.tellings.length - MOST_NAMED} more</li>
        {/if}
      </ul>
    {/if}
    {#if isGone}
      <p class="problem" role="alert" transition:fold>That line is off the board now.</p>
    {/if}
    <Reactions {story} {now} />
  </article>
{/if}

<style>
  .item {
    padding-top: var(--space-3);
    box-shadow: var(--shadow-groove);
  }
  .quiet {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    width: 100%;
    min-height: var(--tap-min);
    padding: var(--space-1) 0;
    border: 0;
    background: none;
    font: var(--font-caption);
    color: var(--color-text-muted);
    text-align: left;
    transition: opacity var(--duration-fast) var(--ease-out);
  }
  .quiet .text {
    flex: 1;
  }
  .when {
    flex: none;
  }
  /* a well in the enamel: said, and left alone */
  .badBeat {
    margin-block: var(--space-2);
    padding-inline: var(--space-3);
    border-radius: var(--radius-medium);
    background: var(--color-flap-top);
    box-shadow: var(--shadow-recess);
  }
  .line {
    display: flex;
    /* large text on a small phone: Tail goes under the words */
    flex-wrap: wrap;
    align-items: flex-start;
    gap: var(--space-2) var(--space-3);
  }
  .who {
    flex: 1 1 11em;
    display: flex;
    align-items: flex-start;
    gap: var(--space-3);
    min-width: 0;
    min-height: var(--tap-min);
    padding: 0;
    border: 0;
    background: none;
    font: var(--font-callout);
    color: var(--color-text);
    text-align: left;
    transition: opacity var(--duration-fast) var(--ease-out);
  }
  .who:active,
  .quiet:active {
    opacity: 0.7;
  }
  .words {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .text {
    min-width: 0;
    overflow-wrap: anywhere;
    text-wrap: pretty;
  }
  .plain .text,
  .badBeat .text {
    /* one line stands level with the face */
    padding-top: calc(6 * var(--pt));
  }
  strong {
    font-weight: 700;
    color: var(--color-text);
  }
  .pick {
    font: var(--font-ticket-row);
    font-stretch: var(--width-figure);
    overflow-wrap: anywhere;
  }
  .price {
    font-weight: 600;
    font-stretch: var(--width-figure);
    white-space: nowrap;
    color: var(--color-text-muted);
  }
  .small {
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  .why {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-2);
    margin-top: 3px;
  }
  .win .who {
    align-items: center;
    padding-bottom: var(--space-2);
  }
  ul {
    display: grid;
    gap: var(--space-2);
    margin: var(--space-1) 0 0;
    padding: 0 0 var(--space-1);
    list-style: none;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px var(--space-2);
  }
  .rider {
    font: var(--font-callout);
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .tail {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    gap: 5px;
    height: var(--tap-min);
    margin-left: auto;
    padding: 0 var(--space-3);
    border: 0;
    border-radius: var(--radius-small);
    background: var(--color-surface-raised);
    font: var(--font-callout);
    font-weight: 650;
    color: var(--color-text);
    transition:
      color var(--duration-fast) var(--ease-out),
      background-color var(--duration-fast) var(--ease-out);
  }
  .tail:disabled {
    color: var(--color-text-muted);
  }
  .tail:active {
    background: var(--color-surface-pressed);
  }
  .tail :global(svg) {
    width: 16px;
    height: 16px;
  }
</style>
