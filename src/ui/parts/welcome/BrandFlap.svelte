<!-- The app's mark: the flap from brand/icon.svg, cropped out of its enamel, as wide as its parent. The launch screen
     (brand/splash.html) crops the same file the same way, so the two line up exactly. -->
<script lang="ts">
  import icon from '../../../../brand/icon.svg?url';
</script>

<span class="flap"><img src={icon} alt="" /></span>

<style>
  .flap {
    display: block;
    aspect-ratio: 1;
    overflow: hidden;
    border-radius: 10.8%;
  }
  /* the flap's well is 852 of the icon's 1024, 86 in from the edge */
  img {
    width: 120.19%;
    max-width: none;
    margin: -10.09% 0 0 -10.09%;
  }
</style>
