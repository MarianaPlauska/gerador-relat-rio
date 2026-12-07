<script lang="ts">
  let {
    size = 24,
    tone = 'brand',
    title = 'OrbisOS',
  }: {
    size?: 16 | 20 | 24 | 40 | 48;
    tone?: 'brand' | 'mono';
    title?: string;
  } = $props();

  const uid = $props.id();
</script>

<svg
  class="mark"
  data-tone={tone}
  width={size}
  height={size}
  viewBox="0 0 24 24"
  role="img"
  aria-label={title}
>
  <mask id="{uid}-vao">
    <rect width="24" height="24" fill="white" />
    <path d="M12 12 12 0h12V12Z" fill="black" />
  </mask>
  <circle class="arco" cx="12" cy="12" r="7" fill="none" stroke-width="3" mask="url(#{uid}-vao)" />
  <path class="desvio" d="M16 2a7 7 0 0 1 6 8" fill="none" stroke-width="3" />
</svg>

<style>
  @layer primitives {
    .mark
    {
      display: block;
      flex: none;
      overflow: visible;
    }
    .arco,
    .desvio
    {
      stroke: currentColor;
      stroke-linecap: butt;
      stroke-linejoin: miter;
    }
    .mark[data-tone='brand'] .arco { stroke: var(--color-ink); }
    .mark[data-tone='brand'] .desvio { stroke: var(--brand-accent); }
  }
</style>
