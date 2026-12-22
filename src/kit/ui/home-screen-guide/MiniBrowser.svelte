<!-- The guide's first scenes: the app's page in Safari (the app's own preview), the address bar's menu button (tap 0)
     and the menu it opens, with Share (tap 1). `step` picks the scene. -->
<script lang="ts">
  import type {Snippet} from 'svelte';
  import Glyph from './Glyph.svelte';

  let {step, pressedStep, host, page}: {step: number; pressedStep: number; host: string; page: Snippet} = $props();
</script>

<div class="page">{@render page()}</div>
<div class="bar">
  <span class="round"><Glyph name="back" /></span>
  <span class="url">
    <span class={['menuButton', pressedStep === 0 && 'hit']} data-target="0"><Glyph name="menu" /></span>
    <span class="host">{host}</span><Glyph name="reload" />
  </span>
  <span class="round"><Glyph name="tabs" /></span>
</div>
<div class={['dim', step >= 2 && step <= 4 && 'shown']}></div>
<div class={['menu', step === 1 && 'shown']}>
  <span><Glyph name="siri" />Ask Siri</span>
  <span class={[pressedStep === 1 && 'hit']} data-target="1"><Glyph name="share" />Share</span>
  <span><Glyph name="bookmark" />Add to Bookmarks</span>
  <span><Glyph name="page" />Find on Page</span>
  <span><Glyph name="zoom" />Page Zoom</span>
</div>

<style>
  .page {
    position: absolute;
    inset: 0;
    overflow: hidden;
  }
  .bar {
    position: absolute;
    left: 8px;
    right: 8px;
    bottom: 10px;
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .round,
  .url {
    height: 28px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 14px;
    background: #2a2a33e6;
    color: #e8e8ee;
  }
  .round {
    width: 28px;
    flex: none;
  }
  .url {
    flex: 1;
    min-width: 0;
    gap: 3px;
    padding: 0 8px 0 3px;
    font-size: 9px;
  }
  .host {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: center;
  }
  .menuButton {
    width: 22px;
    height: 22px;
    flex: none;
    display: grid;
    place-items: center;
    border-radius: 50%;
  }
  .dim {
    position: absolute;
    inset: 0;
    background: #000;
    opacity: 0;
    transition: opacity var(--duration-base) var(--ease-out);
  }
  .dim.shown {
    opacity: 0.45;
  }
  .menu {
    position: absolute;
    left: 22px;
    bottom: 44px;
    width: 128px;
    padding: 5px;
    display: flex;
    flex-direction: column;
    border-radius: 14px;
    background: #2e2d38;
    box-shadow: 0 10px 30px #000a;
    opacity: 0;
    transform: scale(0.3);
    transform-origin: 18px 100%;
    transition:
      transform var(--duration-base) var(--ease-spring),
      opacity var(--duration-fast) var(--ease-out);
  }
  .menu.shown {
    opacity: 1;
    transform: none;
  }
  .menu span {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 6px 8px;
    border-radius: 8px;
    font-size: 9px;
  }
  .hit {
    background: #ffffff33;
    transition: background-color 0.12s;
  }
  @media (prefers-reduced-motion: reduce) {
    .menu {
      transform: none;
      transition: opacity 0.15s linear;
    }
  }
</style>
