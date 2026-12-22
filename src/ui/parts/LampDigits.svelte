<!-- A number counted in lamps: a live score, chips. `value` null: all off. `figures`: the least room it takes, so it
     doesn't widen as it grows; `pitch`: px from bulb to bulb (7 rows tall; under 2.6 reads badly); `label`: what a
     screen reader says. `countFrom`: starts there and runs up to `value` when it first shows. -->
<script lang="ts">
  import {createLampPanel, lampColumnsFor, lampColumnsOf, lampText, type LampPanel} from './lampPanel.ts';
  import {reducedMotion} from '../../kit/motion.ts';

  let {
    value,
    label,
    figures = 1,
    pitch = 2.6,
    withPlus = false,
    countFrom,
  }: {
    value: number | null;
    label: string;
    figures?: number;
    pitch?: number;
    withPlus?: boolean;
    countFrom?: number;
  } = $props();

  const columnsOf = (number: number | null | undefined) =>
    number == null ? 0 : lampColumnsOf(lampText(number, withPlus));
  const columns = $derived(Math.max(lampColumnsFor(Math.max(1, figures)), columnsOf(value), columnsOf(countFrom)));
  const COUNT_MS = 1150;

  function panel(canvas: HTMLCanvasElement) {
    let made: LampPanel | null = null;
    let shown: number | null | undefined;
    let countFrame = 0;
    $effect(() => {
      made = createLampPanel(canvas, {columns, pitch, withPlus});
      shown = undefined;
      return () => made?.dispose();
    });
    function countUp(from: number, to: number) {
      const startedAt = performance.now();
      const step = (now: number) => {
        const progress = Math.min(1, Math.max(0, (now - startedAt) / COUNT_MS));
        made?.show(Math.round(from + (to - from) * (1 - (1 - progress) ** 3)));
        if (progress < 1) countFrame = requestAnimationFrame(step);
      };
      countFrame = requestAnimationFrame(step);
    }
    $effect(() => {
      void columns;
      cancelAnimationFrame(countFrame);
      if (shown === undefined && countFrom !== undefined && value !== null && !reducedMotion.matches) {
        made?.show(countFrom, {withoutMotion: true});
        countUp(countFrom, value);
      } else made?.show(value, {withoutMotion: shown === undefined});
      shown = value;
      return () => cancelAnimationFrame(countFrame);
    });
  }
</script>

<span class="lamps" role="img" aria-label={label}>
  <canvas style:width="{columns * pitch}px" style:height="{7 * pitch}px" {@attach panel}></canvas>
</span>

<style>
  .lamps {
    flex: none;
    display: block;
  }
</style>
