<script lang="ts">
  import type { Snippet } from 'svelte';

  let { title, text, children }: { title: string; text: string; children?: Snippet } = $props();
</script>

<div>
  <strong>{title}</strong>
  <p>{text}</p>
  {#if children}<div class="acao">{@render children()}</div>{/if}
</div>

<style>
  @layer primitives {
    div
    {
      display: grid;
      justify-items: start;
      gap: var(--space-8);
      padding: var(--space-24) 0;
    }
    strong
    {
      font-family: var(--font-display);
      font-size: var(--font-size-md);
      font-weight: 600;
      color: var(--color-ink);
    }
    p
    {
      margin: 0;
      max-width: 42rem;
      color: var(--color-muted);
      font-family: var(--font-ui);
      font-size: var(--font-size-ui);
    }
  }
</style>
