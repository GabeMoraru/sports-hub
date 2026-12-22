<!-- A setting that is on or off: its name, what on means, and a switch. The whole row is the control. -->
<script lang="ts">
  let {
    id,
    label,
    note,
    isOn,
    onchange,
  }: {id: string; label: string; note: string; isOn: boolean; onchange: (isOn: boolean) => void} = $props();
</script>

<button class="switchRow" {id} role="switch" aria-checked={isOn} aria-label={label} onclick={() => onchange(!isOn)}>
  <span class="words">
    <span class="label">{label}</span>
    <span class="note">{note}</span>
  </span>
  <span class={['track', isOn && 'on']}><i></i></span>
</button>

<style>
  .switchRow {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
    width: 100%;
    min-height: var(--tap-min);
    padding: 0;
    border: 0;
    background: none;
    text-align: left;
  }
  .words {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .label {
    font: var(--font-headline);
  }
  .note {
    font: var(--font-caption);
    color: var(--color-text-muted);
    text-wrap: pretty;
  }
  .track {
    flex: none;
    width: 52px;
    padding: 3px;
    border-radius: var(--radius-large);
    background: var(--color-flap);
    box-shadow: var(--shadow-recess);
    transition: background-color var(--duration-fast) var(--ease-out);
  }
  i {
    display: block;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    background: var(--color-text-muted);
    transition:
      transform var(--duration-fast) var(--ease-out),
      background-color var(--duration-fast) var(--ease-out);
  }
  .on {
    background: var(--color-text);
  }
  .on i {
    transform: translateX(20px);
    background: var(--color-flap);
  }
  @media (prefers-reduced-motion: reduce) {
    i {
      transition-property: background-color;
    }
  }
</style>
