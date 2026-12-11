<script lang="ts">
  import { estaConcluido, somarDias, type CardSnapshot, type Snapshot } from '@supervisao/core';
  import type { Dados, GovernancaSemana, MotivoDesvio } from '#lib/armazenamento.ts';
  import { metaDoMes } from '#lib/governanca.ts';
  import { acharModelo, blocosDoRelatorio, chaveDoRelatorio } from '#lib/modelos.ts';
  import { baixarPdf } from '#lib/pdf.ts';
  import { registrarMemoriaSemana } from '#lib/previsao/memoriaHistorica.ts';
  import { copiar } from '#lib/saidas.ts';
  import { contextoDoRelatorio, dataCurta, periodoDaSemana } from '#lib/semana.ts';
  import { painelExecutivo } from '#lib/textosExecutivo.ts';
  import { Button, DataTable, EmptyState, Icon, Input, MetricCard, SegmentedControl, Select, StatusLozenge } from '#lib/ui/index.ts';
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
  let feedbackFechamento = $state('');
  let resumoCopiado = $state(false);
  let motivoLevar = $state<Record<string, MotivoDesvio>>({});

  const abertasSemana = $derived(cards.filter((c) => !estaConcluido(c)));

  function definirObservacao(valor: string)
  {
    const g = garantirGov();
    if (valor.trim()) g.observacaoFechamento = valor;
    else delete g.observacaoFechamento;
    publicarGov();
    gravarAgora();
  }

  function marcarConcluidaNoFechamento(codigo: string)
  {
    const codUp = codigo.trim().toUpperCase();
    const pastaAlvo = (projeto || dados.prefixo || 'DEV').toUpperCase();
    const indice = foto
      ? dados.fotos.findIndex((f) => f === foto || (f.data === foto.data && (f.pasta ?? dados.prefixo ?? 'DEV').toUpperCase() === pastaAlvo))
      : -1;
    const atualizar = (lista: CardSnapshot[]) => lista.map((c) => (c.codigo.trim().toUpperCase() === codUp
      ? { ...c, situacao: 'concluido' as const, statusCard: 'Concluído', concluidoEm: sexta }
      : c));
    if (indice >= 0)
    {
      const snap = dados.fotos[indice]!;
      dados.fotos = dados.fotos.map((item, i) => (i === indice ? { ...snap, cards: atualizar(snap.cards ?? []) } : item));
    }
    else if (foto)
    {
      dados.fotos = [...dados.fotos, { ...foto, data: sexta, pasta: projeto, cards: atualizar(foto.cards ?? []) }];
    }
    gravarAgora();
    feedbackFechamento = `${codigo} marcada como concluída na semana.`;
  }

  function encerrarESalvarHistorico()
  {
    const g = garantirGov();
    g.revisaoSextaFeita = true;
    publicarGov();
    registrarMemoriaSemana({
      dados: $state.snapshot(dados) as Dados,
      semana,
      projeto,
      cards,
      gov: g,
      evento: 'fechamento',
    });
    gravarAgora();
    feedbackFechamento = 'Semana encerrada e snapshot histórico salvo para calibrar Markov e Monte Carlo.';
  }

  function levarParaProxima(codigo: string)
  {
    const motivo = motivoLevar[codigo] ?? 'bloqueio_externo';
    const g = garantirGov();
    g.fechamento = { ...g.fechamento, [codigo]: { ...g.fechamento?.[codigo], motivo } };
    const proxima = somarDias(semana, 7);
    dados.governancaSemanal ??= {};
    const seguinte = dados.governancaSemanal[proxima] ?? {};
    dados.governancaSemanal[proxima] = {
      ...seguinte,
      prazoAssumido: { ...seguinte.prazoAssumido, [codigo]: somarDias(proxima, 4) },
    };
    publicarGov();
    gravarAgora();
    feedbackFechamento = `${codigo} foi para a semana de ${dataCurta(proxima)}, com o motivo registrado.`;
  }

  async function copiarResumoSemana()
  {
    const linhas = gov.extrato
      ? fechamento.linhas.map((linha) => `- ${linha.codigo}: ${linha.titulo} | estimado ${linha.estimado} | realizado ${linha.realizado} | ${NOMES_NO_PRAZO[linha.noPrazo]}`)
      : [];
    const abertas = abertasSemana.map((item) => `- ${item.codigo}: ${item.titulo || item.assunto || 'Sem título'} (ainda em aberto)`);
    const texto = [
      `Fechamento da semana de ${dataCurta(semana)}`,
      gov.observacaoFechamento?.trim() ? `Lição: ${gov.observacaoFechamento.trim()}` : '',
      ...linhas,
      ...abertas,
    ].filter(Boolean).join('\n');
    await copiar(texto);
    resumoCopiado = true;
    setTimeout(() => (resumoCopiado = false), 2200);
  }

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
      const g = garantirGov();
      g.revisaoSextaFeita = true;
      publicarGov();
      registrarMemoriaSemana({
        dados: $state.snapshot(dados) as Dados,
        semana,
        projeto,
        cards,
        gov: g,
        evento: 'fechamento',
      });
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
    <p class="nota">Encerre entregas pendentes, registre a lição da semana e salve o snapshot histórico para calibrar as previsões.</p>
  </div>
  <div class="acoes-fechar">
    <Button variant="primary" onclick={encerrarESalvarHistorico}>
      Encerrar semana e salvar histórico
    </Button>
    <Button variant="secondary" onclick={copiarResumoSemana}>
      {resumoCopiado ? 'Resumo copiado' : 'Copiar resumo da semana'}
    </Button>
    <Button variant="secondary" loading={emitindo} onclick={exportarFechamento}>
      <Icon name="pdf" />
      Exportar PDF (Fechamento)
    </Button>
  </div>
</header>
{#if erro}<p class="erro">{erro}</p>{/if}
{#if feedbackFechamento}<p class="nota" role="status">{feedbackFechamento}</p>{/if}

<section class="bloco-fechar" aria-label="Encerramento e lições da semana">
  <Input
    label="Lição ou observação de fechamento da semana"
    value={gov.observacaoFechamento ?? ''}
    placeholder="Ex.: Suporte concentrou 35% da semana; limitar WIP em 2 por pessoa na próxima"
    aodigitar={definirObservacao}
  />
  {#if abertasSemana.length}
    <div class="pendentes-fechar">
      <p class="nota"><strong>Ainda em aberto nesta semana ({abertasSemana.length}):</strong> marque como concluída se já foi entregue até sexta.</p>
      <ul class="lista-pendentes">
        {#each abertasSemana as item (item.codigo)}
          <li>
            <span><code>{item.codigo}</code> {item.titulo || item.assunto || 'Sem título'}</span>
            <Select
              label={`Motivo para levar ${item.codigo}`}
              value={motivoLevar[item.codigo] ?? 'bloqueio_externo'}
              options={motivos}
              aomudar={(valor) => (motivoLevar = { ...motivoLevar, [item.codigo]: valor as MotivoDesvio })}
            />
            <Button variant="ghost" size="compact" onclick={() => levarParaProxima(item.codigo)}>Levar para a próxima semana</Button>
            <Button variant="ghost" size="compact" onclick={() => marcarConcluidaNoFechamento(item.codigo)}>Marcar concluída</Button>
          </li>
        {/each}
      </ul>
    </div>
  {/if}
</section>

{#if !gov.extrato}
  <EmptyState title="Sem extrato congelado" text="O fechamento cruza o snapshot da segunda com o CSV da semana. Congele o extrato na aba Planejar." />
{:else if !foto}
  <EmptyState title="Sem CSV nesta semana" text="O extrato de segunda está congelado. Importe o CSV até sexta para cruzar o estimado com o realizado." />
{:else}
  <section class="faixa" aria-label="Metas da semana">
    <MetricCard
      label="Entregas no prazo"
      value={kpis.prazoPct !== undefined ? `${kpis.prazoPct}%` : '-'}
      detail={`Meta do mês vigente: >= ${meta}%. Escala: >= 75% nov · >= 80% dez · >= 85% jan.`}
      progress={kpis.prazoPct}
      tone={tomPrazo}
    />
    <MetricCard
      label="Qualidade do painel"
      value={kpis.qualidadeAparente !== undefined ? `${kpis.qualidadeAparente}%` : '-'}
      detail="Qualidade aparente no CSV da semana."
      progress={kpis.qualidadeAparente}
      tone={kpis.qualidadeAparente === undefined ? 'brand' : kpis.qualidadeAparente >= 95 ? 'success' : 'warning'}
    />
    <MetricCard
      label="Qualidade real"
      value={kpis.qualidadeReal !== undefined ? `${kpis.qualidadeReal}%` : '-'}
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
  .acoes-fechar
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-8);
  }
  .bloco-fechar,
  .pendentes-fechar
  {
    display: grid;
    gap: var(--space-12);
    padding: var(--space-12) 0;
    border-top: 1px solid var(--color-line);
  }
  .pendentes-fechar
  {
    gap: var(--space-8);
    padding: 0;
    border-top: 0;
  }
  .lista-pendentes
  {
    display: grid;
    gap: 0;
    margin: 0;
    padding: 0;
    border-top: 1px solid var(--color-line);
    list-style: none;
  }
  .lista-pendentes li
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-8);
    padding: var(--space-8) 0;
    border-bottom: 1px solid var(--color-line);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .lista-pendentes code
  {
    margin-right: var(--space-8);
    color: var(--color-ink);
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
  }
  @media (width <= 800px)
  {
    .faixa,
    li { grid-template-columns: 1fr; }
  }
</style>
