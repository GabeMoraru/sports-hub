<!-- A small count in lamps: `lit` of `total` bulbs on. Decorative: the row beside it says the same in words. -->
<script lang="ts">
  let {lit, total}: {lit: number; total: number} = $props();
</script>

<span class="bulbs" aria-hidden="true">
  {#each {length: total}, place (place)}<i class={[place < lit && 'lit']}></i>{/each}
</span>

<style>
  .bulbs {
    display: flex;
    gap: 3px;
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
</style>
