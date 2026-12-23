<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    children,
    variant = 'secondary',
    size = 'default',
    type = 'button',
    disabled = false,
    loading = false,
    preview,
    title,
    ariaLabel,
    onclick,
  }: {
    children: Snippet;
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
    size?: 'compact' | 'default';
    type?: 'button' | 'submit' | 'reset';
    disabled?: boolean;
    loading?: boolean;
    preview?: 'hover' | 'active' | 'focus';
    title?: string;
    ariaLabel?: string;
    onclick?: (evento: MouseEvent) => void;
  } = $props();
</script>

<button
  class="ui-button"
  data-primitive
  data-variant={variant}
  data-size={size}
  data-preview={preview}
  data-loading={loading ? 'true' : undefined}
  {type}
  disabled={disabled || loading}
  aria-busy={loading || undefined}
  {title}
  aria-label={ariaLabel}
  {onclick}
>
  {#if loading}
    <svg class="giro" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2a6 6 0 1 1-4.2 1.8" /></svg>
  {/if}
  {@render children()}
</button>

<style>
  @layer primitives {
    button
    {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: var(--space-8);
      height: var(--size-control);
      padding: 0 var(--space-12);
      border: 1px solid var(--color-line-strong);
      border-radius: var(--radius-control);
      background: var(--color-surface);
      color: var(--color-ink);
      font-family: var(--font-ui);
      font-size: var(--font-size-ui);
      font-weight: 600;
      line-height: 1;
      cursor: pointer;
    }
    button[data-size='compact']
    {
      height: var(--space-32);
      padding: 0 var(--space-8);
      font-size: var(--font-size-sm);
    }
    button[data-variant='primary']
    {
      border-color: var(--color-accent);
      background: var(--color-accent);
      color: var(--color-on-accent);
    }
    button[data-variant='ghost']
    {
      border-color: transparent;
      background: transparent;
    }
    button[data-variant='danger']
    {
      border-color: var(--color-danger);
      background: var(--color-danger);
      color: var(--color-on-danger);
    }
    button:hover:not(:disabled),
    button[data-preview='hover']
    {
      background: var(--color-hover);
      border-color: var(--color-ink);
    }
    button[data-variant='ghost']:hover:not(:disabled),
    button[data-variant='ghost'][data-preview='hover']
    {
      background: transparent;
      border-color: transparent;
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    button[data-variant='primary']:hover:not(:disabled),
    button[data-variant='primary'][data-preview='hover']
    {
      background: var(--color-accent-hover);
      border-color: var(--color-accent-hover);
      color: var(--color-on-accent);
    }
    button[data-variant='danger']:hover:not(:disabled),
    button[data-variant='danger'][data-preview='hover']
    {
      background: var(--color-danger-hover);
      border-color: var(--color-danger-hover);
      color: var(--color-on-danger);
    }
    button:active:not(:disabled),
    button[data-preview='active']
    {
      transform: translateY(1px);
    }
    button:focus-visible,
    button[data-preview='focus']
    {
      outline: 2px solid var(--color-accent);
      outline-offset: 2px;
    }
    button:disabled
    {
      color: var(--color-faint);
      background: var(--color-field);
      border-color: var(--color-line);
      cursor: default;
    }
    .giro
    {
      width: var(--space-16);
      height: var(--space-16);
      fill: none;
      stroke: currentColor;
      stroke-width: 1.5px;
      stroke-linecap: round;
      animation: volta var(--motion-normal) linear infinite;
    }
    @media (prefers-reduced-motion: reduce)
    {
      .giro { animation: none; }
    }
    @keyframes volta
    {
      to { transform: rotate(360deg); }
    }
  }
</style>
