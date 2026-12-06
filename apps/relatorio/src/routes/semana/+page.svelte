<script lang="ts">
  import { agoraLocal, segundaDaSemana, somarDias } from '@supervisao/core';
  import { carregar, salvar, salvarAgora, type Dados, type GovernancaSemana } from '#lib/armazenamento.ts';
  import { historicoDasSemanas } from '#lib/governanca.ts';
  import { configDe, slePorTipo } from '#lib/fluxo/motorFluxo.ts';
  import AbaFechar from '#lib/fluxo/AbaFechar.svelte';
  import AbaPlanejar from '#lib/fluxo/AbaPlanejar.svelte';
  import AbaRadar from '#lib/fluxo/AbaRadar.svelte';
  import BarraPdi from '#lib/fluxo/BarraPdi.svelte';
  import { dataCurta, semanasDisponiveis } from '#lib/semana.ts';
  import Tabs from '#lib/ui/Tabs.svelte';
  import { fotosDoProjeto, leituraParaPlanejar } from '#lib/visao.ts';

  let dados = $state<Dados>(carregar());
  $effect(() => salvar($state.snapshot(dados)));

  const hoje = agoraLocal().slice(0, 10);
  let semana = $state(segundaDaSemana(hoje));
  let projeto = $state(dados.registros.at(-1)?.pasta ?? dados.prefixo ?? 'DEV');
  const projetos = $derived([...new Set([
    'DEV',
    ...(dados.projetos ?? []),
    dados.prefixo || 'DEV',
    ...dados.registros.map((r) => r.pasta),
    ...dados.fotos.map((f) => f.pasta).filter((p): p is string => !!p),
    ...dados.pessoas.flatMap((p) => p.pastas ?? []),
    projeto,
  ])].filter(Boolean));
  $effect(() =>
  {
    window.dispatchEvent(new CustomEvent('orbis-contexto', { detail: { semana, projeto } }));
  });
  // abre na aba do dia: quarta é radar, sexta é fechamento
  const diaDaSemana = new Date(`${hoje}T12:00:00`).getDay();
  let aba = $state(diaDaSemana === 3 ? 'radar' : diaDaSemana === 5 ? 'fechar' : 'planejar');

  const semanas = $derived([...new Set([somarDias(segundaDaSemana(hoje), 7), ...semanasDisponiveis(dados)])].sort().reverse());
  const sexta = $derived(somarDias(semana, 4));
  const leitura = $derived(leituraParaPlanejar(dados, semana, sexta, projeto));
  const foto = $derived(leitura.foto);
  const cards = $derived(foto?.cards ?? []);
  const config = $derived(configDe(dados.fluxo));
  const sle = $derived(slePorTipo(fotosDoProjeto(dados, projeto, true), config));
  const historico = $derived(historicoDasSemanas(dados, semana, 12));

  function garantirGov(): GovernancaSemana
  {
    dados.governancaSemanal ??= {};
    dados.governancaSemanal[semana] ??= {};
    return dados.governancaSemanal[semana]!;
  }

  const gravarAgora = () => salvarAgora($state.snapshot(dados));
</script>

<main class="semana">
  <header class="topo">
    <div>
      <h1>Semana</h1>
    </div>
    <label>Projeto
      <select class="ui-control" bind:value={projeto}>
        {#each projetos as p (p)}<option value={p}>{p}</option>{/each}
      </select>
    </label>
    <label>Semana de
      <select class="ui-control" bind:value={semana}>
        {#each semanas as s (s)}<option value={s}>{dataCurta(s)} a {dataCurta(somarDias(s, 4))}</option>{/each}
      </select>
    </label>
    <span class="apoio">{leitura.fallback && foto ? `Usando leitura salva em ${dataCurta(foto.data)}` : foto ? `Leitura do painel de ${dataCurta(foto.data)}` : 'Sem leitura do painel até esta sexta. Importe o CSV no Diário do painel.'}</span>
  </header>

  <section class="painel-pdi"><BarraPdi {historico} {semana} /></section>

  <Tabs label="Etapas do ritual" bind:value={aba} items={[
    { id: 'planejar', label: 'Planejar semana (sex/seg)' },
    { id: 'radar', label: 'Radar das 48h (qua)' },
    { id: 'fechar', label: 'Fechar semana (sex)' },
  ]} />

  {#if aba === 'planejar'}
    <AbaPlanejar {dados} {semana} {cards} {sle} {config} {hoje} {garantirGov} {gravarAgora} />
  {:else if aba === 'radar'}
    <AbaRadar {dados} {semana} {cards} {hoje} {garantirGov} {gravarAgora} />
  {:else}
    <AbaFechar {dados} {semana} {cards} {foto} {config} {garantirGov} {gravarAgora} />
  {/if}
</main>

<style>
  main { display: grid; gap: 14px; }
  .semana { max-width:1320px; margin:0 auto; }
  .painel-pdi { padding:12px 0 16px; border-bottom:1px solid var(--l-divisor); }
  .topo { display: flex; flex-wrap: wrap; align-items: end; gap: 12px 20px; }
  .topo > div { flex: 1; min-width: 200px; }
  h1 { margin: 0; }
  .apoio { margin: 0; color: var(--t-3); font-size: 0.78rem; }
  label { display: grid; gap: 4px; color: var(--t-2); font-size: 0.78rem; }
</style>
