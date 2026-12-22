<!-- The name is up: my chips count up in lamps, and what comes next. -->
<script lang="ts">
  import {canPractice, finishFirstRun, startPractice} from '../../../app/firstRun.svelte.ts';
  import {hub, me} from '../../../app/hub.svelte.ts';
  import {rise} from '../../../kit/transitions.ts';
  import {WEEKLY_BANKROLL} from '../../../model/limits.ts';
  import {joiningWords} from '../home/joiningWords.ts';
  import {dayAndTime} from '../home/times.ts';
  import LampDigits from '../LampDigits.svelte';
  import {takeFocus} from './takeFocus.ts';

  const allowance = WEEKLY_BANKROLL.toLocaleString('en-US');
  const joined = $derived(hub.week ? joiningWords(hub.week, me()?.joinedAt, {isJustNow: true}) : null);
  const hasChips = $derived(hub.week?.status === 'open' && hub.chips !== null);
</script>

<div class="posted">
  <div class="say">
    <h1 tabindex="-1" {@attach takeFocus}>You’re on the board</h1>
    {#if hasChips}
      <div class="bankroll">
        <LampDigits value={hub.chips} countFrom={0} figures={4} pitch={5} label="{hub.chips} chips" />
        <p>chips to bet this week. Every Tuesday, everyone starts over with {allowance}.</p>
      </div>
    {:else}
      <p>
        You get {allowance} chips when the next week opens{hub.week ? `, ${dayAndTime(hub.week.finalizesAt)}` : ''}. So
        does everyone else.
      </p>
    {/if}
    {#if joined}<p class="joined" in:rise>{joined}</p>{/if}
  </div>
  <div class="actions">
    {#if canPractice()}
      <button class="button primary" id="startPractice" onclick={startPractice}>Try a practice bet</button>
      <button class="button quiet" id="skipPractice" onclick={finishFirstRun}>Skip to the odds</button>
    {:else}
      <button class="button primary" id="skipPractice" onclick={finishFirstRun}>See the odds</button>
    {/if}
  </div>
</div>

<style>
  .posted {
    display: grid;
    gap: var(--space-5);
  }
  .say {
    display: grid;
    gap: var(--space-3);
  }
  h1 {
    font: var(--font-title);
  }
  p {
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  .bankroll {
    display: flex;
    align-items: center;
    gap: var(--space-4);
  }
  .joined,
  .bankroll p {
    font: var(--font-callout);
  }
  .actions {
    display: grid;
    gap: var(--space-2);
  }
  .quiet {
    min-height: var(--tap-min);
    background: none;
  }
</style>
