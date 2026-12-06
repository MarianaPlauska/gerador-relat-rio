<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    children,
    tone = 'neutral',
    dot = false,
  }: {
    children: Snippet;
    tone?: 'neutral' | 'brand' | 'success' | 'warning' | 'danger';
    dot?: boolean;
  } = $props();
</script>

<span class="badge" data-tone={tone}>
  {#if dot}<i aria-hidden="true"></i>{/if}
  {@render children()}
</span>

<style>
  .badge
  {
    min-height: 22px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 2px 7px;
    border: 1px solid var(--l-divisor);
    border-radius: var(--radius-pill);
    background: var(--s-elevada);
    color: var(--t-2);
    font: 500 0.7rem/1 var(--fonte-ui);
  }
  i
  {
    width: 6px;
    height: 6px;
    border-radius: var(--radius-dot);
    background: var(--t-3);
  }
  [data-tone='brand'] i { background: var(--marca); }
  [data-tone='success'] i { background: var(--ok); }
  [data-tone='warning'] i { background: var(--alerta); }
  [data-tone='danger'] i { background: var(--erro); }
</style>
