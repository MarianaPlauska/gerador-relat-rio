<script lang="ts">
  let { texto = '' }: { texto: string } = $props();
</script>

{#if texto}
  <p class="toast-salvo" role="status">{texto}</p>
{/if}

<style>
  .toast-salvo
  {
    position: fixed;
    right: var(--space-16);
    bottom: calc(var(--space-48) + var(--space-8));
    z-index: var(--z-status);
    margin: 0;
    padding: var(--space-8) var(--space-12);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    background: var(--color-canvas);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    pointer-events: none;
  }
</style>
