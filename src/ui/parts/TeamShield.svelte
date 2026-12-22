<!-- A team's mark in a shield: its logo on a dark holder when there is one, else its abbreviation in its colors.
     Decorative: the team's name stands beside it. `size`: width in px. Never on canary. -->
<script lang="ts" module>
  let inks: [string, string] | undefined;
  /** the two the letters may have, read from the theme once: a board shows dozens of shields */
  const letterInks = () => (inks ??= [cssColor('--color-text'), cssColor('--color-on-accent')]);
</script>

<script lang="ts">
  import {readableOn} from '../../kit/contrast.ts';
  import {cssColor} from '../scenes/colors.ts';
  import type {Team} from '../../model/types.ts';

  let {team, size = 30}: {team: Pick<Team, 'abbreviation' | 'color' | 'alternateColor' | 'logoUrl'>; size?: number} =
    $props();

  let failedUrl = $state('');
  const hasLogo = $derived(!!team.logoUrl && team.logoUrl !== failedUrl);
  const shown = $derived(readableOn(team.color, letterInks()));
  const letterSize = $derived([12, 12, 12, 12, 9.5][team.abbreviation.length] ?? 8);
  const SHIELD = 'M3 0h24a3 3 0 0 1 3 3v17.5q-15 9-30 0V3a3 3 0 0 1 3-3z';
</script>

<svg class={['shield', hasLogo && 'holder']} viewBox="0 0 30 27" style:width="{size}px" aria-hidden="true">
  {#if hasLogo}
    <path class="ground" d={SHIELD} />
    <image href={team.logoUrl} x="5" y="1.5" width="20" height="20" onerror={() => (failedUrl = team.logoUrl)} />
  {:else}
    <path d={SHIELD} fill={shown.ground} />
    <path d="M0 18.2q15 9 30 0v2.6q-15 9-30 0z" fill={team.alternateColor} />
    <text fill={shown.ink} x="15" y="14.6" text-anchor="middle" font-size={letterSize}>
      {team.abbreviation}
    </text>
  {/if}
  <path class="edge" d="M3 .5h24a2.5 2.5 0 0 1 2.5 2.5v17.3q-14.5 8.5-29 0V3A2.5 2.5 0 0 1 3 .5z" />
</svg>

<style>
  .shield {
    flex: none;
    height: auto;
  }
  text {
    font-family: var(--font-family-display);
    font-weight: 800;
    font-stretch: var(--width-poster);
  }
  .ground {
    fill: var(--color-flap);
  }
  .edge {
    fill: none;
    stroke: var(--color-text);
    stroke-opacity: 0.24;
  }
</style>
