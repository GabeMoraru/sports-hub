<!-- The home screen. Start the app here: replace this content, keep the Screen (it owns the safe areas, the top bar
     and the scroll edge). The Playground and src/ui/scenes/ are working 2D and 3D examples to copy or delete. -->
<script lang="ts">
  import appConfig from '../../../app.config.ts';
  import {navigator} from '../../app/navigation.ts';
  import Screen from '../../kit/ui/Screen.svelte';
  import Icon from '../parts/Icon.svelte';
  import {openSettings} from '../sheets/index.ts';
</script>

<Screen id="home" title={appConfig.name} largeTitle>
  {#snippet actions()}
    <button class="barButton" id="openSettings" aria-label="Settings" onclick={openSettings}>
      <Icon name="settings" />
    </button>
  {/snippet}

  <p class="lead">{appConfig.description}</p>
  <ul class="group">
    <li>
      <button class="groupRow" id="openPlayground" onclick={() => navigator.push({screen: 'playground'})}>
        <Icon name="cube" />Playground<span class="detail"><Icon name="chevron" /></span>
      </button>
    </li>
  </ul>
</Screen>

<style>
  .lead {
    margin: 0 0 var(--space-6);
    color: var(--color-text-muted);
  }
</style>
