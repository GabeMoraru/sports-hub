<!-- Counts as rows of lamps, each with its exact numbers: what a week has so far, or what is left to use in it. -->
<script lang="ts" module>
  export interface CountRow {
    name: string;
    /** lamps on, and how many there are */
    lit: number;
    lamps: number;
    /** the exact number, in words; its first part stands out */
    done: string;
    rest?: string;
  }
</script>

<script lang="ts">
  let {rows}: {rows: CountRow[]} = $props();
</script>

<dl>
  {#each rows as { name, lit, lamps, done, rest } (name)}
    <dt>{name}</dt>
    <dd class="lamps" aria-hidden="true">
      {#each {length: lamps}, place (place)}<i class={[place < lit && 'lit']}></i>{/each}
    </dd>
    <dd class="numbers"><strong>{done}</strong> {rest}</dd>
  {/each}
</dl>

<style>
  dl {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-2);
    margin: var(--space-2) 0 0;
    font: var(--font-callout);
    color: var(--color-text-muted);
  }
  dt {
    color: var(--color-text);
  }
  dd {
    margin: 0;
  }
  .lamps {
    justify-self: start;
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    min-width: 0;
    padding: 4px 5px;
    border-radius: var(--radius-flap);
    background: var(--color-flap);
    box-shadow: var(--shadow-recess);
  }
  i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--color-lamp-off);
    transition: background-color var(--duration-fast) linear;
  }
  .lit {
    background: var(--color-lamp);
  }
  .numbers {
    text-align: right;
    white-space: nowrap;
  }
  strong {
    font-weight: 700;
    color: var(--color-text);
  }
</style>
