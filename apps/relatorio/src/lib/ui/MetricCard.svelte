<script lang="ts">
  import ProgressBar from './ProgressBar.svelte';

  let {
    label,
    value,
    detail,
    progress,
    tone = 'brand',
    interactive = false,
  }: {
    label: string;
    value: string;
    detail?: string;
    progress?: number;
    tone?: 'brand' | 'success' | 'warning' | 'danger';
    interactive?: boolean;
  } = $props();
</script>

<article class="ui-surface metrica" data-interactive={interactive}>
  <span class="rotulo">{label}</span>
  <strong>{value}</strong>
  {#if progress !== undefined}<ProgressBar value={progress} label={`${label}: ${progress}%`} {tone} />{/if}
  {#if detail}<small>{detail}</small>{/if}
</article>

<style>
  .metrica
  {
    min-width: 0;
    display: grid;
    align-content: start;
    gap: var(--space-8);
    padding: var(--space-16);
    border-color: var(--color-line-strong);
    border-left: var(--size-filete) solid var(--color-accent);
    background: var(--color-kpi);
  }
  .rotulo
  {
    color: var(--t-3);
    font-size: var(--font-size-sm);
  }
  strong
  {
    color: var(--t-1);
    font-family: var(--fonte-display);
    font-size: var(--font-size-lg);
    font-variant-numeric: tabular-nums;
    font-weight: 500;
    letter-spacing: -0.03em;
  }
  small
  {
    color: var(--t-2);
    font-size: var(--font-size-xs);
    line-height: 1.4;
  }
</style>
