<!-- Pick a username: checked against the rules as it is typed, against everyone else's when it is sent. -->
<script lang="ts">
  import {account} from '../../../app/account.ts';
  import {claimUsername, firstRun, useAnotherAccount} from '../../../app/firstRun.svelte.ts';
  import {hub} from '../../../app/hub.svelte.ts';
  import {usernameHint} from '../../../app/usernameHint.ts';
  import {pulse, rise} from '../../../kit/transitions.ts';
  import {takeFocus} from './takeFocus.ts';

  let username = $state('');
  let usePhoto = $state(false);
  /** pressed with an unfinished name: the hint becomes a request */
  let isAskedFor = $state(false);
  let field: HTMLInputElement;

  const isClaiming = $derived(firstRun.stage === 'claiming');
  const hint = $derived(usernameHint(username));
  const isMistake = $derived(!!hint && (hint.isMistake || isAskedFor));
  const problem = $derived(isMistake ? '' : firstRun.usernameProblem);
  const says = $derived(problem || hint?.text || 'That works, unless someone already has it.');
  const label = $derived(isClaiming ? 'Posting it…' : 'Put it on the board');

  function edited() {
    firstRun.usernameProblem = '';
    isAskedFor = false;
  }
  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (isClaiming) return;
    if (hint) {
      isAskedFor = true;
      field.focus();
      return;
    }
    // the keyboard goes down, so the board is in view when the name goes up
    field.blur();
    await claimUsername(username, usePhoto);
  }
</script>

<form class="choose" onsubmit={submit} novalidate>
  <h1 tabindex="-1" {@attach takeFocus}><label for="username">Pick a username</label></h1>
  <div>
    <input
      class="field"
      id="username"
      type="text"
      bind:this={field}
      bind:value={username}
      oninput={edited}
      readonly={isClaiming}
      autocomplete="off"
      autocapitalize="none"
      autocorrect="off"
      spellcheck="false"
      enterkeyhint="done"
      placeholder="big_moose"
      aria-invalid={isMistake || !!problem}
      aria-describedby="usernameSays"
    />
    <p id="usernameSays" class={['says', (isMistake || problem) && 'problem']} aria-live="polite">
      {#key says}<span in:rise={{y: 6}}>{says}</span>{/key}
    </p>
  </div>
  <label class="photo">
    <input type="checkbox" bind:checked={usePhoto} disabled={isClaiming} />
    Show my Google photo next to it
  </label>
  <button class="button primary" id="claimUsername" disabled={isClaiming}>
    <span {@attach pulse(label)}>{label}</span>
  </button>
  {#if hub.isOffline && !problem}
    <p class="problem" role="status" in:rise>You’re offline. Your username can go up once you’re back.</p>
  {/if}
  {#if account.signedIn}
    <p class="account">
      Signed in as {account.email}
      <button
        type="button"
        class="button quiet"
        id="useAnotherAccount"
        disabled={account.busy}
        onclick={useAnotherAccount}
      >
        Use another account
      </button>
    </p>
  {/if}
</form>

<style>
  .choose {
    display: grid;
    gap: var(--space-3);
  }
  h1 {
    font: var(--font-title);
  }
  .field:focus-visible {
    outline: none;
  }
  .field {
    font: var(--font-title);
  }
  .says {
    /* two lines' room, so a longer sentence moves nothing */
    min-height: calc(2 * 1.35 * 15px);
    padding-top: var(--space-2);
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: pretty;
    overflow-wrap: anywhere;
    transition: color var(--duration-fast) var(--ease-out);
  }
  .says span {
    display: block;
  }
  .says.problem {
    font-weight: 600;
    color: var(--color-warm);
  }
  .photo {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    min-height: var(--tap-min);
    font: var(--font-callout);
  }
  /* the whole 44 px square takes the tap; the box drawn in it is smaller */
  .photo input {
    appearance: none;
    display: grid;
    place-items: center;
    width: var(--tap-min);
    height: var(--tap-min);
    margin: 0 0 0 -9px;
  }
  .photo input::before,
  .photo input::after {
    content: '';
    grid-area: 1 / 1;
    transition:
      background-color var(--duration-fast) var(--ease-out),
      opacity var(--duration-fast) var(--ease-out);
  }
  .photo input::before {
    width: 26px;
    height: 26px;
    border-radius: var(--radius-small);
    background: var(--color-flap);
    box-shadow: var(--shadow-recess);
  }
  .photo input:checked::before {
    background: var(--color-text);
  }
  /* the tick: two sides of a small box */
  .photo input::after {
    width: 8px;
    height: 14px;
    margin-top: -4px;
    border: solid var(--color-background);
    border-width: 0 3px 3px 0;
    rotate: 45deg;
    opacity: 0;
  }
  .photo input:checked::after {
    opacity: 1;
  }
  .account {
    display: grid;
    justify-items: center;
    font: var(--font-callout);
    color: var(--color-text-muted);
    overflow-wrap: anywhere;
    text-align: center;
  }
  .quiet {
    min-height: var(--tap-min);
    background: none;
  }
</style>
