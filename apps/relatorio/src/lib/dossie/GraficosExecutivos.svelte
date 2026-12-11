<script lang="ts">
  import type { ParecerAgente } from './agenteDecisao.ts';

  interface Props
  {
    parecer: ParecerAgente;
  }

  let { parecer }: Props = $props();

  const fmt = (n: number): string => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

  // Geometria SVG Grafico 1 (O que cabe no mes com seguranca)
  const G1_LARGURA = 560;
  const G1_X_BARRA = 178;
  const G1_LARGURA_BARRA = 260;

  const escalaMesMax = $derived(
    Math.max(1, parecer.dezembro.limiteSeguroEntregas, parecer.dezembro.entregasPlanejadas) + 1,
  );
  const larguraSeguro = $derived(
    Math.round((parecer.dezembro.limiteSeguroEntregas / escalaMesMax) * G1_LARGURA_BARRA),
  );
  const larguraPlanejado = $derived(
    Math.round((parecer.dezembro.entregasPlanejadas / escalaMesMax) * G1_LARGURA_BARRA),
  );

  // Geometria SVG Grafico 2 (Equilibrio da equipe)
  const G2_LARGURA = 560;
  const G2_X_BARRA = 148;
  const G2_LARGURA_BARRA = 230;
  const G2_ALTURA_LINHA = 34;

  const escalaEquipeMax = $derived(
    Math.max(
      24,
      ...parecer.equipe.map((p) => Math.max(p.capacidadeSaudavelHoras, p.horasProjetadasAtivas)),
    ) * 1.1,
  );
  const alturaEquipe = $derived(Math.max(96, parecer.equipe.length * G2_ALTURA_LINHA + 24));

  // Geometria SVG Grafico 3 (Efeito fila)
  const G3_LARGURA = 560;
  const G3_X_BARRA = 178;
  const G3_LARGURA_BARRA = 246;

  const escalaFilaMax = $derived(
    Math.max(5, parecer.fila.tempoMedioAtualDias, parecer.fila.tempoMedioFocadoDias) * 1.15,
  );
  const larguraFilaAtual = $derived(
    Math.round((parecer.fila.tempoMedioAtualDias / escalaFilaMax) * G3_LARGURA_BARRA),
  );
  const larguraFilaFocada = $derived(
    Math.round((parecer.fila.tempoMedioFocadoDias / escalaFilaMax) * G3_LARGURA_BARRA),
  );
</script>

<section class="graficos-executivos" aria-label="Indicadores visuais para diretoria">
  <!-- Grafico 1: O que cabe no mes com seguranca -->
  <article class="bloco-grafico">
    <header class="topo-grafico">
      <div>
        <h3 class="titulo-grafico">O que cabe em dezembro com segurança</h3>
        <p class="subtitulo-grafico">
          {parecer.dezembro.diasUteis} dias úteis disponíveis · {parecer.dezembro.chanceCumprimentoPct}% de chance de entrega do plano atual
        </p>
      </div>
      <span
        class="indicador-status"
        class:seguro={parecer.dezembro.nivel === 'seguro'}
        class:atencao={parecer.dezembro.nivel === 'atencao'}
        class:risco={parecer.dezembro.nivel === 'risco_alto'}
      >
        {parecer.dezembro.rotuloNivel}
      </span>
    </header>

    <svg
      class="svg-grafico"
      viewBox={`0 0 ${G1_LARGURA} 92`}
      role="img"
      aria-label={`Dezembro comporta com alta segurança ${parecer.dezembro.limiteSeguroEntregas} entregas e tem ${parecer.dezembro.entregasPlanejadas} planejadas`}
    >
      <!-- Linha guia do teto seguro -->
      <line
        x1={G1_X_BARRA + larguraSeguro}
        y1="8"
        x2={G1_X_BARRA + larguraSeguro}
        y2="82"
        class="linha-guia"
      />

      <!-- Barra 1: Teto seguro -->
      <text x="0" y="29" class="rotulo-eixo">Cabe com alta segurança</text>
      <rect x={G1_X_BARRA} y="14" width={G1_LARGURA_BARRA} height="22" rx="3" class="trilha-barra" />
      <rect x={G1_X_BARRA} y="14" width={Math.max(4, larguraSeguro)} height="22" rx="3" class="barra-ok" />
      <text x={G1_X_BARRA + G1_LARGURA_BARRA + 10} y="29" class="valor-barra">
        {parecer.dezembro.limiteSeguroEntregas} entregas
      </text>

      <!-- Barra 2: Total planejado hoje -->
      <text x="0" y="65" class="rotulo-eixo">Total planejado hoje</text>
      <rect x={G1_X_BARRA} y="50" width={G1_LARGURA_BARRA} height="22" rx="3" class="trilha-barra" />
      <rect
        x={G1_X_BARRA}
        y="50"
        width={Math.max(4, larguraPlanejado)}
        height="22"
        rx="3"
        class:barra-ok={parecer.dezembro.nivel === 'seguro'}
        class:barra-alerta={parecer.dezembro.nivel === 'atencao'}
        class:barra-risco={parecer.dezembro.nivel === 'risco_alto'}
      />
      <text x={G1_X_BARRA + G1_LARGURA_BARRA + 10} y="65" class="valor-barra">
        {parecer.dezembro.entregasPlanejadas} entregas
      </text>
    </svg>

    <p class="nota-grafico">
      {#if parecer.dezembro.excessoEntregas > 0}
        Excesso de {parecer.dezembro.excessoEntregas}
        {parecer.dezembro.excessoEntregas === 1 ? 'entrega acima' : 'entregas acima'} da faixa segura. Em janeiro cabem até
        {parecer.janeiro.limiteSeguroEntregas} entregas nos {parecer.janeiro.diasUteis} dias úteis do mês.
      {:else}
        Plano dentro da faixa segura com folga de {parecer.dezembro.folgaEntregas}
        {parecer.dezembro.folgaEntregas === 1 ? 'entrega' : 'entregas'}. Janeiro comporta até {parecer.janeiro.limiteSeguroEntregas} entregas.
      {/if}
    </p>
  </article>

  <!-- Grafico 2: Equilibrio da equipe -->
  <article class="bloco-grafico">
    <header class="topo-grafico">
      <div>
        <h3 class="titulo-grafico">Equilíbrio da equipe</h3>
        <p class="subtitulo-grafico">Carga prevista frente ao limite saudável semanal de cada pessoa</p>
      </div>
    </header>

    <svg
      class="svg-grafico"
      viewBox={`0 0 ${G2_LARGURA} ${alturaEquipe}`}
      role="img"
      aria-label="Equilíbrio de carga da equipe frente ao limite saudável semanal"
    >
      {#each parecer.equipe as pessoa, idx (pessoa.id)}
        {@const y = 12 + idx * G2_ALTURA_LINHA}
        {@const largCarga = Math.min(G2_LARGURA_BARRA, Math.round((pessoa.horasProjetadasAtivas / escalaEquipeMax) * G2_LARGURA_BARRA))}
        {@const xLimite = G2_X_BARRA + Math.round((pessoa.capacidadeSaudavelHoras / escalaEquipeMax) * G2_LARGURA_BARRA)}

        <text x="0" y={y + 15} class="rotulo-eixo">{pessoa.nome.split(' ')[0]}</text>
        <rect x={G2_X_BARRA} y={y + 2} width={G2_LARGURA_BARRA} height="18" rx="3" class="trilha-barra" />
        <rect
          x={G2_X_BARRA}
          y={y + 2}
          width={Math.max(4, largCarga)}
          height="18"
          rx="3"
          class:barra-ok={pessoa.status === 'com_espaco'}
          class:barra-alerta={pessoa.status === 'no_limite'}
          class:barra-risco={pessoa.status === 'sobrecarregado'}
        />
        <line x1={xLimite} y1={y - 1} x2={xLimite} y2={y + 23} class="linha-guia-forte" />
        <text x={G2_X_BARRA + G2_LARGURA_BARRA + 10} y={y + 15} class="valor-barra">
          {fmt(pessoa.horasProjetadasAtivas)}h / {fmt(pessoa.capacidadeSaudavelHoras)}h · {pessoa.rotuloStatus}
        </text>
      {/each}
    </svg>

    <p class="nota-grafico">
      A linha vertical marca o limite saudável de cada pessoa já descontando a reserva para suporte.
    </p>
  </article>

  <!-- Grafico 3: Efeito de muitas tarefas ao mesmo tempo -->
  <article class="bloco-grafico">
    <header class="topo-grafico">
      <div>
        <h3 class="titulo-grafico">Por que fazer menos coisas ao mesmo tempo entrega mais rápido</h3>
        <p class="subtitulo-grafico">Tempo médio de espera por entrega em dias úteis</p>
      </div>
    </header>

    <svg
      class="svg-grafico"
      viewBox={`0 0 ${G3_LARGURA} 92`}
      role="img"
      aria-label={`Ritmo atual leva em média ${fmt(parecer.fila.tempoMedioAtualDias)} dias úteis por entrega contra ${fmt(parecer.fila.tempoMedioFocadoDias)} dias úteis no ritmo focado`}
    >
      <!-- Barra 1: Ritmo atual -->
      <text x="0" y="29" class="rotulo-eixo">
        Ritmo atual ({parecer.fila.tarefasSimultaneasAtual} frentes)
      </text>
      <rect x={G3_X_BARRA} y="14" width={G3_LARGURA_BARRA} height="22" rx="3" class="trilha-barra" />
      <rect
        x={G3_X_BARRA}
        y="14"
        width={Math.max(4, larguraFilaAtual)}
        height="22"
        rx="3"
        class:barra-ok={parecer.fila.tarefasSimultaneasAtual <= parecer.fila.tarefasSimultaneasRecomendado}
        class:barra-risco={parecer.fila.tarefasSimultaneasAtual > parecer.fila.tarefasSimultaneasRecomendado}
      />
      <text x={G3_X_BARRA + G3_LARGURA_BARRA + 10} y="29" class="valor-barra">
        {fmt(parecer.fila.tempoMedioAtualDias)} dias úteis
      </text>

      <!-- Barra 2: Ritmo focado -->
      <text x="0" y="65" class="rotulo-eixo">
        Ritmo focado ({parecer.fila.tarefasSimultaneasRecomendado} frentes)
      </text>
      <rect x={G3_X_BARRA} y="50" width={G3_LARGURA_BARRA} height="22" rx="3" class="trilha-barra" />
      <rect x={G3_X_BARRA} y="50" width={Math.max(4, larguraFilaFocada)} height="22" rx="3" class="barra-ok" />
      <text x={G3_X_BARRA + G3_LARGURA_BARRA + 10} y="65" class="valor-barra">
        {fmt(parecer.fila.tempoMedioFocadoDias)} dias úteis
      </text>
    </svg>

    <p class="nota-grafico">{parecer.fila.explicacao}</p>
  </article>
</section>

<style>
  .graficos-executivos
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-16);
  }

  .bloco-grafico
  {
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-panel);
    padding: var(--space-16) var(--space-24);
    break-inside: avoid;
    print-color-adjust: exact;
    -webkit-print-color-adjust: exact;
  }

  .topo-grafico
  {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: var(--space-12);
    margin-bottom: var(--space-12);
  }

  .titulo-grafico
  {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    font-weight: 600;
    color: var(--color-ink);
  }

  .subtitulo-grafico
  {
    margin: var(--space-4) 0 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
  }

  .indicador-status
  {
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    font-weight: 700;
    padding: var(--space-4) var(--space-8);
    border-radius: var(--radius-control);
    white-space: nowrap;
  }

  .indicador-status.seguro
  {
    background: var(--ok-fundo);
    color: var(--color-ok);
  }

  .indicador-status.atencao
  {
    background: var(--alerta-fundo);
    color: var(--color-warn);
  }

  .indicador-status.risco
  {
    background: var(--erro-fundo);
    color: var(--color-danger);
  }

  .svg-grafico
  {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }

  .rotulo-eixo
  {
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    font-weight: 500;
    fill: var(--color-ink);
  }

  .valor-barra
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    font-weight: 600;
    fill: var(--color-ink);
    font-variant-numeric: tabular-nums;
  }

  .trilha-barra
  {
    fill: var(--color-field);
    stroke: var(--color-line);
    stroke-width: 1;
  }

  .barra-ok
  {
    fill: var(--color-ok);
  }

  .barra-alerta
  {
    fill: var(--color-warn);
  }

  .barra-risco
  {
    fill: var(--color-danger);
  }

  .linha-guia
  {
    stroke: var(--color-line-strong);
    stroke-width: 1.5;
    stroke-dasharray: 4 3;
  }

  .linha-guia-forte
  {
    stroke: var(--color-ink);
    stroke-width: 1.5;
    stroke-dasharray: 3 2;
  }

  .nota-grafico
  {
    margin: var(--space-8) 0 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
  }
</style>
