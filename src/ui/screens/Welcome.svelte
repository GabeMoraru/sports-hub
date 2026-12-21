<!-- Before there is a member: sign in (`hub.status` signedOut), then choose a username (choosingUsername). Placeholder:
     the two steps say what they are; onboarding fills them. -->
<script lang="ts">
  import {hub} from '../../app/hub.svelte.ts';
  import appConfig from '../../../app.config.ts';
  import Screen from '../../kit/ui/Screen.svelte';
  import EmptyState from '../parts/EmptyState.svelte';

  const isChoosing = $derived(hub.status === 'choosingUsername');
</script>

<Screen id="welcome" title={appConfig.name} largeTitle>
  <EmptyState
    title={isChoosing ? 'Pick a username' : 'Sign in to play'}
    text={isChoosing ? 'It goes up on the board for everyone to see.' : appConfig.description}
  />
</Screen>
