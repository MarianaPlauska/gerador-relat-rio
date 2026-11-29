<script lang="ts">
  import OrbitaIcone from '#lib/OrbitaIcone.svelte';
  import AccountMenu from './AccountMenu.svelte';
  import HeaderNavGroup from './HeaderNavGroup.svelte';
  import type { GrupoMenu } from './navigation';

  let {
    grupos,
    caminho,
    nome,
    escuro,
    trocarTema,
    baixarBackup,
    sair,
    abrirPaleta,
  }: {
    grupos: GrupoMenu[];
    caminho: string;
    nome: string;
    escuro: boolean;
    trocarTema: () => void;
    baixarBackup: () => void;
    sair: () => void | Promise<void>;
    abrirPaleta: () => void;
  } = $props();

  let menuMovel = $state(false);
</script>

<header class="header">
  <a href="/" class="marca"><OrbitaIcone /> <span>OrbisOS</span></a>

  <nav class="desktop" aria-label="Navegação principal">
    <a href="/" class:ativo={caminho === '/'}>Início</a>
    {#each grupos as grupo (grupo.id)}
      <HeaderNavGroup
        {grupo}
        {caminho}
        aoNavegar={() => undefined}
      />
    {/each}
  </nav>

  <div class="direita">
    <button class="busca" type="button" onclick={abrirPaleta} aria-label="Abrir paleta de comandos">
      <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5" /><path d="m12.2 12.2 4 4" /></svg>
      <span>Buscar</span><kbd>Ctrl K</kbd>
    </button>
    <button class="menu-movel" type="button" aria-expanded={menuMovel} aria-label="Abrir navegação" onclick={() => (menuMovel = !menuMovel)}>
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14" /></svg>
    </button>
    <AccountMenu {nome} {escuro} {trocarTema} {baixarBackup} {sair} />
  </div>
</header>

{#if menuMovel}
  <button class="overlay" type="button" aria-label="Fechar navegação" onclick={() => (menuMovel = false)}></button>
  <nav class="movel" aria-label="Navegação principal">
    <a href="/" class:ativo={caminho === '/'} onclick={() => (menuMovel = false)}>Início</a>
    {#each grupos as grupo (grupo.id)}
      <section>
        <span>{grupo.nome}</span>
        {#each grupo.itens as item (item.href)}
          <a href={item.href} class:ativo={caminho === item.href} onclick={() => (menuMovel = false)}>{item.nome}</a>
        {/each}
      </section>
    {/each}
  </nav>
{/if}

<style>
  .header
  {
    position: sticky;
    z-index: 60;
    top: 0;
    height: var(--header-altura);
    display: flex;
    align-items: center;
    gap: 20px;
    padding: 0 var(--size-6);
    border-bottom: 1px solid var(--l-divisor);
    background: color-mix(in srgb, var(--s-painel) 94%, transparent);
    backdrop-filter: blur(10px);
  }
  .marca
  {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    color: var(--t-1);
    font-family: var(--fonte-display);
    font-size: 0.9rem;
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
  }
  .marca :global(.orbita)
  {
    color: var(--marca);
  }
  .desktop
  {
    min-width: 0;
    height: 100%;
    display: flex;
    align-items: stretch;
    gap: 2px;
    flex: 1;
  }
  .desktop > a
  {
    position: relative;
    display: flex;
    align-items: center;
    padding: 0 10px;
    color: var(--t-2);
    font-size: 0.82rem;
    text-decoration: none;
  }
  .desktop > a:hover
  {
    background: var(--s-hover);
    color: var(--t-1);
  }
  .desktop > a.ativo
  {
    color: var(--t-1);
  }
  .desktop > a.ativo::after
  {
    content: '';
    position: absolute;
    right: 10px;
    bottom: 0;
    left: 10px;
    height: 2px;
    background: var(--marca);
  }
  .direita
  {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .busca
  {
    min-height: 32px;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 4px 7px;
    border-color: var(--l-divisor);
    background: var(--s-campo);
    color: var(--t-3);
    font-size: 0.75rem;
  }
  .busca svg, .menu-movel svg
  {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
  }
  kbd
  {
    padding: 1px 4px;
    border: 1px solid var(--l-divisor);
    border-radius: 3px;
    color: var(--t-3);
    font-family: var(--fonte-mono);
    font-size: 0.62rem;
  }
  .menu-movel
  {
    display: none;
    width: 34px;
    height: 34px;
    padding: 0;
    place-items: center;
    border: none;
    background: transparent;
  }
  .overlay
  {
    position: fixed;
    z-index: 54;
    inset: var(--header-altura) 0 var(--status-altura);
    width: auto;
    height: auto;
    border: none;
    border-radius: 0;
    background: rgb(0 0 0 / 48%);
  }
  .movel
  {
    position: fixed;
    z-index: 55;
    top: var(--header-altura);
    right: 0;
    bottom: var(--status-altura);
    width: min(340px, 90vw);
    overflow: auto;
    padding: 12px;
    border-left: 1px solid var(--l-controle);
    background: var(--s-painel);
    box-shadow: var(--sombra-flutuante);
  }
  .movel section
  {
    display: grid;
    gap: 2px;
    padding: 12px 0;
    border-top: 1px solid var(--l-divisor);
  }
  .movel span
  {
    padding: 0 8px 6px;
    color: var(--t-3);
    font-size: 0.7rem;
  }
  .movel a
  {
    padding: 8px;
    border-radius: var(--raio-pequeno);
    color: var(--t-2);
    font-size: 0.85rem;
    text-decoration: none;
  }
  .movel a:hover, .movel a.ativo
  {
    background: var(--s-hover);
    color: var(--t-1);
  }
  .movel a.ativo
  {
    box-shadow: inset 2px 0 var(--marca);
  }
  @media (max-width: 960px)
  {
    .desktop { display: none; }
    .menu-movel { display: grid; }
    .direita { margin-left: auto; }
  }
  @media (max-width: 560px)
  {
    .header { padding: 0 12px; gap: 10px; }
    .busca span, .busca kbd { display: none; }
    .busca { width: 34px; justify-content: center; padding: 0; }
  }
</style>
