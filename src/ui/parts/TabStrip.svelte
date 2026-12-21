<!-- A row of tabs with one underline that slides to the open one: leagues, open and settled. `options` are [value, label]
     pairs; five league names fit an SE. -->
<script lang="ts" generics="Value extends string">
  import {animate, DURATION} from '../../kit/motion.ts';

  let {
    label,
    options,
    value,
    onchange,
  }: {
    label: string;
    options: readonly (readonly [Value, string])[];
    value: Value;
    onchange: (value: Value) => void;
  } = $props();

  // the underline belongs to the open tab; it starts from where the last one was
  let lastLeft: number | undefined;
  let lastWidth = 0;
  const slideHere = (underline: HTMLElement) => {
    const {left, width} = underline.getBoundingClientRect();
    if (lastLeft !== undefined && width)
      animate(
        underline,
        [{transform: `translateX(${lastLeft - left}px) scaleX(${lastWidth / width})`}, {transform: 'none'}],
        DURATION.base,
      );
    [lastLeft, lastWidth] = [left, width];
  };
</script>

<div class="tabStrip" role="tablist" aria-label={label}>
  {#each options as [option, name] (option)}
    <button role="tab" aria-selected={option === value} onclick={() => option !== value && onchange(option)}>
      {name}
      {#if option === value}<span class="underline" {@attach slideHere}></span>{/if}
    </button>
  {/each}
</div>

<style>
  .tabStrip {
    display: flex;
    box-shadow: inset 0 -1px 0 var(--color-seam);
  }
  button {
    position: relative;
    flex: 1 1 auto;
    min-width: var(--tap-min);
    min-height: var(--tap-min);
    padding: 0 var(--space-2);
    border: 0;
    background: none;
    font: var(--font-team);
    white-space: nowrap;
    color: var(--color-text-muted);
    transition: color var(--duration-fast) var(--ease-out);
  }
  button[aria-selected='true'],
  button:active {
    color: var(--color-text);
  }
  @media (hover: hover) {
    button:hover {
      color: var(--color-text);
    }
  }
  .underline {
    position: absolute;
    inset: auto var(--space-2) 0;
    height: 3px;
    background: var(--color-text);
    transform-origin: 0 50%;
  }
</style>
