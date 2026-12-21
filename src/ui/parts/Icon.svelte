<script lang="ts">
  import {ICON_PATHS, type IconName} from './icons.ts';

  let {name, filled = false}: {name: IconName; filled?: boolean} = $props();
</script>

<svg class={['icon', filled && 'filled']} viewBox="0 0 24 24" aria-hidden="true"><path d={ICON_PATHS[name]} /></svg>

<style>
  .icon {
    width: 22px;
    height: 22px;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
    transition: fill var(--duration-fast) var(--ease-out);
  }
  .filled {
    fill: currentColor;
  }
</style>
