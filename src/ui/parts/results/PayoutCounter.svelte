<!-- The counter the house pays over, on top of the whole screen and out of the finger's way (scenes/payout.ts). Without
     WebGL, the chips stand at its foot as flat stacks. -->
<script lang="ts">
  import {reducedMotion} from '../../../kit/motion.ts';
  import type {SceneContext} from '../../../kit/stage/scene.ts';
  import Stage from '../../../kit/stage/Stage.svelte';
  import {popOut, rise} from '../../../kit/transitions.ts';
  import type {Payout, PayoutValues} from '../../scenes/payout.ts';
  import {createSceneLink} from '../../scenes/sceneLink.ts';
  import ChipStacks from '../ChipStacks.svelte';

  let {
    payout,
    isHurried,
    coveredBottom,
    onready,
  }: {
    payout: Payout | null;
    isHurried: boolean;
    /** px at the foot the button takes */
    coveredBottom: number;
    /** the scene is built: it never is without WebGL */
    onready: () => void;
  } = $props();

  // the scene reads later values through the effect below
  // svelte-ignore state_referenced_locally
  const link = createSceneLink<PayoutValues>({payout, isHurried, coveredBottom});
  const loadScene = async () => {
    const {payoutScene} = await import('../../scenes/payout.ts');
    const build = payoutScene(link);
    return {
      default: async (context: SceneContext) => {
        const built = await build(context);
        onready();
        return built;
      },
    };
  };
  $effect(() => link.update({payout, isHurried, coveredBottom}));
</script>

<div class="payoutCounter">
  <Stage
    scene={loadScene}
    label={payout ? `${payout.chips.toLocaleString('en-US')} chips on the counter` : 'The counter'}
  >
    {#snippet fallback()}
      {#if payout}
        <div
          class="flat"
          style:bottom="{coveredBottom + 8}px"
          in:rise={{y: -60, duration: payout.isStill || reducedMotion.matches ? 0 : 420}}
          out:popOut
        >
          <ChipStacks chips={payout.chips} />
        </div>
      {/if}
    {/snippet}
  </Stage>
</div>

<style>
  .payoutCounter {
    position: absolute;
    inset: 0;
    z-index: 5;
    pointer-events: none;
  }
  .flat {
    position: absolute;
    inset-inline: 0;
    display: grid;
    justify-content: center;
  }
</style>
