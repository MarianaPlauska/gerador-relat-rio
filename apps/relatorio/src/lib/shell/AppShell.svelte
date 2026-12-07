<script lang="ts">
  import type { Snippet } from 'svelte';
  import FaixaSomenteLeitura from '#lib/FaixaSomenteLeitura.svelte';
  import SideDrawer from '#lib/ui/SideDrawer.svelte';
  import AppHeader from './AppHeader.svelte';
  import Sidebar from './Sidebar.svelte';
  import StatusBar from './StatusBar.svelte';

  let {
    children,
    caminho,
    projeto,
    semana,
    opcoesProjeto,
    opcoesSemana,
    projetoTravado,
    nome,
    escuro,
    trocarTema,
    sair,
    definirProjeto,
    definirSemana,
  }: {
    children: Snippet;
    caminho: string;
    projeto: string;
    semana: string;
    opcoesProjeto: { id: string; label: string }[];
    opcoesSemana: { id: string; label: string }[];
    projetoTravado: boolean;
    nome: string;
    escuro: boolean;
    trocarTema: () => void;
    sair: () => void | Promise<void>;
    definirProjeto: (valor: string) => void;
    definirSemana: (valor: string) => void;
  } = $props();

  let movel = $state(false);
  let rail = $state(false);
  let gaveta = $state(false);

  $effect(() =>
  {
    const consulta = window.matchMedia('(max-width: 767px)');
    const aplicar = () =>
    {
      movel = consulta.matches;
      if (!consulta.matches) gaveta = false;
    };
    aplicar();
    consulta.addEventListener('change', aplicar);
    return () => consulta.removeEventListener('change', aplicar);
  });

  $effect(() =>
  {
    try
    {
      rail = localStorage.getItem('orbisos-navegacao') === 'rail';
    }
    catch
    {
      rail = false;
    }
  });

  $effect(() =>
  {
    caminho;
    gaveta = false;
  });

  function alternar()
  {
    if (movel)
    {
      gaveta = !gaveta;
      return;
    }
    rail = !rail;
    try
    {
      localStorage.setItem('orbisos-navegacao', rail ? 'rail' : 'aberta');
    }
    catch
    {
      // a escolha vale só nesta aba
    }
  }

  function atalho(evento: KeyboardEvent)
  {
    if (!(evento.ctrlKey || evento.metaKey) || evento.key.toLowerCase() !== 'b') return;
    const alvo = evento.target;
    if (alvo instanceof HTMLElement)
    {
      const tag = alvo.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || alvo.isContentEditable) return;
    }
    evento.preventDefault();
    alternar();
  }
</script>

<svelte:window onkeydown={atalho} />

<div class="moldura" data-rail={rail && !movel} data-movel={movel}>
  <AppHeader
    {movel}
    gavetaAberta={gaveta}
    {projeto}
    {semana}
    {opcoesProjeto}
    {opcoesSemana}
    {projetoTravado}
    {nome}
    {escuro}
    {trocarTema}
    alternarNav={alternar}
    {sair}
    {definirProjeto}
    {definirSemana}
  />

  {#if !movel}
    <Sidebar {caminho} recolhida={rail} aoAlternar={alternar} />
  {/if}

  <div class="miolo">
    <FaixaSomenteLeitura />
    {@render children()}
  </div>

  <StatusBar {projeto} {semana} />

  <SideDrawer bind:open={gaveta} title="Navegação" side="start">
    <Sidebar {caminho} embutida />
  </SideDrawer>
</div>

<style>
  .moldura
  {
    --shell-col: var(--shell-sidebar);
    min-height: 100vh;
  }
  .moldura[data-rail='true']
  {
    --shell-col: var(--shell-rail);
  }
  .moldura[data-movel='true']
  {
    --shell-col: 0;
  }
  .miolo
  {
    min-height: 100vh;
    padding: var(--header-altura) 0 var(--status-altura) var(--shell-col);
    transition: padding-left var(--motion-fast) var(--motion-ease);
  }
  :global(html:has(.moldura))
  {
    scroll-padding-top: var(--header-altura);
    scroll-padding-bottom: var(--status-altura);
  }
  :global(body:has(.moldura))
  {
    background-color: var(--color-canvas);
    background-image: var(--canvas-textura);
    background-size: var(--space-16) var(--space-16);
  }
</style>
