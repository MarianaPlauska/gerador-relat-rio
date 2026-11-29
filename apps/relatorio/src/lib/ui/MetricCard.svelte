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
    gap: 8px;
    padding: 16px;
  }
  .rotulo
  {
    color: var(--t-3);
    font-size: 0.75rem;
  }
  strong
  {
    color: var(--t-1);
    font-family: var(--fonte-display);
    font-size: 1.4rem;
    font-variant-numeric: tabular-nums;
    font-weight: 500;
    letter-spacing: -0.03em;
  }
  small
  {
    color: var(--t-2);
    font-size: 0.72rem;
    line-height: 1.4;
  }
</style>
