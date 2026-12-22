<!-- The share sheet (View More: tap 2, Add to Home Screen: tap 3) and the Add to Home Screen sheet (Add: tap 4). -->
<script lang="ts">
  import Glyph from './Glyph.svelte';

  let {
    step,
    pressedStep,
    host,
    name,
    shortName,
    icon,
  }: {step: number; pressedStep: number; host: string; name: string; shortName: string; icon: string} = $props();
</script>

<div class={['share', step === 2 && 'peek', step === 3 && 'full']}>
  <div class="shareHead">
    <img src={icon} alt="" /><span><b>{name}</b>{host}</span>
  </div>
  <div class="row">
    {#each ['M', 'D', 'Q', 'A'] as who (who)}<span><i class="person">{who}</i></span>{/each}
  </div>
  <div class="row">
    {#each ['#2c8cf6', '#34c759', '#2f7cf6', '#f2c335'] as color (color)}<span>
        <i class="appTile" style:background={color}></i>
      </span>{/each}
  </div>
  <div class="row actions">
    <span><i><Glyph name="copy" /></i>Copy</span>
    <span><i><Glyph name="bookmark" /></i>Bookmarks</span>
    <span><i><Glyph name="glasses" /></i>Reading List</span>
    <span>
      <i class={['more', pressedStep === 2 && 'hit', step >= 3 && 'open']} data-target="2"><Glyph name="more" /></i>
      {step >= 3 ? 'View Less' : 'View More'}
    </span>
  </div>
  <div class="list">
    <span><Glyph name="bookmark" />Add Bookmark to…</span>
    <span><Glyph name="star" />Add to Favorites</span>
    <span><Glyph name="page" />Find on Page</span>
    <span class={[pressedStep === 3 && 'hit']} data-target="3"><Glyph name="add" />Add to Home Screen</span>
  </div>
</div>

<div class={['add', step === 4 && 'full']}>
  <div class="addHead">
    <span>Cancel</span><b>Add to Home Screen</b><span class={['addButton', pressedStep === 4 && 'hit']} data-target="4">
      Add
    </span>
  </div>
  <div class="addCard">
    <img src={icon} alt="" /><span><b>{shortName}</b>{host}</span>
  </div>
  <div class="addCard toggle">Open as Web App<i></i></div>
</div>

<style>
  .share,
  .add {
    position: absolute;
    left: 4px;
    right: 4px;
    bottom: 4px;
    padding: 10px;
    border-radius: 22px;
    box-shadow: 0 -10px 30px #0008;
    transform: translateY(105%);
    transition: transform var(--duration-slow) var(--ease-sheet);
  }
  .share {
    height: 300px;
    background: #26252e;
  }
  .share.peek {
    transform: translateY(104px);
  }
  .share.full,
  .add.full {
    transform: none;
  }
  .add {
    top: 60px;
    background: #1f1e26;
  }
  .shareHead,
  .addCard {
    display: flex;
    align-items: center;
    gap: 8px;
    color: #b9b9c4;
  }
  .shareHead {
    padding-bottom: 8px;
  }
  img {
    display: block;
    width: 30px;
    border-radius: 22%;
  }
  .addCard img {
    width: 34px;
  }
  .shareHead b,
  .addCard b {
    display: block;
    font-size: 9px;
    color: #f2f2f7;
  }
  .row {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    padding: 6px 0;
    border-top: 1px solid #ffffff14;
    font-size: 7px;
    color: #c9c9d3;
  }
  .row span {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
  }
  .row i {
    width: 28px;
    height: 28px;
    display: grid;
    place-items: center;
    font-style: normal;
  }
  .person {
    border-radius: 50%;
    background: linear-gradient(#a3a6d8, #7c80b8);
    font-size: 12px;
    font-weight: 700;
    color: #fff;
  }
  .appTile {
    border-radius: 7px;
  }
  .actions i {
    border-radius: 50%;
    background: #3a3944;
    color: #eee;
  }
  .more :global(.glyph) {
    transition: rotate var(--duration-base) var(--ease-out);
  }
  .more.open :global(.glyph) {
    rotate: 180deg;
  }
  .list {
    margin-top: 6px;
    padding: 3px;
    display: flex;
    flex-direction: column;
    border-radius: 12px;
    background: #3a3944;
  }
  .list span {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 6px 8px;
    border-radius: 8px;
    font-size: 9px;
  }
  .addHead {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
  }
  .addButton {
    padding: 5px 10px;
    border-radius: 12px;
    background: #0a84ff;
    color: #fff;
    font-weight: 700;
  }
  .addCard {
    margin-bottom: 8px;
    padding: 9px;
    border-radius: 12px;
    background: #2c2b35;
  }
  .toggle {
    justify-content: space-between;
    font-size: 9px;
    color: #f2f2f7;
  }
  .toggle i {
    position: relative;
    width: 26px;
    height: 15px;
    border-radius: 8px;
    background: #34c759;
  }
  .toggle i::after {
    content: '';
    position: absolute;
    top: 1.5px;
    right: 1.5px;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: #fff;
  }
  .hit {
    background: #ffffff33;
    transition: background-color 0.12s;
  }
  .more.hit {
    background: #5d5c69;
  }
  .addButton.hit {
    background: #5aaeff;
  }
  /* reduced motion: the sheets fade in place */
  @media (prefers-reduced-motion: reduce) {
    .share,
    .add {
      opacity: 0;
      transform: none;
      transition: opacity 0.15s linear;
    }
    .share.peek,
    .share.full,
    .add.full {
      opacity: 1;
    }
    .more :global(.glyph) {
      transition: none;
    }
  }
</style>
