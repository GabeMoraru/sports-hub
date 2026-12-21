<!-- One game: score, lines, props and members' bets on it. Placeholder: the header is real. -->
<script lang="ts">
  import {gameById, showGame} from '../../app/hub.svelte.ts';
  import {navigator} from '../../app/navigation.ts';
  import Screen from '../../kit/ui/Screen.svelte';
  import {gameLabel} from '../../model/labels.ts';
  import EmptyState from '../parts/EmptyState.svelte';

  let {gameId}: {gameId: string} = $props();
  const game = $derived(gameById(gameId));
  $effect(() => showGame(gameId));
</script>

<Screen id="game" title={game ? gameLabel(game) : 'Game'} onback={() => navigator.pop()}>
  <EmptyState
    title={game ? `${game.away.name} at ${game.home.name}` : 'This game is off the board'}
    text="Player props go here."
  />
</Screen>
