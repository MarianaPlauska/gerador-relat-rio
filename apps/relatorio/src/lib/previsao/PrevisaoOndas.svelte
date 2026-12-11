<script lang="ts">
  import type { CardSnapshot, LinhaHistorico } from '@supervisao/core';
  import { Input, MetricCard, SegmentedControl } from '#lib/ui/index.ts';
  import type { RegistroMemoriaSemana } from './memoriaHistorica.ts';
  import { montarMotorProbabilistico, type PontoLittle, type RegimeRecesso } from './motorProbabilistico.ts';

  let {
    semana,
    historico,
    cardsAbertos = [],
    memoria = [],
    capacidadeTotal,
    numDevs,
    bufferPct,
    wipMax,
    wipAtualFila,
    excedenteHoras = 0,
    excedenteCards = 0,
  }: {
    semana: string;
    historico: LinhaHistorico[];
    cardsAbertos?: CardSnapshot[];
    memoria?: RegistroMemoriaSemana[];
    capacidadeTotal: number;
    numDevs: number;
    bufferPct: number;
    wipMax: number;
    wipAtualFila: number;
    excedenteHoras?: number;
    excedenteCards?: number;
  } = $props();

  let escopoTexto = $state('10');
  let regimeRecesso = $state<RegimeRecesso>('recesso_24_31');
  let feriadoRj = $state<'sim' | 'nao'>('sim');

  const escopoOnda = $derived.by(() =>
  {
    const n = Number(escopoTexto);
    return Number.isFinite(n) && n >= 1 ? Math.min(60, Math.round(n)) : 10;
  });

  const previsao = $derived(montarMotorProbabilistico({
    semana,
    historico,
    cardsAbertos,
    memoria,
    capacidadeTotal,
    numDevs,
    bufferPct,
    wipMax,
    wipAtualFila,
    excedenteHoras,
    excedenteCards,
    escopoOnda,
    regimeRecesso,
    incluirFeriadoRj: feriadoRj === 'sim',
  }));

  const maxMonteCarlo = $derived(Math.max(
    20,
    escopoOnda + 2,
    ...previsao.cenarios.map((c) => Math.max(c.p50, c.p85, c.p90)),
  ));

  const fmt = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

  const LARGURA_MC = 680;
  const ESQ_MC = 192;
  const DIR_MC = 34;
  const TOPO_MC = 30;
  const ALTURA_GRUPO = 56;
  const BARRA_H = 11;
  const LARGURA_BARRAS = LARGURA_MC - ESQ_MC - DIR_MC;
  const ALTURA_MC = $derived(TOPO_MC + previsao.cenarios.length * ALTURA_GRUPO + 26);
  const xEscala = (valor: number) => ESQ_MC + (Math.min(valor, maxMonteCarlo) / maxMonteCarlo) * LARGURA_BARRAS;
  const xEscopo = $derived(xEscala(escopoOnda));
  const ticksMc = $derived([0, Math.round(maxMonteCarlo * 0.25), Math.round(maxMonteCarlo * 0.5), Math.round(maxMonteCarlo * 0.75), maxMonteCarlo]);

  const LARGURA_LITTLE = 540;
  const ALTURA_LITTLE = 168;
  const BASE_Y = 126;
  const TOPO_Y = 26;
  const ALTURA_UTIL = BASE_Y - TOPO_Y;

  function maxLittle(pontos: PontoLittle[]): number
  {
    return Math.max(10, ...pontos.map((p) => p.cicloDias)) * 1.15;
  }

  const tomMarkov = $derived<'success' | 'warning' | 'danger'>(
    previsao.markov.probAtrasoPct >= 55 ? 'danger' : previsao.markov.probAtrasoPct >= 30 ? 'warning' : 'success',
  );
</script>

<section class="previsao" aria-label="Previsão probabilística local">
  <header class="cabeca">
    <div>
      <h2>Previsão probabilística local</h2>
      <p class="nota">
        Cálculo 100% local (sem IA externa) com 10.000 simulações baseadas na vazão {previsao.baseHistoricaSemanas >= 3 ? `de ${previsao.baseHistoricaSemanas} semanas acumuladas` : 'de referência da equipe'} (~{fmt(previsao.vazaoDiariaSistema)} entrega/d.u.){previsao.memoriaResumo.semanasRegistradas > 0 ? ` · ${previsao.memoriaResumo.semanasRegistradas} ${previsao.memoriaResumo.semanasRegistradas === 1 ? 'semana na memória histórica' : 'semanas na memória histórica'}` : ''}.
      </p>
    </div>
  </header>

  <div class="kpis">
    <MetricCard
      label={`Capacidade planejável (${100 - bufferPct}%)`}
      value={`${fmt(previsao.capacidadePlanejavel)}h / sem`}
      detail={`${fmt(previsao.capacidadeTotal)}h totais · ${previsao.numDevs} pessoas · ${fmt(previsao.margemSuporte)}h margem suporte`}
      tone="brand"
    />
    <MetricCard
      label={`Faixa segura (${previsao.cenarioAtivo.diasUteis} d.u.)`}
      value={`P90: ${previsao.cenarioAtivo.p90} · P85: ${previsao.cenarioAtivo.p85}`}
      detail={`Mediana P50: ${previsao.cenarioAtivo.p50} · ${previsao.chanceEscopoPct}% de chance para ${escopoOnda} itens`}
      tone={previsao.cenarioAtivo.p85 >= escopoOnda ? 'success' : 'warning'}
    />
    <MetricCard
      label="Ciclo médio (Lei de Little)"
      value={`${fmt(previsao.impactoWip.cicloAtualDias)} d.u.`}
      detail={`Fila atual: ${previsao.impactoWip.wipAtual} · Meta (${previsao.impactoWip.wipMeta}): ${fmt(previsao.impactoWip.cicloMetaDias)} d.u.`}
      tone={previsao.impactoWip.wipAtual <= previsao.impactoWip.wipMeta ? 'success' : 'warning'}
    />
    <MetricCard
      label="Risco de atraso (Markov)"
      value={`${previsao.markov.probAtrasoPct}%`}
      detail={`Estouro na semana: ${previsao.markov.probEstouroPct}% · Maior risco: ${previsao.markov.tipoMaiorRisco}`}
      tone={tomMarkov}
    />
  </div>

  <div class="controles">
    <div class="campo-escopo">
      <Input
        label="Escopo (itens)"
        type="number"
        min="1"
        max="60"
        step="1"
        bind:value={escopoTexto}
      />
    </div>
    <div class="controle-grupo">
      <span class="rotulo">Regime de fim de ano</span>
      <SegmentedControl
        label="Regime de fim de ano"
        value={regimeRecesso}
        options={[
          { id: 'recesso_24_31', label: 'Recesso 24-31' },
          { id: 'vesperas_24_31', label: 'Vésperas 24 e 31' },
          { id: 'so_natal', label: 'Só feriado 25/12' },
        ]}
        onchange={(v) => (regimeRecesso = v as RegimeRecesso)}
      />
    </div>
    <div class="controle-grupo">
      <span class="rotulo">Feriado local RJ (20/01)</span>
      <SegmentedControl
        label="Feriado local RJ"
        value={feriadoRj}
        options={[
          { id: 'sim', label: 'Com 20/01' },
          { id: 'nao', label: 'Sem feriado local' },
        ]}
        onchange={(v) => (feriadoRj = v as 'sim' | 'nao')}
      />
    </div>
  </div>

  <div class="painel-grafico">
    <div class="topo-bloco">
      <h3>Simulação de Monte Carlo por calendário útil</h3>
      <p class="explicacao">{previsao.explicacao.monteCarlo}</p>
    </div>
    <div class="legenda-mc">
      <span class="legenda-item"><i class="cor-p90"></i>P90 Conservador (90% chance)</span>
      <span class="legenda-item"><i class="cor-p85"></i>P85 Seguro (85% chance)</span>
      <span class="legenda-item"><i class="cor-p50"></i>P50 Mediana (50% chance)</span>
      <span class="legenda-item"><i class="cor-escopo"></i>Escopo ({escopoOnda} itens)</span>
    </div>
    <svg
      class="svg-grafico"
      viewBox={`0 0 ${LARGURA_MC} ${ALTURA_MC}`}
      role="img"
      aria-label="Previsão probabilística Monte Carlo por cenário de calendário útil"
    >
      {#each ticksMc as tick (tick)}
        {@const tx = xEscala(tick)}
        <line class="grade-v" x1={tx} y1={TOPO_MC - 4} x2={tx} y2={ALTURA_MC - 22} />
        <text class="eixo-txt" x={tx} y={ALTURA_MC - 8} text-anchor="middle">{tick}</text>
      {/each}

      {#each previsao.cenarios as c, idx (c.id)}
        {@const yBase = TOPO_MC + idx * ALTURA_GRUPO}
        <text class="rotulo-cenario" class:ativo={c.ativo} x={ESQ_MC - 12} y={yBase + 15} text-anchor="end">{c.rotulo}</text>
        <text class="sub-cenario" x={ESQ_MC - 12} y={yBase + 30} text-anchor="end">{c.subtitulo}</text>

        <rect class="barra-p90" x={ESQ_MC} y={yBase + 4} width={Math.max(2, xEscala(c.p90) - ESQ_MC)} height={BARRA_H} rx="2" />
        <text class="valor-barra" x={xEscala(c.p90) + 6} y={yBase + 13}>{c.p90}</text>

        <rect class="barra-p85" x={ESQ_MC} y={yBase + 18} width={Math.max(2, xEscala(c.p85) - ESQ_MC)} height={BARRA_H} rx="2" />
        <text class="valor-barra" x={xEscala(c.p85) + 6} y={yBase + 27}>{c.p85}</text>

        <rect class="barra-p50" x={ESQ_MC} y={yBase + 32} width={Math.max(2, xEscala(c.p50) - ESQ_MC)} height={BARRA_H} rx="2" />
        <text class="valor-barra" x={xEscala(c.p50) + 6} y={yBase + 41}>{c.p50}</text>
      {/each}

      <line class="linha-escopo" x1={xEscopo} y1={TOPO_MC - 8} x2={xEscopo} y2={ALTURA_MC - 22} />
      <text class="rotulo-escopo" x={xEscopo} y={TOPO_MC - 13} text-anchor="middle">Escopo ({escopoOnda})</text>
    </svg>
  </div>

  <div class="painel-grafico">
    <div class="topo-bloco">
      <h3>Impacto do trabalho em paralelo (Lei de Little)</h3>
      <p class="explicacao">{previsao.explicacao.leiDeLittle}</p>
    </div>
    <div class="grade-little">
      {#each [
        { titulo: `Evoluções do sistema (~${fmt(previsao.vazaoDiariaSistema)} item/d.u.)`, pontos: previsao.littleSistema },
        { titulo: `Fila total com suporte (~${fmt(previsao.vazaoDiariaTotal)} itens/d.u.)`, pontos: previsao.littleTotal },
      ] as painel (painel.titulo)}
        {@const maxVal = maxLittle(painel.pontos)}
        {@const passoX = (LARGURA_LITTLE - 48) / Math.max(1, painel.pontos.length)}
        <div class="painel-grafico">
          <div class="topo-little">
            <h4>{painel.titulo}</h4>
            <span>Dias úteis por entrega</span>
          </div>
          <svg
            class="svg-grafico"
            viewBox={`0 0 ${LARGURA_LITTLE} ${ALTURA_LITTLE}`}
            role="img"
            aria-label={`Impacto do WIP no tempo médio de ciclo para ${painel.titulo}`}
          >
            <line class="grade-h" x1="24" y1={BASE_Y} x2={LARGURA_LITTLE - 24} y2={BASE_Y} />
            {#each painel.pontos as ponto, idx (ponto.id)}
              {@const cx = 24 + passoX * idx + passoX / 2}
              {@const bw = Math.min(54, passoX * 0.56)}
              {@const bh = Math.max(4, (ponto.cicloDias / maxVal) * ALTURA_UTIL)}
              {@const by = BASE_Y - bh}
              <rect
                class="barra-little"
                data-destaque={ponto.destaque}
                x={cx - bw / 2}
                y={by}
                width={bw}
                height={bh}
                rx="3"
              />
              <text class="valor-little" data-destaque={ponto.destaque} x={cx} y={by - 6} text-anchor="middle">
                {fmt(ponto.cicloDias)}d
              </text>
              <text class="rotulo-little" x={cx} y={BASE_Y + 15} text-anchor="middle">{ponto.rotulo}</text>
              <text class="sub-little" data-destaque={ponto.destaque} x={cx} y={BASE_Y + 29} text-anchor="middle">
                {ponto.subtitulo}
              </text>
            {/each}
          </svg>
        </div>
      {/each}
    </div>
  </div>

  <div class="painel-grafico bloco-markov">
    <div class="topo-bloco">
      <h3>Probabilidade de atraso por tipo (Cadeia de Markov)</h3>
      <p class="explicacao">{previsao.explicacao.cadeiaMarkov}</p>
    </div>
    <div class="grade-markov">
      {#each previsao.markov.porTipo as item (item.tipo)}
        <div class="linha-markov">
          <div class="rotulo-markov">
            <strong>{item.label}</strong>
            <span>{item.quantidade} {item.quantidade === 1 ? 'aberta' : 'abertas'}</span>
          </div>
          <div class="trilha-markov" aria-hidden="true">
            <span
              class="preenchimento-markov"
              data-nivel={item.probAtrasoPct >= 55 ? 'alto' : item.probAtrasoPct >= 30 ? 'medio' : 'baixo'}
              style:width={`${item.probAtrasoPct}%`}
            ></span>
          </div>
          <span class="pct-markov">{item.probAtrasoPct}%</span>
        </div>
      {/each}
    </div>
    <p class="nota">
      Transições estimadas: em andamento para atraso ({previsao.markov.transicaoAndamentoParaAtrasoPct}%), excedente para atraso ({previsao.markov.transicaoExcedenteParaAtrasoPct}%) e em risco para bloqueio/estouro ({previsao.markov.transicaoRiscoParaBloqueioPct}%).
    </p>
    {#if previsao.markov.porModulo.length}
      <p class="nota">
        Módulos com maior recorrência de atraso: {previsao.markov.porModulo.map((m) => `${m.modulo} (${m.probAtrasoPct}%)`).join(' · ')}.
      </p>
    {/if}
  </div>
</section>

<style>
  .previsao
  {
    display: grid;
    gap: var(--space-16);
    padding-top: var(--space-16);
    border-top: 1px solid var(--color-line);
  }
  .cabeca h2,
  .topo-bloco h3,
  .topo-little h4
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    font-weight: 600;
  }
  .topo-bloco h3 { font-size: var(--font-size-ui); }
  .topo-little h4 { font-size: var(--font-size-sm); }
  .topo-bloco
  {
    display: grid;
    gap: var(--space-4);
  }
  .nota,
  .explicacao
  {
    margin: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
    line-height: 1.45;
  }
  .cabeca .nota { margin-top: var(--space-4); }
  .explicacao { color: var(--color-ink); }
  .kpis
  {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
    gap: var(--space-12);
  }
  .controles
  {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: var(--space-16);
  }
  .campo-escopo { width: 150px; }
  .controle-grupo
  {
    display: grid;
    gap: var(--space-4);
  }
  .rotulo
  {
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    font-weight: 600;
  }
  .painel-grafico
  {
    display: grid;
    gap: var(--space-8);
  }
  .bloco-markov
  {
    padding-top: var(--space-12);
    border-top: 1px solid var(--color-line);
  }
  .legenda-mc
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-16);
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
  }
  .legenda-item
  {
    display: inline-flex;
    align-items: center;
    gap: var(--space-4);
  }
  .legenda-item i
  {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: var(--radius-xs);
  }
  .cor-p90 { background: var(--color-success); }
  .cor-p85 { background: var(--color-accent); }
  .cor-p50 { background: var(--color-info); }
  .cor-escopo
  {
    height: 2px;
    background: var(--color-danger);
  }
  .svg-grafico
  {
    width: 100%;
    height: auto;
    display: block;
    font-family: var(--font-ui);
  }
  .grade-v,
  .grade-h
  {
    stroke: var(--color-line);
    stroke-width: 1;
  }
  .eixo-txt,
  .sub-cenario,
  .sub-little
  {
    fill: var(--color-muted);
    font-size: var(--font-size-2xs);
  }
  .rotulo-cenario
  {
    fill: var(--color-ink);
    font-size: var(--font-size-2xs);
    font-weight: 500;
  }
  .rotulo-cenario.ativo { font-weight: 700; }
  .barra-p90 { fill: var(--color-success); }
  .barra-p85 { fill: var(--color-accent); }
  .barra-p50 { fill: var(--color-info); opacity: 0.82; }
  .valor-barra,
  .valor-little
  {
    fill: var(--color-ink);
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    font-weight: 600;
  }
  .linha-escopo
  {
    stroke: var(--color-danger);
    stroke-width: 1.5;
    stroke-dasharray: 4 3;
  }
  .rotulo-escopo
  {
    fill: var(--color-danger);
    font-size: var(--font-size-2xs);
    font-weight: 600;
  }
  .grade-little
  {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-16);
  }
  @media (width <= 900px)
  {
    .grade-little { grid-template-columns: 1fr; }
  }
  .topo-little
  {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-8);
  }
  .topo-little span
  {
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
  }
  .barra-little { fill: var(--color-muted); opacity: 0.55; }
  .barra-little[data-destaque='meta'] { fill: var(--color-accent); opacity: 1; }
  .barra-little[data-destaque='atual'] { fill: var(--color-danger); opacity: 0.92; }
  .valor-little[data-destaque='meta'] { fill: var(--color-accent); }
  .valor-little[data-destaque='atual'] { fill: var(--color-danger); }
  .rotulo-little
  {
    fill: var(--color-ink);
    font-size: var(--font-size-2xs);
    font-weight: 600;
  }
  .sub-little[data-destaque='meta'] { fill: var(--color-accent); }
  .sub-little[data-destaque='atual'] { fill: var(--color-danger); }
  .grade-markov
  {
    display: grid;
    gap: var(--space-8);
  }
  .linha-markov
  {
    display: grid;
    grid-template-columns: minmax(110px, 160px) minmax(0, 1fr) 44px;
    align-items: center;
    gap: var(--space-12);
  }
  .rotulo-markov
  {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-8);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
    color: var(--color-ink);
  }
  .rotulo-markov span
  {
    color: var(--color-muted);
    font-size: var(--font-size-xs);
  }
  .trilha-markov
  {
    height: 8px;
    border-radius: var(--radius-control);
    background: var(--color-line);
    overflow: hidden;
  }
  .preenchimento-markov
  {
    display: block;
    height: 100%;
    border-radius: var(--radius-control);
    background: var(--color-success);
  }
  .preenchimento-markov[data-nivel='medio'] { background: var(--color-warn); }
  .preenchimento-markov[data-nivel='alto'] { background: var(--color-danger); }
  .pct-markov
  {
    text-align: right;
    color: var(--color-ink);
    font-family: var(--font-mono);
    font-size: var(--font-size-sm);
    font-weight: 600;
  }
</style>
