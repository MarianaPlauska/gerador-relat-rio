<script lang="ts">
  let { tone = 'neutral', children }: {
    tone?: 'neutral' | 'brand' | 'warn' | 'danger' | 'info';
    children: import('svelte').Snippet;
  } = $props();
</script>

<span data-tone={tone}>{@render children()}</span>

<style>
  @layer primitives {
    span
    {
      display: inline-flex;
      align-items: center;
      min-height: var(--space-24);
      padding: 0 var(--space-8);
      border: 1px solid var(--color-line);
      border-radius: var(--radius-control);
      background: var(--color-surface);
      color: var(--color-muted);
      font-family: var(--font-ui);
      font-size: var(--font-size-xs);
      font-weight: 600;
    }
    span[data-tone='brand'] { color: var(--brand-accent); border-color: var(--brand-accent); }
    span[data-tone='warn'] { color: var(--alerta); border-color: var(--alerta); }
    span[data-tone='danger'] { color: var(--erro); border-color: var(--erro); }
    span[data-tone='info'] { color: var(--info); border-color: var(--info); }
  }
</style>
