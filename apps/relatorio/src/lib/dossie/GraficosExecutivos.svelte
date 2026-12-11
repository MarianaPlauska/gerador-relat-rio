<script lang="ts">
  import type { ParecerAgente } from './agenteDecisao.ts';

  interface Props
  {
    parecer: ParecerAgente;
  }

  let { parecer }: Props = $props();

  const fmt = (n: number): string => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

  // Geometria SVG Grafico 1 (Dezembro vs Janeiro: Teto seguro e planejado)
  const G1_LARGURA = 520;
  const G1_X_BARRA = 148;
  const G1_LARGURA_BARRA = 216;

  const escalaDezMax = $derived(
    Math.max(1, parecer.dezembro.limiteSeguroEntregas, parecer.dezembro.entregasPlanejadas) + 1,
  );
  const largDezSeguro = $derived(
    Math.round((parecer.dezembro.limiteSeguroEntregas / escalaDezMax) * G1_LARGURA_BARRA),
  );
  const largDezPlanejado = $derived(
    Math.round((parecer.dezembro.entregasPlanejadas / escalaDezMax) * G1_LARGURA_BARRA),
  );

  const escalaJanMax = $derived(
    Math.max(1, parecer.janeiro.limiteSeguroEntregas, parecer.janeiro.entregasPlanejadas) + 2,
  );
  const largJanSeguro = $derived(
    Math.round((parecer.janeiro.limiteSeguroEntregas / escalaJanMax) * G1_LARGURA_BARRA),
  );
  const largJanPlanejado = $derived(
    Math.round((parecer.janeiro.entregasPlanejadas / escalaJanMax) * G1_LARGURA_BARRA),
  );

  // Geometria SVG Grafico 2 (Equilibrio de carga semanal da equipe)
  const G2_LARGURA = 520;
  const G2_X_BARRA = 104;
  const G2_LARGURA_BARRA = 224;
  const G2_ALTURA_LINHA = 30;

  const escalaEquipeMax = $derived(
    Math.max(
      24,
      ...parecer.equipe.map((p) => Math.max(p.capacidadeSaudavelHoras, p.horasProjetadasAtivas)),
    ) * 1.12,
  );
  const alturaEquipe = $derived(Math.max(88, parecer.equipe.length * G2_ALTURA_LINHA + 14));

  // Geometria SVG Grafico 3 (Paralelismo e espera media na fila)
  const G3_LARGURA = 520;
  const G3_X_BARRA = 152;
  const G3_LARGURA_BARRA = 220;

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

<section class="painel-telemetria" aria-label="Telemetria comparativa de capacidade, equipe e fila">
  <div class="coluna-telemetria coluna-meses">
    <header class="topo-celula">
      <div>
        <h3 class="titulo-celula">Capacidade segura: dezembro x janeiro</h3>
        <p class="subtitulo-celula">
          Dez: {parecer.dezembro.diasUteis} d.u. ({fmt(parecer.dezembro.horasProjetadasPlanejadas)}h / {fmt(parecer.dezembro.capacidadePlanejavelHoras)}h) · Jan: {parecer.janeiro.diasUteis} d.u. ({fmt(parecer.janeiro.horasProjetadasPlanejadas)}h / {fmt(parecer.janeiro.capacidadePlanejavelHoras)}h)
        </p>
      </div>
      <span
        class="sinal-texto"
        class:seguro={parecer.dezembro.nivel === 'seguro'}
        class:atencao={parecer.dezembro.nivel === 'atencao'}
        class:risco={parecer.dezembro.nivel === 'risco_alto'}
      >
        Dez: {parecer.dezembro.chanceCumprimentoPct}% ({parecer.dezembro.rotuloNivel})
      </span>
    </header>

    <svg
      class="svg-grafico"
      data-pdf-svg="capacidade"
      viewBox={`0 0 ${G1_LARGURA} 152`}
      role="img"
      aria-label={`Dezembro tem ${parecer.dezembro.entregasPlanejadas} entregas planejadas para limite seguro de ${parecer.dezembro.limiteSeguroEntregas}; Janeiro tem ${parecer.janeiro.entregasPlanejadas} entregas para limite seguro de ${parecer.janeiro.limiteSeguroEntregas}`}
    >
      <!-- Dezembro -->
      <text x="0" y="13" class="texto-cabecalho">DEZEMBRO ({parecer.dezembro.diasUteis} DIAS ÚTEIS)</text>
      <line
        x1={G1_X_BARRA + largDezSeguro}
        y1="18"
        x2={G1_X_BARRA + largDezSeguro}
        y2="68"
        class="linha-guia"
      />
      <text x="0" y="33" class="rotulo-eixo">Teto seguro</text>
      <rect x={G1_X_BARRA} y="20" width={G1_LARGURA_BARRA} height="18" rx="2" class="trilha-barra" />
      <rect x={G1_X_BARRA} y="20" width={Math.max(4, largDezSeguro)} height="18" rx="2" class="barra-ok" />
      <text x={G1_X_BARRA + G1_LARGURA_BARRA + 10} y="33" class="valor-barra">
        {parecer.dezembro.limiteSeguroEntregas} entregas
      </text>

      <text x="0" y="57" class="rotulo-eixo">Planejado atual</text>
      <rect x={G1_X_BARRA} y="44" width={G1_LARGURA_BARRA} height="18" rx="2" class="trilha-barra" />
      <rect
        x={G1_X_BARRA}
        y="44"
        width={Math.max(4, largDezPlanejado)}
        height="18"
        rx="2"
        class:barra-ok={parecer.dezembro.nivel === 'seguro'}
        class:barra-alerta={parecer.dezembro.nivel === 'atencao'}
        class:barra-risco={parecer.dezembro.nivel === 'risco_alto'}
      />
      <text x={G1_X_BARRA + G1_LARGURA_BARRA + 10} y="57" class="valor-barra">
        {parecer.dezembro.entregasPlanejadas} ({fmt(parecer.dezembro.horasProjetadasPlanejadas)}h)
      </text>

      <line x1="0" y1="78" x2={G1_LARGURA} y2="78" class="divisor-linha" />

      <!-- Janeiro -->
      <text x="0" y="95" class="texto-cabecalho">JANEIRO ({parecer.janeiro.diasUteis} DIAS ÚTEIS)</text>
      <line
        x1={G1_X_BARRA + largJanSeguro}
        y1="100"
        x2={G1_X_BARRA + largJanSeguro}
        y2="148"
        class="linha-guia"
      />
      <text x="0" y="115" class="rotulo-eixo">Teto seguro</text>
      <rect x={G1_X_BARRA} y="102" width={G1_LARGURA_BARRA} height="18" rx="2" class="trilha-barra" />
      <rect x={G1_X_BARRA} y="102" width={Math.max(4, largJanSeguro)} height="18" rx="2" class="barra-ok" />
      <text x={G1_X_BARRA + G1_LARGURA_BARRA + 10} y="115" class="valor-barra">
        {parecer.janeiro.limiteSeguroEntregas} entregas
      </text>

      <text x="0" y="139" class="rotulo-eixo">Planejado atual</text>
      <rect x={G1_X_BARRA} y="126" width={G1_LARGURA_BARRA} height="18" rx="2" class="trilha-barra" />
      <rect
        x={G1_X_BARRA}
        y="126"
        width={Math.max(4, largJanPlanejado)}
        height="18"
        rx="2"
        class="barra-info"
        class:barra-alerta={parecer.janeiro.nivel === 'atencao'}
        class:barra-risco={parecer.janeiro.nivel === 'risco_alto'}
      />
      <text x={G1_X_BARRA + G1_LARGURA_BARRA + 10} y="139" class="valor-barra">
        {parecer.janeiro.entregasPlanejadas} ({fmt(parecer.janeiro.horasProjetadasPlanejadas)}h)
      </text>
    </svg>

    <p class="nota-celula">
      {#if parecer.dezembro.excessoEntregas > 0}
        Dezembro excede o teto seguro em {parecer.dezembro.excessoEntregas}
        {parecer.dezembro.excessoEntregas === 1 ? 'entrega' : 'entregas'}; janeiro tem margem para absorver até {parecer.janeiro.folgaEntregas} adicionais.
      {:else}
        Dezembro dentro do teto seguro (folga de {parecer.dezembro.folgaEntregas}). Janeiro opera a {parecer.janeiro.entregasPlanejadas}/{parecer.janeiro.limiteSeguroEntregas} entregas.
      {/if}
    </p>
  </div>

  <div class="coluna-telemetria coluna-direita">
    <div class="subcelula">
      <header class="topo-celula">
        <div>
          <h3 class="titulo-celula">Carga ativa por pessoa</h3>
          <p class="subtitulo-celula">Horas projetadas frente ao limite saudável semanal (descontada reserva de suporte)</p>
        </div>
      </header>

      <svg
        class="svg-grafico"
        data-pdf-svg="equipe"
        viewBox={`0 0 ${G2_LARGURA} ${alturaEquipe}`}
        role="img"
        aria-label="Equilíbrio de carga semanal por pessoa"
      >
        {#each parecer.equipe as pessoa, idx (pessoa.id)}
          {@const y = 6 + idx * G2_ALTURA_LINHA}
          {@const largCarga = Math.min(G2_LARGURA_BARRA, Math.round((pessoa.horasProjetadasAtivas / escalaEquipeMax) * G2_LARGURA_BARRA))}
          {@const xLimite = G2_X_BARRA + Math.round((pessoa.capacidadeSaudavelHoras / escalaEquipeMax) * G2_LARGURA_BARRA)}

          <text x="0" y={y + 14} class="rotulo-eixo">{pessoa.nome.split(' ')[0]} ({pessoa.itensAtivos})</text>
          <rect x={G2_X_BARRA} y={y + 1} width={G2_LARGURA_BARRA} height="17" rx="2" class="trilha-barra" />
          <rect
            x={G2_X_BARRA}
            y={y + 1}
            width={Math.max(4, largCarga)}
            height="17"
            rx="2"
            class:barra-ok={pessoa.status === 'com_espaco'}
            class:barra-alerta={pessoa.status === 'no_limite'}
            class:barra-risco={pessoa.status === 'sobrecarregado'}
          />
          <line x1={xLimite} y1={y - 2} x2={xLimite} y2={y + 21} class="linha-guia-forte" />
          <text x={G2_X_BARRA + G2_LARGURA_BARRA + 10} y={y + 14} class="valor-barra">
            {fmt(pessoa.horasProjetadasAtivas)}h / {fmt(pessoa.capacidadeSaudavelHoras)}h · {pessoa.percentualUso}%
          </text>
        {/each}
      </svg>
    </div>

    <div class="subcelula subcelula-fila">
      <header class="topo-celula">
        <div>
          <h3 class="titulo-celula">Impacto do paralelismo no tempo de entrega</h3>
          <p class="subtitulo-celula">{parecer.fila.explicacao}</p>
        </div>
      </header>

      <svg
        class="svg-grafico"
        data-pdf-svg="fila"
        viewBox={`0 0 ${G3_LARGURA} 62`}
        role="img"
        aria-label={`Espera média atual de ${fmt(parecer.fila.tempoMedioAtualDias)} dias úteis contra ${fmt(parecer.fila.tempoMedioFocadoDias)} dias úteis no ritmo focado`}
      >
        <text x="0" y="19" class="rotulo-eixo">
          Atual ({parecer.fila.tarefasSimultaneasAtual} frentes)
        </text>
        <rect x={G3_X_BARRA} y="6" width={G3_LARGURA_BARRA} height="17" rx="2" class="trilha-barra" />
        <rect
          x={G3_X_BARRA}
          y="6"
          width={Math.max(4, larguraFilaAtual)}
          height="17"
          rx="2"
          class:barra-ok={parecer.fila.tarefasSimultaneasAtual <= parecer.fila.tarefasSimultaneasRecomendado}
          class:barra-risco={parecer.fila.tarefasSimultaneasAtual > parecer.fila.tarefasSimultaneasRecomendado}
        />
        <text x={G3_X_BARRA + G3_LARGURA_BARRA + 10} y="19" class="valor-barra">
          {fmt(parecer.fila.tempoMedioAtualDias)} dias úteis
        </text>

        <text x="0" y="47" class="rotulo-eixo">
          Focado ({parecer.fila.tarefasSimultaneasRecomendado} frentes)
        </text>
        <rect x={G3_X_BARRA} y="34" width={G3_LARGURA_BARRA} height="17" rx="2" class="trilha-barra" />
        <rect x={G3_X_BARRA} y="34" width={Math.max(4, larguraFilaFocada)} height="17" rx="2" class="barra-ok" />
        <text x={G3_X_BARRA + G3_LARGURA_BARRA + 10} y="47" class="valor-barra">
          {fmt(parecer.fila.tempoMedioFocadoDias)} dias úteis
        </text>
      </svg>
    </div>
  </div>
</section>

<style>
  .painel-telemetria
  {
    display: grid;
    grid-template-columns: 1.05fr 1fr;
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-panel);
    overflow: hidden;
    break-inside: avoid;
  }

  .coluna-telemetria
  {
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .coluna-meses
  {
    padding: var(--space-16);
    justify-content: space-between;
    gap: var(--space-12);
    border-right: 1px solid var(--color-line);
  }

  .coluna-direita
  {
    display: flex;
    flex-direction: column;
  }

  .subcelula
  {
    padding: var(--space-16);
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
  }

  .subcelula-fila
  {
    border-top: 1px solid var(--color-line);
  }

  .topo-celula
  {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--space-12);
    flex-wrap: wrap;
  }

  .titulo-celula
  {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--font-size-label);
    font-weight: 600;
    color: var(--color-ink);
  }

  .subtitulo-celula
  {
    margin: var(--space-4) 0 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
  }

  .sinal-texto
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .sinal-texto.seguro { color: var(--color-ok); }
  .sinal-texto.atencao { color: var(--color-warn); }
  .sinal-texto.risco { color: var(--color-danger); }

  .svg-grafico
  {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }

  .texto-cabecalho
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    font-weight: 600;
    fill: var(--color-muted);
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

  .barra-ok { fill: var(--color-ok); }
  .barra-info { fill: var(--color-info); }
  .barra-alerta { fill: var(--color-warn); }
  .barra-risco { fill: var(--color-danger); }

  .divisor-linha
  {
    stroke: var(--color-line);
    stroke-width: 1;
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

  .nota-celula
  {
    margin: 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
  }

  @media (width <= 920px)
  {
    .painel-telemetria
    {
      grid-template-columns: 1fr;
    }

    .coluna-meses
    {
      border-right: 0;
      border-bottom: 1px solid var(--color-line);
    }
  }
</style>
