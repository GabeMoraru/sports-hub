<!-- Add to Home Screen, with the welcome screen in miniature as the page being added. -->
<script lang="ts">
  import type {SheetProps} from '../../kit/sheets.svelte.ts';
  import appConfig from '../../../app.config.ts';
  import {me} from '../../app/hub.svelte.ts';
  import {notifications} from '../../app/notifications.svelte.ts';
  import {canAddToHomeScreen} from '../../kit/platform.ts';
  import HomeScreenGuide from '../../kit/ui/HomeScreenGuide.svelte';
  import BrandFlap from '../parts/welcome/BrandFlap.svelte';
  import LetterBoard from '../parts/welcome/LetterBoard.svelte';
  import {pitchOn} from '../parts/welcome/pitch.ts';

  let {close}: SheetProps = $props();
  // signed in here already: the Home Screen app will ask again, which would look like a lost account
  const why =
    canAddToHomeScreen() && me()
      ? `It opens full screen, like an app${notifications.publicKey ? ', and can tell you when your results are in' : ''}. Sign in once more there, with the same Google account.`
      : undefined;
</script>

{#snippet preview()}
  <div class="preview">
    <span class="brand"><span class="mark"><BrandFlap /></span>{appConfig.name}</span>
    <div class="board"><LetterBoard lines={pitchOn(8)} rows={8} isStill /></div>
    <b>A sportsbook for friends and family</b>
    <i></i><i class="short"></i>
    <span class="button primary">Sign in with Google</span>
  </div>
{/snippet}
<HomeScreenGuide {preview} {why} ondone={close} />

<style>
  .preview {
    height: 100%;
    display: flex;
    flex-direction: column;
    gap: 9px;
    padding: 30px 10px 26px;
    background: var(--color-background);
    color: var(--color-text);
    font: 600 11px/1.2 var(--font-family-text);
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 6px;
    font-weight: 800;
    font-stretch: var(--width-wide);
  }
  .mark {
    width: 17px;
  }
  .board {
    padding: 3px;
    border-radius: 5px;
    background: var(--color-seam);
  }
  i {
    height: 5px;
    border-radius: 3px;
    background: var(--color-surface-raised);
  }
  .short {
    width: 62%;
  }
  .button {
    min-height: 27px;
    margin-top: auto;
    border-radius: 6px;
    font-size: 9px;
  }
</style>
