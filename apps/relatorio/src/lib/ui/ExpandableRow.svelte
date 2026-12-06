<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';

  let {
    title,
    meta = '',
    open = $bindable(false),
    children,
  }: {
    title: string;
    meta?: string;
    open?: boolean;
    children?: Snippet;
  } = $props();

  const uid = $props.id();
</script>

<div class="linha">
  <button type="button" aria-expanded={open} aria-controls={uid} onclick={() => (open = !open)}>
    <Icon name="chevron" size={16} />
    <span class="titulo">{title}</span>
    {#if meta}<span class="meta">{meta}</span>{/if}
  </button>
  {#if open && children}
    <div id={uid}>{@render children()}</div>
  {/if}
</div>

<style>
  @layer primitives {
    .linha { border-bottom: 1px solid var(--color-line); }
    button
    {
      display: grid;
      grid-template-columns: var(--space-16) minmax(0, 1fr) auto;
      gap: var(--space-8);
      align-items: center;
      width: 100%;
      min-height: var(--space-40);
      padding: var(--space-8) 0;
      border: 0;
      border-radius: var(--radius-none);
      background: transparent;
      color: var(--color-ink);
      font-family: var(--font-ui);
      font-size: var(--font-size-ui);
      text-align: left;
      cursor: pointer;
    }
    button:focus-visible
    {
      outline: 2px solid var(--color-accent);
      outline-offset: 2px;
    }
    .titulo { min-width: 0; }
    .meta
    {
      font-family: var(--font-mono);
      font-size: var(--font-size-2xs);
      font-variant-numeric: tabular-nums;
      color: var(--color-muted);
    }
    div { padding: 0 0 var(--space-12) var(--space-24); color: var(--color-muted); font-size: var(--font-size-sm); }
  }
</style>
