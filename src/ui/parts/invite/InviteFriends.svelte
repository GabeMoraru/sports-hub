<!-- Home while few have joined: the newest names on the big board, and under them the flaps held for the next one. When
     somebody signs up, those flaps turn over to their name. -->
<script lang="ts">
  import {hub} from '../../../app/hub.svelte.ts';
  import {inviteAFriend, type InviteOutcome} from '../../../app/invite.ts';
  import {pulse} from '../../../kit/transitions.ts';
  import Icon from '../Icon.svelte';
  import LetterBoard from '../welcome/LetterBoard.svelte';
  import InviteResult from './InviteResult.svelte';
  import {inviteWords} from './inviteWords.ts';

  const NAMES_SHOWN = 2;
  /** sixteen letters: a whole row */
  const HELD_ROW = {text: 'YOUR FRIEND HERE'};

  const others = $derived(
    (hub.members ?? []).filter((one) => one.id !== hub.memberId).sort((a, b) => a.joinedAt - b.joinedAt),
  );
  const lines = $derived([...others.slice(-NAMES_SHOWN).map((one) => ({text: one.username})), HELD_ROW]);
  const words = $derived(inviteWords(others.length + 1));
  let outcome = $state<InviteOutcome | null>(null);
</script>

<section class="invite">
  <h2 {@attach pulse(words.title)}>{words.title}</h2>
  <!-- the answer to a tap takes the words' place, so nothing below moves -->
  <div class="says">
    {#if !outcome || outcome === 'left'}<p>{words.text}</p>{/if}
    <InviteResult {outcome} />
  </div>
  <div class="frame"><LetterBoard {lines} rows={lines.length} /></div>
  <button class="button" id="inviteAFriend" onclick={async () => (outcome = await inviteAFriend())}>
    <Icon name="invite" />Invite a friend
  </button>
</section>

<style>
  .invite {
    display: grid;
    margin-top: var(--space-6);
  }
  h2 {
    font: var(--font-headline);
  }
  .says {
    min-height: calc(2 * 1.35 * 15 * var(--pt) + 2px);
  }
  p {
    margin-top: 2px;
    font: var(--font-callout);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  .frame {
    margin-block: var(--space-3);
    padding: var(--space-1);
    border-radius: var(--radius-medium);
    background: var(--color-seam);
    box-shadow: var(--shadow-recess);
  }
</style>
