<script lang="ts">
  import { somarDias, type CardSnapshot, type Snapshot } from '@supervisao/core';
  import type { Dados, GovernancaSemana, MotivoDesvio } from '#lib/armazenamento.ts';
  import { metaDoMes } from '#lib/governanca.ts';
  import { acharModelo, blocosDoRelatorio, chaveDoRelatorio } from '#lib/modelos.ts';
  import { baixarPdf } from '#lib/pdf.ts';
  import { contextoDoRelatorio, periodoDaSemana } from '#lib/semana.ts';
  import { painelExecutivo } from '#lib/textosExecutivo.ts';
  import Button from '#lib/ui/Button.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import DataTable from '#lib/ui/DataTable.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import MetricCard from '#lib/ui/MetricCard.svelte';
  import SegmentedControl from '#lib/ui/SegmentedControl.svelte';
  import Select from '#lib/ui/Select.svelte';
  import StatusLozenge from '#lib/ui/StatusLozenge.svelte';
  import { NOMES_MOTIVO, NOMES_NO_PRAZO, calibracao, fechamentoDaSemana, type ConfigFluxo, type NoPrazo } from '#lib/fluxo/motorFluxo.ts';

  let {
    dados,
    semana,
    projeto,
    cards,
    foto,
    config,
    garantirGov,
    publicarGov,
    gravarAgora,
  }: {
    dados: Dados;
    semana: string;
    projeto: string;
    cards: CardSnapshot[];
    foto: Snapshot | undefined;
    config: ConfigFluxo;
    garantirGov: () => GovernancaSemana;
    publicarGov: () => void;
    gravarAgora: () => void;
  } = $props();

  const gov = $derived<GovernancaSemana>(dados.governancaSemanal?.[semana] ?? {});
  const sexta = $derived(somarDias(semana, 4));
  const meta = $derived(metaDoMes(sexta));
  const qualidadePainel = $derived(foto?.totais.qualidadePct ?? foto?.totais.eficienciaQualidade);
  const fechamento = $derived(fechamentoDaSemana(gov.extrato, cards, gov, sexta, meta, qualidadePainel));
  const kpis = $derived(fechamento.kpis);
  const calibrar = $derived(calibracao(dados.governancaSemanal, semana, config));
  const tomPrazo = $derived(kpis.prazoPct === undefined ? 'brand' : kpis.prazoPct >= kpis.meta ? 'success' : 'danger');
  const tomQualidade = $derived(kpis.qualidadeReal === undefined ? 'brand' : kpis.qualidadeReal >= 95 ? 'success' : 'danger');
  const selo: Record<NoPrazo, 'neutral' | 'brand' | 'danger' | 'info'> = {
    sim: 'brand',
    renegociado: 'info',
    nao: 'danger',
    aberto: 'neutral',
  };
  const colunas = [
    { id: 'codigo', label: 'Card', kind: 'code' as const },
    { id: 'titulo', label: 'Demanda', kind: 'text' as const },
    { id: 'pessoa', label: 'Quem', kind: 'text' as const },
    { id: 'estimado', label: 'Estimado', kind: 'text' as const },
    { id: 'realizado', label: 'Realizado', kind: 'text' as const },
    { id: 'prazo', label: 'No prazo', kind: 'text' as const },
  ];
  const tabela = $derived(fechamento.linhas.map((linha) => ({
    id: linha.codigo,
    deviation: linha.noPrazo === 'nao',
    cells: {
      codigo: linha.codigo,
      titulo: linha.titulo,
      pessoa: linha.responsavel,
      estimado: linha.estimado,
      realizado: linha.realizado,
      prazo: NOMES_NO_PRAZO[linha.noPrazo],
    },
  })));
  const motivos = Object.entries(NOMES_MOTIVO).map(([id, label]) => ({ id, label }));

  let emitindo = $state(false);
  let erro = $state('');

  function anotar(codigo: string, campo: 'voltouPr' | 'motivo', valor: boolean | MotivoDesvio | undefined)
  {
    const g = garantirGov();
    g.fechamento = { ...g.fechamento, [codigo]: { ...g.fechamento?.[codigo], [campo]: valor } };
    publicarGov();
  }

  async function baixarFechamento()
  {
    const instantaneo = $state.snapshot(dados) as Dados;
    const periodo = periodoDaSemana(semana);
    const ctx = contextoDoRelatorio(instantaneo, periodo, projeto);
    const modelo = acharModelo(instantaneo, 'fechamento-sexta');
    const notas = instantaneo.relatorios[chaveDoRelatorio(periodo)] ?? {};
    const resumo = notas.resumo ?? painelExecutivo(instantaneo, ctx, notas.qualidadePct, notas.revisoes).resumoFechamento;
    await baixarPdf({ dados: instantaneo, ctx, notas, resumo, modelo, blocos: blocosDoRelatorio(modelo, notas) });
  }

  async function exportarFechamento()
  {
    emitindo = true;
    erro = '';
    try
    {
      await baixarFechamento();
    }
    catch (falha)
    {
      erro = `Não consegui emitir o PDF: ${String(falha)}`;
    }
    finally
    {
      emitindo = false;
    }
  }

  async function fecharEEmitir()
  {
    emitindo = true;
    erro = '';
    try
    {
      garantirGov().revisaoSextaFeita = true;
      publicarGov();
      gravarAgora();
      await baixarFechamento();
    }
    catch (falha)
    {
      erro = `Não consegui emitir o PDF: ${String(falha)}`;
    }
    finally
    {
      emitindo = false;
    }
  }
</script>

<header class="cabeca">
  <div>
    <h2>Fechamento da semana</h2>
    <p class="nota">PDF com o estimado da segunda e o realizado até sexta.</p>
  </div>
  <Button variant="secondary" loading={emitindo} onclick={exportarFechamento}>
    <Icon name="pdf" />
    Exportar PDF (Fechamento)
  </Button>
</header>
{#if erro}<p class="erro">{erro}</p>{/if}

{#if !gov.extrato}
  <EmptyState title="Sem extrato congelado" text="O fechamento cruza o snapshot da segunda com o CSV da semana. Congele o extrato na aba Planejar." />
{:else if !foto}
  <EmptyState title="Sem CSV nesta semana" text="O extrato de segunda está congelado. Importe o CSV até sexta para cruzar o estimado com o realizado." />
{:else}
  <section class="faixa" aria-label="Metas da semana">
    <MetricCard
      label="Entregas no prazo"
      value={kpis.prazoPct !== undefined ? `${kpis.prazoPct}%` : '—'}
      detail={`Meta do mês vigente: ≥ ${meta}%. Escala: ≥ 75% nov · ≥ 80% dez · ≥ 85% jan.`}
      progress={kpis.prazoPct}
      tone={tomPrazo}
    />
    <MetricCard
      label="Qualidade do painel"
      value={kpis.qualidadeAparente !== undefined ? `${kpis.qualidadeAparente}%` : '—'}
      detail="Qualidade aparente no CSV da semana."
      progress={kpis.qualidadeAparente}
      tone={kpis.qualidadeAparente === undefined ? 'brand' : kpis.qualidadeAparente >= 95 ? 'success' : 'warning'}
    />
    <MetricCard
      label="Qualidade real"
      value={kpis.qualidadeReal !== undefined ? `${kpis.qualidadeReal}%` : '—'}
      detail="Meta ≥ 95%. O toggle Voltou em PR? desconta o retorno."
      progress={kpis.qualidadeReal}
      tone={tomQualidade}
    />
  </section>

  {#if calibrar.length}
    {#each calibrar as item (item.motivo)}
      <p class="nota">{item.recomendacao}</p>
    {/each}
  {/if}

  <header class="cabeca">
    <div>
      <h2>Estimado × realizado</h2>
      <p class="nota">Snapshot de {gov.extrato.em.slice(8, 10)}/{gov.extrato.em.slice(5, 7)} contra o CSV de {foto.data.slice(8, 10)}/{foto.data.slice(5, 7)}.</p>
    </div>
    <Button variant="primary" loading={emitindo} onclick={fecharEEmitir}>Emitir fechamento da semana</Button>
  </header>
  {#if erro}<p class="erro">{erro}</p>{/if}
  <DataTable columns={colunas} rows={tabela} caption="Extrato de segunda contra o CSV de sexta" />

  <h2>Voltou em PR?</h2>
  <ul>
    {#each fechamento.linhas as linha (linha.codigo)}
      <li>
        <span class="codigo">
          {linha.codigo}
          <StatusLozenge tone={selo[linha.noPrazo]}>{NOMES_NO_PRAZO[linha.noPrazo]}</StatusLozenge>
        </span>
        {#if linha.concluido}
          <div class="rito">
            <p>Voltou em PR?</p>
            <SegmentedControl
              label={`Voltou em PR? ${linha.codigo}`}
              value={linha.voltouPr ? 'sim' : 'nao'}
              options={[{ id: 'nao', label: 'Não' }, { id: 'sim', label: 'Sim' }]}
              onchange={(valor) => anotar(linha.codigo, 'voltouPr', valor === 'sim')}
            />
          </div>
        {/if}
        <Select
          label={`Motivo do desvio de ${linha.codigo}`}
          value={linha.motivo ?? ''}
          options={[{ id: '', label: 'Sem desvio' }, ...motivos]}
          aomudar={(valor) => anotar(linha.codigo, 'motivo', (valor || undefined) as MotivoDesvio | undefined)}
        />
      </li>
    {/each}
  </ul>
{/if}

<style>
  .faixa
  {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-12);
  }
  .cabeca,
  .rito
  {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: var(--space-12);
  }
  .cabeca > div { flex: 1; min-width: 16rem; }
  h2
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    font-weight: 600;
  }
  .nota,
  .erro,
  p
  {
    margin: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .erro { color: var(--color-danger); }
  ul
  {
    display: grid;
    gap: var(--space-16);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li
  {
    display: grid;
    grid-template-columns: minmax(8rem, 0.8fr) minmax(0, 1fr) minmax(0, 1.2fr);
    gap: var(--space-12);
    align-items: end;
    padding-bottom: var(--space-12);
    border-bottom: 1px solid var(--color-line);
  }
  .codigo
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-8);
    color: var(--color-ink);
    font-family: var(--font-mono);
    font-size: var(--font-size-sm);
  }
  @media (width <= 800px)
  {
    .faixa,
    li { grid-template-columns: 1fr; }
  }
</style>
