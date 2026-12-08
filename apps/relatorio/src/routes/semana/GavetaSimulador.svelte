<script lang="ts">
  import type { CardSnapshot, LinhaHistorico, Pessoa } from '@supervisao/core';
  import type { GovernancaSemana } from '#lib/armazenamento.ts';
  import { emAndamento, type CapacidadePessoa, type MapaSle, type WipPessoa } from '#lib/fluxo/motorFluxo.ts';
  import { calcularProbabilidadePdi, type AnaliseExcedente } from '#lib/previsao/analiseTempo.ts';
  import { Button, Input, Select, SideDrawer } from '#lib/ui/index.ts';
  import { horasDaDemanda } from '#lib/visao.ts';
  import { donoDoCard, formatarHoras, numeroDe, pesoPrioridade, prazoCsvDoCard } from './planejarHelpers.ts';

  let {
    open = $bindable(false),
    pessoas,
    abertas,
    cardsExcedentes,
    excedente,
    capacidades,
    wips,
    gov,
    historico,
    sle,
    metaPdi,
    capacidadeTotal,
  }: {
    open?: boolean;
    pessoas: Pessoa[];
    abertas: CardSnapshot[];
    cardsExcedentes: CardSnapshot[];
    excedente: AnaliseExcedente;
    capacidades: CapacidadePessoa[];
    wips: Map<string, WipPessoa>;
    gov: GovernancaSemana;
    historico: LinhaHistorico[];
    sle: MapaSle;
    metaPdi: number;
    capacidadeTotal: number;
  } = $props();

  let simuladorPessoa = $state('');
  let urgenciaSelecionada = $state('__nova__');
  let nomeUrgencia = $state('');
  let horasUrgencia = $state('6');
  let cardsAdiados = $state<string[]>([]);
  let feedbackSimulador = $state('');

  const nome = (id?: string) => pessoas.find((p) => p.id === id)?.nome ?? id ?? 'Sem responsável';

  const opcoesUrgencia = $derived([
    { id: '__nova__', label: 'Nova urgência' },
    ...cardsExcedentes.map((card) => ({ id: card.codigo, label: `${card.codigo} · ${card.titulo || card.assunto || 'Sem título'}` })),
  ]);
  const opcoesPessoa = $derived(pessoas.map((pessoa) => ({ id: pessoa.id, label: pessoa.nome })));
  const cardUrgencia = $derived(cardsExcedentes.find((card) => card.codigo === urgenciaSelecionada));
  const horasSimuladas = $derived(cardUrgencia ? horasDaDemanda(cardUrgencia) : (numeroDe(horasUrgencia) ?? 0));
  const tituloUrgencia = $derived(cardUrgencia?.titulo || cardUrgencia?.assunto || nomeUrgencia.trim() || 'Nova urgência');
  const cargaPessoaAtual = $derived(excedente.porPessoa.find((pessoa) => pessoa.pessoaId === simuladorPessoa));
  const capacidadePessoa = $derived(capacidades.find((pessoa) => pessoa.pessoaId === simuladorPessoa));
  const cargaBasePessoa = $derived((cargaPessoaAtual?.horasPlanejado ?? capacidadePessoa?.planejado ?? 0) + (cargaPessoaAtual?.horasExcedente ?? 0));
  const pessoaRecebeCard = $derived(!!cardUrgencia && donoDoCard(cardUrgencia) !== simuladorPessoa);
  const incrementoCarga = $derived(urgenciaSelecionada === '__nova__' || pessoaRecebeCard ? horasSimuladas : 0);
  const cargaProjetada = $derived(cargaBasePessoa + incrementoCarga);
  const capacidadePlanejavel = $derived(capacidadePessoa?.planejavel ?? 0);
  const horasParaTroca = $derived(Math.max(0, cargaProjetada - capacidadePlanejavel));

  const cardsCandidatosTroca = $derived(abertas
    .filter((card) => donoDoCard(card) === simuladorPessoa && card.codigo !== urgenciaSelecionada && horasDaDemanda(card) > 0)
    .sort((a, b) =>
    {
      const prioridade = pesoPrioridade(b.prioridadeCard) - pesoPrioridade(a.prioridadeCard);
      if (prioridade) return prioridade;
      const prazoA = (gov.prazoAssumido?.[a.codigo] ?? prazoCsvDoCard(a) ?? '9999-99-99').slice(0, 10);
      const prazoB = (gov.prazoAssumido?.[b.codigo] ?? prazoCsvDoCard(b) ?? '9999-99-99').slice(0, 10);
      if (prazoA !== prazoB) return prazoB.localeCompare(prazoA);
      return horasDaDemanda(b) - horasDaDemanda(a);
    }));

  const sugestoesTroca = $derived.by(() =>
  {
    if (!simuladorPessoa || horasParaTroca <= 0) return [] as CardSnapshot[];
    const selecionadas: CardSnapshot[] = [];
    let acumulado = 0;
    for (const card of cardsCandidatosTroca)
    {
      if (acumulado >= horasParaTroca) break;
      selecionadas.push(card);
      acumulado += horasDaDemanda(card);
    }
    return selecionadas;
  });

  const horasAdiadas = $derived(abertas.filter((card) => cardsAdiados.includes(card.codigo)).reduce((total, card) => total + horasDaDemanda(card), 0));
  const cargaLiquida = $derived(Math.max(0, cargaProjetada - horasAdiadas));
  const wipProjetado = $derived((wips.get(simuladorPessoa)?.wip ?? 0)
    + (urgenciaSelecionada === '__nova__' ? 1 : pessoaRecebeCard && cardUrgencia && emAndamento(cardUrgencia) ? 1 : 0)
    - abertas.filter((card) => cardsAdiados.includes(card.codigo) && donoDoCard(card) === simuladorPessoa && emAndamento(card)).length);
  const totalParalelo = $derived(Math.max(0, [...wips.values()].reduce((total, item) => total + item.wip, 0)
    + (urgenciaSelecionada === '__nova__' ? 1 : 0)
    - abertas.filter((card) => cardsAdiados.includes(card.codigo) && emAndamento(card)).length));
  const excedenteProjetado = $derived(Math.max(0, excedente.totalHoras
    + (urgenciaSelecionada === '__nova__' ? horasSimuladas : pessoaRecebeCard ? horasSimuladas : 0)
    - horasAdiadas));

  const pdiProjetado = $derived(calcularProbabilidadePdi(
    historico,
    abertas
      .filter((card) => !cardsAdiados.includes(card.codigo))
      .map((card) => (cardUrgencia?.codigo === card.codigo ? { ...card, responsaveis: simuladorPessoa ? [simuladorPessoa] : [], responsavelEtapaAtual: simuladorPessoa } : card))
      .concat(urgenciaSelecionada === '__nova__' && horasSimuladas > 0
        ? [{ codigo: 'SIM-URGENCIA', sistema: 'Sistema', titulo: tituloUrgencia, responsaveis: simuladorPessoa ? [simuladorPessoa] : [], ...(simuladorPessoa ? { responsavelEtapaAtual: simuladorPessoa } : {}), horasEstimadas: horasSimuladas, origens: ['demandas'] }]
        : []),
    sle,
    metaPdi,
    excedenteProjetado,
    capacidadeTotal,
  ));

  $effect(() =>
  {
    if (open)
    {
      simuladorPessoa = excedente.porPessoa[0]?.pessoaId ?? pessoas[0]?.id ?? '';
      urgenciaSelecionada = '__nova__';
      nomeUrgencia = '';
      horasUrgencia = '6';
      feedbackSimulador = '';
    }
  });

  $effect(() =>
  {
    if (open) cardsAdiados = sugestoesTroca.map((card) => card.codigo);
  });

  function selecionarUrgencia(codigo: string)
  {
    urgenciaSelecionada = codigo;
    const card = cardsExcedentes.find((item) => item.codigo === codigo);
    if (card)
    {
      nomeUrgencia = card.titulo || card.assunto || card.codigo;
      horasUrgencia = String(horasDaDemanda(card));
      if (donoDoCard(card)) simuladorPessoa = donoDoCard(card)!;
    }
    cardsAdiados = [];
    feedbackSimulador = '';
  }

  function alternarAdiar(codigo: string)
  {
    cardsAdiados = cardsAdiados.includes(codigo) ? cardsAdiados.filter((item) => item !== codigo) : [...cardsAdiados, codigo];
    feedbackSimulador = '';
  }

  async function copiarJustificativa()
  {
    const trocas = cardsAdiados.length ? cardsAdiados.join(' e ') : 'nenhum card';
    const justificativa = [
      `Para absorver ${tituloUrgencia} (${formatarHoras(horasSimuladas)}h) com ${nome(simuladorPessoa)} esta semana, precisamos mover ${trocas} para a próxima semana.`,
      `A carga projetada fica em ${formatarHoras(cargaProjetada)}h; após a troca, ${formatarHoras(cargaLiquida)}h de ${formatarHoras(capacidadePlanejavel)}h planejáveis, com ${wipProjetado} card(s) em paralelo.`,
      `A probabilidade estimada do PDI passa para ${pdiProjetado.probabilidadePct}% (${pdiProjetado.resumo}).`,
    ].join('\n');
    try
    {
      await navigator.clipboard.writeText(justificativa);
      feedbackSimulador = 'Justificativa copiada.';
    }
    catch
    {
      feedbackSimulador = 'Não foi possível copiar. Selecione e copie o texto abaixo.';
    }
  }
</script>

<SideDrawer bind:open title="Simular impacto">
  <div class="miolo">
    <p class="nota">Teste a entrada de uma urgência e veja carga, tarefas em paralelo e chance do PDI antes de mudar o plano.</p>
    <Select label="Urgência" value={urgenciaSelecionada} options={opcoesUrgencia} aomudar={selecionarUrgencia} />
    {#if urgenciaSelecionada === '__nova__'}
      <Input label="Nome da urgência" bind:value={nomeUrgencia} placeholder="Ex.: Ajuste crítico de staging" />
      <Input label="Horas estimadas" type="number" min="0" step="0.5" bind:value={horasUrgencia} placeholder="Ex.: 6" />
    {/if}
    <Select
      label="Quem vai absorver"
      value={simuladorPessoa}
      options={opcoesPessoa}
      aomudar={(valor) =>
      {
        simuladorPessoa = valor;
        cardsAdiados = [];
        feedbackSimulador = '';
      }}
    />

    <div class="sim-metricas" aria-live="polite">
      <p><strong>Nova carga</strong><span>{formatarHoras(cargaBasePessoa)}h + {formatarHoras(incrementoCarga)}h = {formatarHoras(cargaProjetada)}h / {formatarHoras(capacidadePessoa?.capacidade ?? 0)}h · planejável {formatarHoras(capacidadePlanejavel)}h{cargaProjetada > capacidadePlanejavel ? ` · estoura em ${formatarHoras(horasParaTroca)}h` : ' · cabe na capacidade'}</span></p>
      <p><strong>Em paralelo</strong><span>{[...wips.values()].reduce((total, item) => total + item.wip, 0)} → {totalParalelo} cards · {nome(simuladorPessoa)}: {wipProjetado}</span></p>
      <p><strong>Probabilidade do PDI</strong><span>{pdiProjetado.probabilidadePct}% · {pdiProjetado.resumo}</span></p>
    </div>

    <section class="sim-trocas" aria-label="Trocas sugeridas">
      <div class="sim-trocas-topo"><h3>Troca sugerida</h3><span>{horasAdiadas ? `${formatarHoras(horasAdiadas)}h adiadas` : `${formatarHoras(horasParaTroca)}h para compensar`}</span></div>
      {#if sugestoesTroca.length}
        <ul class="sim-lista">
          {#each sugestoesTroca as card (card.codigo)}
            <li>
              <code>{card.codigo}</code><span>{card.titulo || card.assunto || 'Sem título'} · {formatarHoras(horasDaDemanda(card))}h</span>
              <Button variant={cardsAdiados.includes(card.codigo) ? 'primary' : 'secondary'} size="compact" onclick={() => alternarAdiar(card.codigo)}>{cardsAdiados.includes(card.codigo) ? 'Adiar' : 'Manter'}</Button>
            </li>
          {/each}
        </ul>
      {:else if horasParaTroca > 0}
        <p class="nota">Não há cards suficientes dessa pessoa para cobrir o excedente estimado.</p>
      {:else}
        <p class="nota">A carga projetada cabe no planejável; nenhuma troca é necessária.</p>
      {/if}
    </section>

    <Button variant="primary" onclick={copiarJustificativa}>Copiar justificativa para a gestão</Button>
    {#if feedbackSimulador}<p class="nota" role="status">{feedbackSimulador}</p>{/if}
    {#if feedbackSimulador.startsWith('Não foi possível')}
      <pre class="texto-justificativa">Para absorver {tituloUrgencia} ({formatarHoras(horasSimuladas)}h) com {nome(simuladorPessoa)} esta semana, precisamos mover {cardsAdiados.length ? cardsAdiados.join(' e ') : 'nenhum card'} para a próxima semana.
A carga projetada fica em {formatarHoras(cargaProjetada)}h; após a troca, {formatarHoras(cargaLiquida)}h de {formatarHoras(capacidadePlanejavel)}h planejáveis, com {wipProjetado} card(s) em paralelo.
A probabilidade estimada do PDI passa para {pdiProjetado.probabilidadePct}% ({pdiProjetado.resumo}).</pre>
    {/if}
  </div>
</SideDrawer>

<style>
  .miolo,
  .sim-metricas,
  .sim-trocas
  {
    display: grid;
    gap: var(--space-12);
  }
  .sim-metricas,
  .sim-trocas { gap: var(--space-8); }
  h3
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-ui);
    font-weight: 600;
  }
  .nota
  {
    margin: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .sim-metricas p
  {
    display: grid;
    gap: var(--space-4);
    margin: 0;
    padding-bottom: var(--space-8);
    border-bottom: 1px solid var(--color-line);
    font-size: var(--font-size-sm);
  }
  .sim-metricas strong { color: var(--color-ink); font-weight: 600; }
  .sim-metricas span { color: var(--color-muted); font-variant-numeric: tabular-nums; }
  .sim-trocas-topo
  {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-8);
  }
  .sim-trocas-topo span { color: var(--color-muted); font-size: var(--font-size-sm); }
  .sim-lista
  {
    display: grid;
    margin: 0;
    padding: 0;
    border-top: 1px solid var(--color-line);
    list-style: none;
  }
  .sim-lista li
  {
    display: grid;
    grid-template-columns: 5rem minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-8);
    padding: var(--space-8) 0;
    border-bottom: 1px solid var(--color-line);
  }
  .sim-lista code { color: var(--color-ink); font-family: var(--font-mono); font-size: var(--font-size-xs); }
  .sim-lista li > span { overflow: hidden; color: var(--color-muted); font-size: var(--font-size-sm); text-overflow: ellipsis; white-space: nowrap; }
  .texto-justificativa
  {
    width: 100%;
    padding: var(--space-8);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    color: var(--color-ink);
    background: var(--color-surface);
    font: inherit;
    white-space: pre-wrap;
  }
  @media (width <= 800px)
  {
    .sim-lista li { grid-template-columns: 4rem minmax(0, 1fr); }
    .sim-lista li > :global(button) { grid-column: 2; justify-self: start; }
  }
</style>
