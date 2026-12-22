<!-- A row of tabs with one underline that slides to the open one: leagues, open and settled. `options` are [value, label]
     pairs; Featured and five league names fit an SE. What the open tab shows is an element with `{...tabPanel(panel, value)}`. One stop
     for the Tab key; the arrows, Home and End move between the tabs and open them. -->
<script lang="ts" module>
  import {arrive, DURATION} from '../../kit/motion.ts';

  /** the attributes of the element a tab strip changes */
  export const tabPanel = (panel: string, value: string) => ({
    id: panel,
    role: 'tabpanel',
    'aria-labelledby': `${panel}-${value}`,
  });

  /** the open tab's neighbors, for a swipe (kit/ui/Screen.svelte `sections`) */
  export function sectionsBeside<Value extends string>(
    panel: string,
    values: readonly Value[],
    value: Value,
    onchange: (value: Value) => void,
  ) {
    const open = values.indexOf(value);
    const turnTo = (index: number) => (values[index] === undefined ? undefined : () => onchange(values[index]));
    return {panel, previous: turnTo(open - 1), next: turnTo(open + 1)};
  }

  /** the tab each screen showed last: a new screen has none */
  const lastIndexes = new WeakMap<Element, number>();
  const settleIn = (panel: HTMLElement) =>
    void arrive(panel, [{opacity: 0, transform: 'translateY(8px)'}, {}], DURATION.base);
  /** Attachment for the panel: it comes in from its tab's side, at its top. The first one on a screen enters as `first`
      says. */
  export const turnIn =
    (index: number, first: (panel: HTMLElement) => void = settleIn) =>
    (panel: HTMLElement) => {
      const screen = panel.closest('[data-screen]')!;
      const last = lastIndexes.get(screen);
      lastIndexes.set(screen, index);
      if (last === undefined) return first(panel);
      if (last === index) return;
      // scrolled down the last one: this one starts under the pinned strip, not halfway
      const head = screen.querySelector('.pinnedHead');
      const hidden = head ? head.getBoundingClientRect().bottom - panel.getBoundingClientRect().top : 0;
      if (hidden > 0) panel.closest('.scroller')!.scrollTop -= hidden;
      arrive(panel, [{opacity: 0, transform: `translateX(${index > last ? 25 : -25}%)`}, {}], DURATION.base);
    };
</script>

<script lang="ts" generics="Value extends string">
  import {animate} from '../../kit/motion.ts';

  let {
    label,
    panel,
    options,
    value,
    onchange,
  }: {
    label: string;
    /** the id of the element that shows the open tab */
    panel: string;
    options: readonly (readonly [Value, string])[];
    value: Value;
    onchange: (value: Value) => void;
  } = $props();

  function moveByKey(event: KeyboardEvent) {
    const open = options.findIndex(([option]) => option === value);
    const last = options.length - 1;
    const to = {
      ArrowRight: open === last ? 0 : open + 1,
      ArrowLeft: open <= 0 ? last : open - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const strip = event.currentTarget as HTMLElement;
    strip.querySelectorAll<HTMLElement>('[role=tab]')[to].focus();
    if (to !== open) onchange(options[to][0]);
  }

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

<div
  class={['tabStrip', options.length > 2 && 'many', options.length > 5 && 'crowded']}
  role="tablist"
  tabindex="-1"
  aria-label={label}
  onkeydown={moveByKey}
>
  {#each options as [option, name] (option)}
    <button
      role="tab"
      id="{panel}-{option}"
      aria-selected={option === value}
      aria-controls={option === value ? panel : undefined}
      tabindex={option === value ? 0 : -1}
      onclick={() => option !== value && onchange(option)}
    >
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
  .many {
    container-type: inline-size;
  }
  .many button {
    font-size: min(0.9375em, 5.2cqi);
  }
  .crowded button {
    padding: 0 var(--space-1);
    font-size: min(0.9375em, 4.2cqi);
  }
  .underline {
    position: absolute;
    inset: auto var(--space-2) 0;
    height: 3px;
    background: var(--color-text);
    transform-origin: 0 50%;
  }
</style>
