<!-- Profile: my record, tier and tickets. Placeholder, but it is already the way to Settings. -->
<script lang="ts">
  import {me} from '../../app/hub.svelte.ts';
  import EmptyState from '../parts/EmptyState.svelte';
  import Icon from '../parts/Icon.svelte';
  import TabScreen from '../parts/TabScreen.svelte';
  import {openSettings} from '../sheets/index.ts';
</script>

<TabScreen tab="profile" title="Profile">
  {#snippet actions()}
    <button class="barButton" id="openSettings" aria-label="Settings" onclick={openSettings}>
      <Icon name="settings" />
    </button>
  {/snippet}
  <EmptyState title={me()?.username ?? 'Your profile'} text="Your record and kept tickets go here." />
</TabScreen>
