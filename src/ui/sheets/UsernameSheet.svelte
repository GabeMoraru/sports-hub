<!-- Changing my username: the same rules as at sign-up, once every 7 days. The server has the last word on both. -->
<script lang="ts">
  import {callMessage, CallError, changeUsername, me} from '../../app/hub.svelte.ts';
  import type {SheetProps} from '../../kit/sheets.svelte.ts';
  import {rise} from '../../kit/transitions.ts';
  import {usernameProblem} from '../../model/username.ts';

  let {close}: SheetProps = $props();
  const current = me()?.username ?? '';
  let username = $state(current);
  let isSaving = $state(false);
  let problem = $state('');

  async function save(event: SubmitEvent) {
    event.preventDefault();
    const wanted = username.trim();
    if (wanted === current) return close();
    const refusal = usernameProblem(wanted);
    if (refusal) return void (problem = callMessage(new CallError(refusal)));
    isSaving = true;
    problem = '';
    try {
      await changeUsername(wanted);
      close();
    } catch (error) {
      problem = callMessage(error);
    }
    isSaving = false;
  }
</script>

<form onsubmit={save}>
  <label for="newUsername">Username</label>
  <input
    class="field"
    id="newUsername"
    bind:value={username}
    maxlength="16"
    autocomplete="off"
    autocapitalize="off"
    autocorrect="off"
    spellcheck="false"
    enterkeyhint="done"
    aria-describedby="usernameRules"
    aria-invalid={!!problem}
    oninput={() => (problem = '')}
  />
  {#if problem}
    <p class="problem" role="alert" in:rise>{problem}</p>
  {/if}
  <p class="rules" id="usernameRules">
    3 to 16 letters, numbers or underscores. You can change it once every 7 days, and your old one is free for anyone.
  </p>
  <button class="button primary" id="saveUsername" disabled={isSaving || !username.trim()}>
    {isSaving ? 'Saving' : 'Save username'}
  </button>
</form>

<style>
  form {
    display: grid;
    gap: var(--space-2);
  }
  label {
    font: var(--font-headline);
  }
  .rules {
    font: var(--font-caption);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  .button {
    margin-top: var(--space-3);
  }
</style>
