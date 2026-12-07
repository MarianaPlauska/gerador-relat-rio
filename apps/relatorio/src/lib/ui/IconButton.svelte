<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    icon,
    label,
    variant = 'secondary',
    size = 'default',
    disabled = false,
    expanded,
    onclick,
  }: {
    icon: Snippet;
    label: string;
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
    size?: 'compact' | 'default';
    disabled?: boolean;
    expanded?: boolean;
    onclick?: (evento: MouseEvent) => void;
  } = $props();
</script>

<button
  type="button"
  class="ui-button icone"
  data-primitive
  data-variant={variant}
  data-size={size}
  aria-label={label}
  aria-expanded={expanded}
  title={label}
  {disabled}
  {onclick}
>
  {@render icon()}
</button>

<style>
  .icone
  {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--size-control);
    height: var(--size-control);
    padding: 0;
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    background: var(--color-surface);
    color: var(--color-ink);
    cursor: pointer;
  }
  .icone[data-size='compact']
  {
    width: var(--space-32);
    height: var(--space-32);
    min-height: var(--space-32);
  }
  .icone[data-variant='ghost']
  {
    border-color: transparent;
    background: transparent;
    color: var(--color-muted);
  }
  .icone:hover:not(:disabled)
  {
    background: var(--color-hover);
    color: var(--color-ink);
  }
  .icone[data-variant='ghost']:hover:not(:disabled)
  {
    border-color: transparent;
  }
  .icone:focus-visible
  {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
  .icone :global(svg)
  {
    width: 17px;
    height: 17px;
  }
</style>
