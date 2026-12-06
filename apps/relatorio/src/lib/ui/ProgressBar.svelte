<script lang="ts">
  let {
    value,
    max = 100,
    label,
    tone = 'brand',
  }: {
    value: number;
    max?: number;
    label: string;
    tone?: 'brand' | 'success' | 'warning' | 'danger';
  } = $props();

  const pct = $derived(Math.max(0, Math.min(100, max ? (value / max) * 100 : 0)));
</script>

<div class="progresso" aria-label={label} role="progressbar" aria-valuenow={value} aria-valuemin="0" aria-valuemax={max}>
  <!-- eslint-disable-next-line svelte/no-inline-styles -- a largura é o valor medido, não um estilo de marca -->
  <span data-tone={tone} style:width={`${pct}%`}></span>
</div>

<style>
  .progresso
  {
    width: 100%;
    height: 6px;
    overflow: hidden;
    border-radius: var(--radius-pill);
    background: var(--s-hover);
  }
  span
  {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--marca);
    transition: width var(--motion-normal) var(--motion-ease);
  }
  [data-tone='success'] { background: var(--ok); }
  [data-tone='warning'] { background: var(--alerta); }
  [data-tone='danger'] { background: var(--erro); }
</style>
