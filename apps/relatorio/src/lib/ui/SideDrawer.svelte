<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';

  let {
    open = $bindable(false),
    title,
    side = 'end',
    wide = false,
    children,
  }: {
    open?: boolean;
    title: string;
    side?: 'start' | 'end';
    wide?: boolean;
    children?: Snippet;
  } = $props();

  const uid = $props.id();
</script>

{#if open}
  <button class="overlay" type="button" aria-label="Fechar {title}" onclick={() => (open = false)}></button>
  <aside data-side={side} data-wide={wide} aria-labelledby={uid}>
    <header>
      <h2 id={uid}>{title}</h2>
      <button type="button" data-primitive aria-label="Fechar" onclick={() => (open = false)}><Icon name="close" /></button>
    </header>
    {#if children}<div class="corpo">{@render children()}</div>{/if}
  </aside>
{/if}

<style>
  @layer primitives {
    .overlay
    {
      position: fixed;
      z-index: var(--z-overlay);
      inset: 0;
      border: 0;
      border-radius: var(--radius-none);
      background: var(--color-canvas);
      opacity: 0.72;
      cursor: pointer;
    }
    aside
    {
      position: fixed;
      z-index: var(--z-drawer);
      top: 0;
      right: 0;
      bottom: 0;
      box-sizing: border-box;
      width: min(440px, 100vw);
      height: 100dvh;
      max-height: 100dvh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      border-left: 1px solid var(--color-line);
      border-radius: var(--radius-none);
      background: var(--color-surface);
      box-shadow: var(--shadow-drawer);
      color: var(--color-ink);
    }
    aside[data-wide='true'] { width: min(1080px, 100vw); }
    header
    {
      display: flex;
      flex-shrink: 0;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-12);
      min-height: var(--space-48);
      padding: 0 var(--space-16);
      border-bottom: 1px solid var(--color-line);
    }
    h2
    {
      min-width: 0;
      overflow: hidden;
      margin: 0;
      font-family: var(--font-display);
      font-size: var(--font-size-md);
      font-weight: 600;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    header button
    {
      display: grid;
      place-items: center;
      width: var(--space-32);
      height: var(--space-32);
      border: 0;
      border-radius: var(--radius-control);
      background: transparent;
      color: var(--color-muted);
      cursor: pointer;
    }
    header button:hover { background: var(--color-hover); color: var(--color-ink); }
    header button:active { opacity: 0.72; }
    aside[data-side='start']
    {
      right: auto;
      left: 0;
      border-left: 0;
      border-right: 1px solid var(--color-line);
    }
    header button:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
    .corpo
    {
      box-sizing: border-box;
      flex: 1 1 auto;
      min-height: 0;
      overflow: hidden auto;
      overscroll-behavior: contain;
      padding: var(--space-16) var(--space-16) var(--space-48);
      font-family: var(--font-ui);
      font-size: var(--font-size-ui);
    }
  }

  /* fora da camada: a margem global de h2 vence as camadas */
  header h2 { margin: 0; }
</style>
