<!-- One tap sends a picture of a won ticket, a week or a trophy (sharePicture.ts) with the iPhone's share sheet; where
     there is none, it saves the picture. The picture is drawn as soon as the button shows: iOS opens the sheet only
     right after a tap, with nothing left to wait for. Only for a result its owner has already seen. -->
<script lang="ts">
  import {haptic} from '../../../kit/haptics.ts';
  import {afterPaced} from '../../../kit/pace.svelte.ts';
  import {rise} from '../../../kit/transitions.ts';
  import Icon from '../Icon.svelte';
  import type {ShareSubject} from './sharePicture.ts';

  let {subject, label = 'Share picture'}: {subject: ShareSubject; label?: string} = $props();

  /** after what shows the button has finished moving */
  const DRAWN_AFTER_MS = 500;
  /** plain text: a list made anew with the same words is the same picture */
  const key = $derived(JSON.stringify(subject));
  let picture: {key: string; file: Promise<File>} | null = null;
  function fileFor(asked: string): Promise<File> {
    if (picture?.key !== asked) {
      const file = import('./sharePicture.ts').then((module) =>
        module.drawSharePicture(JSON.parse(asked) as ShareSubject),
      );
      picture = {key: asked, file};
      // one that failed is tried again with the next tap
      file.catch(() => (picture = null));
    }
    return picture!.file;
  }
  $effect(() => {
    const asked = key;
    return afterPaced(DRAWN_AFTER_MS, () => void fileFor(asked).catch(() => {}));
  });

  let isBusy = $state(false);
  let said = $state('');
  async function share() {
    haptic();
    said = '';
    isBusy = true;
    try {
      const file = await fileFor(key);
      if (navigator.canShare?.({files: [file]})) await navigator.share({files: [file]});
      else {
        save(file);
        said = 'Picture saved';
      }
    } catch (error) {
      // closing the share sheet is no problem to report
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        console.warn('The picture could not be shared', error);
        said = 'That didn’t work. Try again.';
      }
    }
    isBusy = false;
  }
  function save(file: File) {
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    [link.href, link.download] = [url, file.name];
    link.click();
    afterPaced(10_000, () => URL.revokeObjectURL(url));
  }
</script>

<button class="button sharePicture" aria-busy={isBusy} onclick={share}>
  <!-- the icon comes in with the words: a longer line would push it aside at once -->
  {#key said}
    <span class="face" in:rise={{y: 6, duration: 200}} role={said ? 'status' : undefined}>
      <Icon name="share" />{said || label}
    </span>
  {/key}
</button>

<style>
  .sharePicture {
    width: 100%;
  }
  .face {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
  }
</style>
