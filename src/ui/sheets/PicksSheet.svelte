<!-- The slip's picks: each with its price now and what moved, a parlay or singles, an exact stake, a boost, sharing, and
     a way to take one off. -->
<script lang="ts">
  import {
    removePick,
    setBoost,
    setMode,
    setPickReason,
    setShared,
    setStake,
    slip,
    slipView,
  } from '../../app/betSlip.svelte.ts';
  import type {SheetProps} from '../../kit/sheets.svelte.ts';
  import {fold, reorder} from '../../kit/transitions.ts';
  import {MIN_STAKE} from '../../model/limits.ts';
  import {PICK_REASON_WORDS, PICK_REASONS} from '../../model/pickReasons.ts';
  import {BOOST_PERCENT, formatPrice} from '../../model/odds.ts';
  import Icon from '../parts/Icon.svelte';
  import Switch from '../parts/Switch.svelte';
  import TabStrip, {tabPanel} from '../parts/TabStrip.svelte';
  import {reprint} from '../parts/reprint.ts';
  import {kindOfMarket, numbersOf} from '../parts/ticketPrint.ts';

  let {close, isForStake = false}: SheetProps & {/** opened to type the stake */ isForStake?: boolean} = $props();
  const takeFocus = (field: HTMLInputElement) => {
    if (!isForStake) return;
    field.focus({preventScroll: true});
    field.select();
  };

  const view = $derived(slipView());
  const hasSeveralStakes = $derived(view.mode === 'singles' && view.picks.length > 1);
  const chipsIn = (event: Event) => {
    const digits = (event.currentTarget as HTMLInputElement).value.replace(/\D/g, '');
    return digits ? Number(digits) : null;
  };
  function remove(key: string) {
    if (slip.picks.length === 1) close();
    removePick(key);
  }
</script>

{#if view.canParlay}
  <TabStrip
    label="Bet type"
    panel="picks"
    options={[
      ['parlay', 'Parlay'],
      ['singles', 'Singles'],
    ]}
    value={view.mode}
    onchange={setMode}
  />
{/if}

<div {...view.canParlay ? tabPanel('picks', view.mode) : {}}>
  <ul class={['picks', view.isSameGame && 'sameGame']}>
    {#each view.picks as pick (pick.key)}
      <li animate:reorder out:fold>
        <div class="words">
          <p class="pick">{pick.label} <span class="price">{formatPrice(pick.price)}</span></p>
          <p class="detail">{pick.gameLabel}{pick.isLive ? ', live' : ''}</p>
          {#if pick.words}<p class="detail">{pick.words}</p>{/if}
          {#if pick.problem}
            <p class="problem">{pick.problem}</p>
          {:else if pick.change}
            <p class="problem">
              Was {numbersOf(kindOfMarket(pick.marketId), pick.change.line, pick.change.price)}
            </p>
          {/if}
        </div>
        <button class="barButton" aria-label="Take {pick.label} off the slip" onclick={() => remove(pick.key)}>
          <Icon name="close" />
        </button>
        {#if hasSeveralStakes}
          <div class="own" transition:fold>
            <label class="stake">
              <span>Stake</span>
              <input
                class="field"
                inputmode="numeric"
                autocomplete="off"
                placeholder="{MIN_STAKE} or more"
                value={pick.stake ?? ''}
                oninput={(event) => setStake(chipsIn(event), pick.key)}
              />
            </label>
            {#if pick.canBoost}
              <button
                class={['button toggle', pick.isBoosted && 'on']}
                aria-pressed={slip.boostOn === pick.key}
                onclick={() => setBoost(slip.boostOn !== pick.key, pick.key)}
              >
                +{BOOST_PERCENT}%
              </button>
            {/if}
          </div>
        {/if}
      </li>
    {/each}
  </ul>

  {#if view.isSameGame && view.parlayPrice !== null}
    <p class="together" transition:fold>
      <strong>Same game parlay {formatPrice(view.parlayPrice)}</strong>
      <span class="detail">{view.words}</span>
    </p>
  {:else if view.apartBecause}
    <p class="detail apart" role="status" transition:fold>{view.apartBecause}</p>
  {/if}

  {#if !hasSeveralStakes}
    <label class="stake whole" transition:fold>
      <span>Exact stake</span>
      <input
        class="field"
        id="exactStake"
        inputmode="numeric"
        autocomplete="off"
        placeholder="{MIN_STAKE} or more"
        value={slip.stake ?? ''}
        oninput={(event) => setStake(chipsIn(event))}
        {@attach takeFocus}
      />
    </label>
  {/if}
</div>

<!-- in a sheet as tall as the screen the fields above push these down -->
<div {@attach reprint(view.mode)}>
  {#if !view.isGroupParlay}
    <div class="share">
      <Switch
        id="shareBet"
        label="Share to the feed"
        note="Everyone sees the pick now, not only once the game starts. Your stake stays hidden until betting closes."
        isOn={slip.isShared}
        onchange={setShared}
      />
      {#if slip.isShared}
        <div class="reasons" role="group" aria-labelledby="reasonsTitle" transition:fold>
          <p id="reasonsTitle">Why you like it <span class="detail">Optional</span></p>
          {#each PICK_REASONS as reason (reason)}
            {const isOn = $derived(slip.pickReason === reason)}
            <button
              class={['button toggle', isOn && 'on']}
              aria-pressed={isOn}
              onclick={() => setPickReason(isOn ? null : reason)}
            >
              {PICK_REASON_WORDS[reason]}
            </button>
          {/each}
        </div>
      {/if}
    </div>
  {/if}
  {#await import('../parts/group/AddToGroup.svelte') then { default: AddToGroup }}<AddToGroup {close} />{/await}
</div>
<div class="done"><button class="button" id="picksDone" onclick={close}>Done</button></div>

<style>
  .picks {
    margin: 0 0 var(--space-4);
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-3) 0;
  }
  li + li {
    box-shadow: var(--shadow-groove);
  }
  /* one bracket holds the picks of one game together */
  .sameGame {
    position: relative;
    margin-bottom: var(--space-2);
    padding-left: var(--space-4);
  }
  .sameGame::before {
    content: '';
    position: absolute;
    inset: 24px auto 24px 0;
    width: 9px;
    border: 2px solid var(--color-text-muted);
    border-right: 0;
  }
  .together,
  .apart {
    display: grid;
    margin-bottom: var(--space-4);
    text-wrap: pretty;
  }
  .together strong {
    font: var(--font-headline);
    font-stretch: var(--width-figure);
  }
  .words {
    flex: 1;
    min-width: 0;
  }
  .pick {
    font: var(--font-headline);
  }
  .price {
    font-stretch: var(--width-figure);
    white-space: nowrap;
  }
  .detail {
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  .own {
    display: flex;
    gap: var(--space-2);
    width: 100%;
  }
  .stake {
    display: flex;
    flex: 1;
    align-items: center;
    gap: var(--space-3);
    font: var(--font-headline);
    white-space: nowrap;
  }
  .stake .field {
    flex: 1;
    min-width: 0;
    text-align: right;
  }
  .whole {
    margin-bottom: var(--space-4);
  }
  .toggle.on {
    background: var(--color-text);
    color: var(--color-on-accent);
  }
  .reasons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    padding-top: var(--space-3);
  }
  .reasons p {
    width: 100%;
    font: var(--font-headline);
  }
  .reasons .button {
    min-height: var(--tap-min);
    padding: 0 var(--space-3);
    font: var(--font-team);
  }
  .share {
    margin-bottom: var(--space-3);
  }
  /* at hand however long the sheet: the rest runs under it */
  .done {
    position: sticky;
    bottom: calc(var(--space-5) * -1);
    z-index: 1;
    display: grid;
    margin-bottom: calc(var(--space-5) * -1);
    padding-block: var(--space-4) var(--space-3);
    background: linear-gradient(transparent, var(--color-surface) var(--space-4));
  }
</style>
