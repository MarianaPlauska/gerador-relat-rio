<script lang="ts">
  import '@fontsource/ibm-plex-mono/400.css';
  import '@fontsource/ibm-plex-mono/500.css';
  import '@fontsource/ibm-plex-sans/400.css';
  import '@fontsource/ibm-plex-sans/500.css';
  import '@fontsource/ibm-plex-sans/600.css';
  import '@fontsource/martian-mono/400.css';
  import '@fontsource/martian-mono/500.css';
  import '@fontsource/schibsted-grotesk/500.css';
  import '@fontsource/schibsted-grotesk/600.css';
  import '@fontsource/source-sans-3/400.css';
  import '@fontsource/source-sans-3/600.css';
  import '../app.css';
  import { page } from '$app/state';
  import { segundaDaSemana } from '@supervisao/core';
  import { carregar, exportarJson } from '#lib/armazenamento.ts';
  import FaixaSomenteLeitura from '#lib/FaixaSomenteLeitura.svelte';
  import Rodape from '#lib/Rodape.svelte';
  import AppHeader from '#lib/shell/AppHeader.svelte';
  import StatusBar from '#lib/shell/StatusBar.svelte';
  import { gruposMenu } from '#lib/shell/navigation.ts';
  import { dataCurta, hoje } from '#lib/semana.ts';
  import { onMount } from 'svelte';
  import { sairDaNuvem } from '#lib/nuvem.svelte.ts';
  import { fecharSessao, lerSessao } from '#lib/sessao.ts';

  let { children } = $props();

  // inicia a sincronização da conta em todas as telas (incluindo /retornos e /perfil)
  onMount(() =>
  {
    carregar();
    window.addEventListener('orbis-contexto', ouvirContexto);
    return () => window.removeEventListener('orbis-contexto', ouvirContexto);
  });

  let projetoBarra = $state('');
  let semanaBarra = $state('');

  function lerContexto()
  {
    const dados = carregar();
    projetoBarra = dados.registros.at(-1)?.pasta ?? dados.prefixo ?? 'DEV';
    semanaBarra = segundaDaSemana(hoje());
  }

  $effect(() =>
  {
    page.url.pathname;
    lerContexto();
  });

  function ouvirContexto(evento: Event)
  {
    const detalhe = (evento as CustomEvent<{ projeto?: string; semana?: string }>).detail ?? {};
    if (detalhe.projeto) projetoBarra = detalhe.projeto;
    if (detalhe.semana) semanaBarra = detalhe.semana;
  }

  let escuro = $state(typeof document === 'undefined' || document.documentElement.dataset.tema !== 'claro');
  // telas sem o cabeçalho do app: entrada, relatório recebido por link e as perguntas de início
  const aberta = $derived(page.url.pathname === '/entrar' || page.url.pathname === '/ler' || page.url.pathname === '/comecar' || page.url.pathname === '/brand-lab' || page.url.pathname === '/ui-kit');
  // Só o relatório público mantém o rodapé institucional. No sistema logado,
  // a barra de status é a única base da interface.
  const rodapePublico = $derived(page.url.pathname === '/ler');
  const nome = $derived(page.url.pathname && (lerSessao()?.nome ?? ''));

  function trocarTema()
  {
    escuro = !escuro;
    if (escuro) delete document.documentElement.dataset.tema;
    else document.documentElement.dataset.tema = 'claro';
    try
    {
      localStorage.setItem('orbisos-tema', escuro ? 'escuro' : 'claro');
    }
    catch
    {
      // sem armazenamento: o tema vale só nesta aba
    }
  }

  // recarrega a página: nada da conta que saiu fica na memória da tela
  async function sair()
  {
    if (!(await sairDaNuvem().catch(() => true))) return;
    fecharSessao();
    location.href = '/entrar';
  }
</script>

<div class="pagina" class:com-status={!aberta}>
  {#if !aberta}
    <AppHeader
      grupos={gruposMenu}
      caminho={page.url.pathname}
      {nome}
      {escuro}
      {trocarTema}
      baixarBackup={() => exportarJson(carregar())}
      {sair}
    />
  {/if}

  {#if !aberta}
    <FaixaSomenteLeitura />
  {/if}

  <div class="conteudo">
    {@render children()}
  </div>

  {#if rodapePublico}
    <Rodape linkInicio={false} />
  {/if}

  {#if !aberta}
    <StatusBar
      projeto={projetoBarra || '—'}
      semana="Semana {semanaBarra ? dataCurta(semanaBarra) : '—'}"
    />
  {/if}
</div>

<style>
  .pagina
  {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
  }
  .pagina.com-status
  {
    padding-bottom: var(--status-altura);
  }
  .conteudo
  {
    flex: 1 0 auto;
  }
  .marca, .links, .direita
  {
    position: relative;
  }
  nav
  {
    display: flex;
    align-items: center;
    gap: var(--size-5);
    padding: 0 var(--size-6);
    height: 44px;
    background: var(--s-painel);
    border-bottom: 1px solid var(--l-divisor);
    position: sticky;
    top: 0;
    z-index: 10;
  }
  .marca
  {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-family: var(--fonte-display);
    font-weight: 600;
    font-size: 0.9375rem;
    color: var(--t-1);
    text-decoration: none;
    white-space: nowrap;
  }
  :global(.marca .orbita)
  {
    color: var(--marca);
  }
  .status
  {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 30;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
    height: 32px;
    padding: 0 var(--size-6);
    background: var(--s-painel);
    border-top: 1px solid var(--l-divisor);
    color: var(--t-2);
    font-size: 0.75rem;
  }
  .contexto
  {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .ponto-sep
  {
    width: 3px;
    height: 3px;
    border-radius: 50%;
    background: var(--t-3);
  }
  .contexto b
  {
    color: var(--t-1);
    font-weight: 500;
  }
  .status-direita
  {
    display: flex;
    align-items: center;
    gap: 16px;
    min-width: 0;
  }
  .status-direita a
  {
    color: var(--t-3);
    text-decoration: none;
  }
  .status-direita a:hover
  {
    color: var(--t-1);
  }
  .separador
  {
    width: 1px;
    height: 12px;
    background: var(--l-divisor);
  }
  .links
  {
    display: flex;
    align-items: stretch;
    gap: 4px;
    height: 100%;
    flex: 1;
  }
  .item-topo, .gatilho-nav
  {
    display: flex;
    align-items: center;
    gap: 5px;
    height: 100%;
    font-family: var(--fonte-ui);
    color: var(--t-2);
    background: transparent;
    border: none;
    border-bottom: 2px solid transparent;
    border-radius: 0;
    text-decoration: none;
    padding: 0 var(--size-3);
    font-size: 0.92rem;
    white-space: nowrap;
    transition: color 0.15s;
  }
  .item-topo:hover, .gatilho-nav:hover:not(:disabled)
  {
    color: var(--t-1);
    background: var(--s-hover);
  }
  .item-topo.ativo, .gatilho-nav.ativo
  {
    color: var(--t-1);
    border-bottom-color: var(--marca);
    font-weight: 600;
  }
  .grupo-nav
  {
    position: relative;
    height: 100%;
  }
  .seta
  {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
    opacity: 0.75;
    transition: transform 0.15s;
  }
  .seta.aberta
  {
    transform: rotate(180deg);
    color: var(--t-1);
  }
  .painel-nav
  {
    position: absolute;
    top: 100%;
    left: 0;
    min-width: 260px;
    padding: 6px;
    background: var(--s-elevada);
    border: 1px solid var(--l-divisor);
    border-radius: 0 0 var(--raio) var(--raio);
    box-shadow: var(--sombra);
    display: grid;
    gap: 2px;
    z-index: 40;
    animation: surgir-menu 0.12s var(--curva);
  }
  .subitem-nav
  {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 10px;
    border-radius: var(--raio-pequeno);
    text-decoration: none;
    color: var(--texto);
  }
  .subitem-nav b
  {
    font-family: var(--fonte-ui);
    font-weight: 500;
    font-size: 0.875rem;
  }
  .subitem-nav small
  {
    font-size: 0.76rem;
    color: var(--suave);
    white-space: normal;
  }
  .subitem-nav:hover, .subitem-nav.ativo
  {
    background: var(--marca-clara);
  }
  .subitem-nav.ativo b
  {
    color: var(--t-1);
  }
  .direita
  {
    display: flex;
    align-items: center;
    gap: var(--size-2);
  }
  .tema
  {
    width: 32px;
    height: 32px;
    padding: 0;
    display: grid;
    place-items: center;
    border: none;
    border-radius: var(--raio-controle);
    background: transparent;
    color: var(--t-2);
    overflow: hidden;
  }
  .tema:focus
  {
    outline: none;
  }
  .tema:focus-visible
  {
    outline: 2px solid var(--marca);
    outline-offset: 2px;
  }
  .tema svg
  {
    width: 18px;
    height: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
  }
  .tema:hover:not(:disabled)
  {
    color: var(--t-1);
    background: var(--s-hover);
    border: none;
  }
  /* o gatilho e o menu do Bits UI ficam fora do escopo deste componente */
  :global(.usuario)
  {
    display: flex;
    align-items: center;
    gap: var(--size-2);
    padding: 3px 12px 3px 3px;
    border-radius: var(--raio);
    background: transparent;
    border: 1px solid var(--l-controle);
    color: var(--t-1);
    font-family: var(--fonte-ui);
  }
  :global(.usuario:hover)
  {
    border-color: var(--t-2) !important;
  }
  .inicial
  {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--s-hover);
    color: var(--t-1);
    font-weight: 700;
  }
  :global(.menu-conta)
  {
    z-index: 50;
    min-width: 210px;
    padding: var(--size-2);
    background: var(--superficie);
    border: 1px solid var(--borda-forte);
    border-radius: var(--raio);
    box-shadow: var(--sombra);
    animation: surgir-menu 0.12s var(--curva);
  }
  .menu-titulo
  {
    font-family: var(--fonte-ui);
    font-size: 0.78rem;
    color: var(--suave);
    padding: var(--size-1) var(--size-2) var(--size-2);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .menu-sub
  {
    font-size: 0.7rem;
    opacity: 0.8;
  }
  :global(.menu-item)
  {
    padding: var(--size-2);
    border-radius: var(--raio-pequeno);
    font-size: 0.9rem;
    color: var(--texto);
    outline: none;
    cursor: var(--cursor-clique);
  }
  :global(.menu-item[data-highlighted])
  {
    background: var(--marca-suave);
    color: var(--t-1);
  }
  :global(.menu-item.perigo)
  {
    color: var(--vermelho);
  }
  :global(.menu-separador)
  {
    height: 1px;
    background: var(--borda);
    margin: var(--size-1) 0;
  }
  @keyframes surgir-menu
  {
    from
    {
      opacity: 0;
      transform: translateY(-4px);
    }
  }
  @media (max-width: 700px)
  {
    nav
    {
      padding: 0 var(--size-3);
      gap: var(--size-3);
    }
    .nome-usuario
    {
      display: none;
    }
  }
</style>
