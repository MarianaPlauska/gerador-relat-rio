<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    open = $bindable(false),
    title,
    children,
  }: {
    open?: boolean;
    title: string;
    children: Snippet;
  } = $props();
</script>

{#if open}
  <button class="overlay" type="button" aria-label="Fechar {title}" onclick={() => (open = false)}></button>
  <div class="drawer" role="dialog" aria-modal="true" aria-label={title}>
    <header>
      <h2>{title}</h2>
      <button type="button" class="ui-button fechar" data-variant="ghost" aria-label="Fechar" onclick={() => (open = false)}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
      </button>
    </header>
    <div class="conteudo">
      {@render children()}
    </div>
  </div>
{/if}

<style>
  .overlay
  {
    position: fixed;
    z-index: var(--z-overlay);
    inset: var(--header-altura) 0 var(--status-altura);
    width: auto;
    height: auto;
    padding: 0;
    border: none;
    border-radius: 0;
    background: color-mix(in oklch, var(--color-ink) 48%, transparent);
    backdrop-filter: blur(2px);
  }
  .drawer
  {
    position: fixed;
    z-index: var(--z-drawer);
    top: var(--header-altura);
    right: 0;
    bottom: var(--status-altura);
    width: min(400px, 92vw);
    overflow: auto;
    border-left: 1px solid var(--l-controle);
    background: var(--s-painel);
    box-shadow: var(--sombra-flutuante);
    animation: entrar var(--motion-normal) var(--motion-ease);
  }
  header
  {
    min-height: 52px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 8px 16px;
    border-bottom: 1px solid var(--l-divisor);
  }
  h2
  {
    margin: 0;
    font-family: var(--fonte-display);
    font-size: var(--font-size-md);
  }
  .fechar
  {
    width: 34px;
    min-height: 34px;
    padding: 0;
  }
  svg
  {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
  }
  .conteudo
  {
    padding: 16px;
  }
  @keyframes entrar
  {
    from { transform: translateX(20px); opacity: 0; }
  }
</style>
