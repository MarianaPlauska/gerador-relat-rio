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
  import { segundaDaSemana, somarDias } from '@supervisao/core';
  import { aoSalvar, carregar, salvar, type Dados } from '#lib/armazenamento.ts';
  import { garantirNativas, type DadosOrbis } from '#lib/demandas/crudDemandas.ts';
  import { contarEntrada } from '#lib/demandas/entradaResumo.svelte.ts';
  import { fecharEtapasConcluidas } from '#lib/demandas/etapas.ts';
  import { iniciarMonitorRetornos, sincronizarRetornosComDados } from '#lib/retornosResumo.svelte.ts';
  import { sincronizarLinksVivosEmSegundoPlano } from '#lib/exportacao/linkVivo.ts';
  import AppShell from '#lib/shell/AppShell.svelte';
  import { lembrarContexto, lerContextoBarra, listarProjetos, publicarContexto, type ContextoBarra } from '#lib/shell/contexto.ts';
  import { dataCurta, hoje, semanasDisponiveis } from '#lib/semana.ts';
  import { sairDaNuvem } from '#lib/nuvem.svelte.ts';
  import { fecharSessao, lerSessao } from '#lib/sessao.ts';

  let { children } = $props();

  let dados = $state<Dados | null>(null);
  let projetoBarra = $state('DEV');
  let semanaBarra = $state(segundaDaSemana(hoje()));

  const aberta = $derived(page.url.pathname === '/entrar' || page.url.pathname === '/ler' || page.url.pathname === '/comecar' || page.url.pathname === '/brand-lab' || page.url.pathname === '/ui-kit');
  const nome = $derived(page.url.pathname && (lerSessao()?.nome ?? '').replace(/MPlauska/gi, 'Mariana Coutinho'));
  const projetoTravado = $derived(page.url.pathname === '/painel');

  $effect(() => aoSalvar((salvos) =>
  {
    // importar o AVANT cria foto nova sem os cards do Orbis; eles voltam e a cópia é salva de novo.
    // Demanda concluída em qualquer tela também fecha a etapa que ficou rodando.
    const voltaram = garantirNativas(salvos as DadosOrbis);
    const fechou = fecharEtapasConcluidas(salvos as DadosOrbis);
    if (voltaram || fechou)
    {
      salvar(salvos);
      return;
    }
    sincronizarLinksVivosEmSegundoPlano(salvos);
    sincronizarRetornosComDados(salvos);
    contarEntrada(salvos as DadosOrbis);
  }));
  $effect(() => { if (!aberta) void iniciarMonitorRetornos(); });

  $effect(() =>
  {
    page.url.pathname;
    const lidos = carregar();
    dados = lidos;
    contarEntrada(lidos as DadosOrbis);
  });

  $effect(() =>
  {
    const guardado = lerContextoBarra();
    const carregados = carregar();
    dados = carregados;
    projetoBarra = guardado.projeto ?? carregados.registros.at(-1)?.pasta ?? carregados.prefixo ?? 'DEV';
    semanaBarra = guardado.semana ?? segundaDaSemana(hoje());
    const ouvir = (evento: Event) =>
    {
      const detalhe = (evento as CustomEvent<ContextoBarra>).detail ?? {};
      if (detalhe.projeto) projetoBarra = detalhe.projeto;
      if (detalhe.semana) semanaBarra = detalhe.semana;
      lembrarContexto(detalhe);
      dados = carregar();
    };
    window.addEventListener('orbis-contexto', ouvir);
    return () => window.removeEventListener('orbis-contexto', ouvir);
  });

  const opcoesProjeto = $derived.by(() =>
  {
    const ids = dados ? listarProjetos(dados, projetoBarra || 'DEV') : [projetoBarra || 'DEV'];
    return [...new Set(ids.filter(Boolean))].map((id) => ({ id, label: id }));
  });

  const opcoesSemana = $derived.by(() =>
  {
    const base = dados ? semanasDisponiveis(dados) : [];
    // as próximas semanas entram mesmo vazias: é para lá que o checklist move demandas
    const proximas = [28, 21, 14, 7].map((dias) => somarDias(segundaDaSemana(hoje()), dias));
    const ids = [...new Set([semanaBarra, ...proximas, ...base].filter(Boolean))].sort().reverse();
    return ids.map((id) => ({ id, label: `${dataCurta(id)} a ${dataCurta(somarDias(id, 4))}` }));
  });

  let escuro = $state(typeof document === 'undefined' || document.documentElement.dataset.tema !== 'claro');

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

  function definirProjeto(valor: string)
  {
    if (projetoTravado || !valor || valor === projetoBarra) return;
    projetoBarra = valor;
    publicarContexto({ projeto: valor });
  }

  function definirSemana(valor: string)
  {
    if (!valor || valor === semanaBarra) return;
    semanaBarra = valor;
    publicarContexto({ semana: valor });
  }

  async function sair()
  {
    if (!(await sairDaNuvem().catch(() => true))) return;
    fecharSessao();
    location.href = '/entrar';
  }
</script>

{#if aberta}
  <div class="publica">
    <div class="miolo">
      {@render children()}
    </div>
  </div>
{:else}
  <AppShell
    caminho={page.url.pathname}
    projeto={projetoBarra}
    semana={semanaBarra}
    {opcoesProjeto}
    {opcoesSemana}
    {projetoTravado}
    {nome}
    {escuro}
    {trocarTema}
    {sair}
    {definirProjeto}
    {definirSemana}
  >
    {@render children()}
  </AppShell>
{/if}

<style>
  .publica
  {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
  }
  .miolo
  {
    flex: 1 0 auto;
  }
</style>
