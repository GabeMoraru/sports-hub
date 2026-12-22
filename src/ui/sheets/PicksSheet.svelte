<!-- The slip's picks: each with its price now and what moved, a parlay or singles, an exact stake, a boost, sharing, and
     a way to take one off. -->
<script lang="ts">
  import {removePick, setBoost, setMode, setShared, setStake, slip, slipView} from '../../app/betSlip.svelte.ts';
  import {marketById} from '../../app/hub.svelte.ts';
  import type {SheetProps} from '../../kit/sheets.svelte.ts';
  import {fold, reorder} from '../../kit/transitions.ts';
  import {MIN_STAKE} from '../../model/limits.ts';
  import {BOOST_PERCENT, formatPrice} from '../../model/odds.ts';
  import Icon from '../parts/Icon.svelte';
  import TabStrip, {tabPanel} from '../parts/TabStrip.svelte';
  import {numbersOf} from '../parts/ticketPrint.ts';

  let {close}: SheetProps = $props();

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
  <ul class="picks">
    {#each view.picks as pick (pick.key)}
      <li animate:reorder out:fold>
        <div class="words">
          <p class="pick">{pick.label} <span class="price">{formatPrice(pick.price)}</span></p>
          <p class="detail">{pick.gameLabel}{pick.isLive ? ', live' : ''}</p>
          {#if pick.problem}
            <p class="problem">{pick.problem}</p>
          {:else if pick.change}
            <p class="problem">
              Was {numbersOf(marketById(pick.marketId)?.kind ?? 'moneyline', pick.change.line, pick.change.price)}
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
                placeholder={String(MIN_STAKE)}
                value={pick.stake ?? ''}
                onchange={(event) => setStake(chipsIn(event), pick.key)}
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

  {#if !hasSeveralStakes}
    <label class="stake whole" transition:fold>
      <span>Exact stake</span>
      <input
        class="field"
        id="exactStake"
        inputmode="numeric"
        autocomplete="off"
        placeholder={String(MIN_STAKE)}
        value={slip.stake ?? ''}
        onchange={(event) => setStake(chipsIn(event))}
      />
    </label>
  {/if}
</div>

<button
  class={['button toggle wide', slip.isShared && 'on']}
  id="shareBet"
  aria-pressed={slip.isShared}
  onclick={() => setShared(!slip.isShared)}
>
  {slip.isShared ? 'Everyone will see this bet now' : 'Show this bet to everyone now'}
</button>
<p class="detail note">Otherwise it shows once the game starts.</p>
<button class="button wide" id="picksDone" onclick={close}>Done</button>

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
  .wide {
    width: 100%;
  }
  .note {
    margin: var(--space-2) 0 var(--space-4);
  }
</style>
