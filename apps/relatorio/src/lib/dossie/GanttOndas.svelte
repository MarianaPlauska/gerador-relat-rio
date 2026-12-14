<script lang="ts">
  import { scaleTime } from 'd3-scale';
  import { formatarDataBrDossie, somarDiasIsoDossie } from './parserAvantExpandido.ts';
  import {
    ORDEM_ONDAS_DOSSIE,
    ROTULOS_ONDA_DOSSIE,
    type CapacidadePessoaDossie,
    type ItemDossie,
    type OndaDossie,
    type ParametrosSimulacao,
  } from './typesDossie.ts';

  interface Props
  {
    itens: ItemDossie[];
    equipe: CapacidadePessoaDossie[];
    parametros: ParametrosSimulacao;
    dataReferencia: string;
    aoSimularMudancaItem?: (
      codigo: string,
      mudancas: Partial<Pick<ItemDossie, 'onda' | 'responsavel' | 'vencimento' | 'notaDecisao'>>,
      resumoAcao: string,
    ) => void;
  }

  let {
    itens,
    equipe,
    parametros,
    dataReferencia,
    aoSimularMudancaItem,
  }: Props = $props();

  let codigoFocado = $state<string | undefined>(undefined);
  let codigoHover = $state<string | undefined>(undefined);

  const itemAtivo = $derived.by(() =>
  {
    const alvo = codigoFocado ?? codigoHover;
    if (!alvo) return undefined;
    return itens.find((i) => i.codigo === alvo);
  });

  const LARGURA_TOTAL = 960;
  const COLUNA_ROTULO = 320;
  const X_TITULO = 70;
  const LARGURA_DONO = 62;
  // Tamanho de fonte usado no PDF, o pior caso entre tela e papel
  const FONTE_TITULO = 10.5;
  const MARGEM_DIREITA = 24;
  const ALTURA_CABECALHO = 38;
  const ALTURA_GRUPO = 24;
  const ALTURA_LINHA = 25;
  const LARGURA_EIXO = LARGURA_TOTAL - COLUNA_ROTULO - MARGEM_DIREITA;

  const fmt = (n: number): string => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

  function dataUtc(iso: string): Date
  {
    return new Date(`${iso}T12:00:00Z`);
  }

  function larguraEstimada(texto: string, tamanho: number): number
  {
    let em = 0;
    for (const ch of texto)
    {
      if (ch === ' ') em += 0.28;
      else if (/[iljtfrI.,:;'|!()]/.test(ch)) em += 0.32;
      else if (/[A-ZÀ-ÝMWmw0-9]/.test(ch)) em += 0.7;
      else em += 0.54;
    }
    return em * tamanho;
  }

  function truncarPorLargura(texto: string, larguraMax: number, tamanho: number): string
  {
    if (larguraEstimada(texto, tamanho) <= larguraMax) return texto;
    let corte = texto;
    while (corte.length > 1 && larguraEstimada(`${corte}...`, tamanho) > larguraMax) corte = corte.slice(0, -1);
    return `${corte.trim()}...`;
  }

  const larguraTitulo = COLUNA_ROTULO - 8 - LARGURA_DONO - 8 - X_TITULO;

  const dominioDatas = $derived.by(() =>
  {
    const datas: string[] = [dataReferencia || '2026-12-10', '2026-12-01', '2027-01-31'];
    for (const item of itens)
    {
      if (item.inicio) datas.push(item.inicio);
      if (item.vencimento) datas.push(item.vencimento);
    }
    datas.sort();
    const minIso = somarDiasIsoDossie(datas[0]!, -3);
    const maxIso = somarDiasIsoDossie(datas[datas.length - 1]!, 4);
    return [dataUtc(minIso), dataUtc(maxIso)] as const;
  });

  const escalaX = $derived(
    scaleTime()
      .domain([dominioDatas[0], dominioDatas[1]])
      .range([COLUNA_ROTULO, COLUNA_ROTULO + LARGURA_EIXO]),
  );

  const marcasTempo = $derived.by(() =>
  {
    const ticks = escalaX.ticks(10);
    return ticks.map((dt) =>
    {
      const dia = String(dt.getUTCDate()).padStart(2, '0');
      const mes = String(dt.getUTCMonth() + 1).padStart(2, '0');
      return {
        x: Math.round(escalaX(dt)),
        rotulo: `${dia}/${mes}`,
        chave: dt.toISOString(),
      };
    });
  });

  const faixasFeriado = $derived.by(() =>
  {
    const lista: Array<{ id: string; inicio: string; fim: string; rotulo: string }> = [];
    if (parametros.usarRecessoInformado && parametros.recessoInicio && parametros.recessoFim)
    {
      lista.push({ id: 'recesso', inicio: parametros.recessoInicio, fim: parametros.recessoFim, rotulo: 'Recesso' });
    }
    else if (parametros.regime === 'recesso_21_31')
    {
      lista.push({ id: 'recesso', inicio: '2026-12-21', fim: '2026-12-31', rotulo: 'Recesso' });
    }
    else if (parametros.regime === 'recesso_24_31')
    {
      lista.push({ id: 'recesso', inicio: '2026-12-24', fim: '2026-12-31', rotulo: 'Recesso' });
    }
    else if (parametros.regime === 'sem_24_25_31')
    {
      lista.push({ id: 'natal', inicio: '2026-12-24', fim: '2026-12-25', rotulo: 'Natal' });
      lista.push({ id: 'vespera', inicio: '2026-12-31', fim: '2026-12-31', rotulo: '31/12' });
    }
    else
    {
      lista.push({ id: 'natal', inicio: '2026-12-25', fim: '2026-12-25', rotulo: 'Natal' });
    }

    lista.push({ id: 'anonovo', inicio: '2027-01-01', fim: '2027-01-01', rotulo: '01/01' });
    if (parametros.incluirFeriadoRj)
    {
      lista.push({ id: 'rj', inicio: '2027-01-20', fim: '2027-01-20', rotulo: 'RJ 20/01' });
    }
    lista.push({ id: 'carnaval', inicio: '2027-02-08', fim: '2027-02-09', rotulo: 'Carnaval' });

    const minX = COLUNA_ROTULO;
    const maxX = COLUNA_ROTULO + LARGURA_EIXO;

    return lista
      .map((faixa) =>
      {
        const x1 = Math.max(minX, Math.round(escalaX(dataUtc(faixa.inicio))));
        const x2 = Math.min(maxX, Math.round(escalaX(dataUtc(somarDiasIsoDossie(faixa.fim, 1)))));
        return {
          ...faixa,
          x: x1,
          largura: Math.max(4, x2 - x1),
          visivel: x2 > minX && x1 < maxX,
        };
      })
      .filter((f) => f.visivel);
  });

  const xHoje = $derived.by(() =>
  {
    const x = Math.round(escalaX(dataUtc(dataReferencia || '2026-12-10')));
    if (x < COLUNA_ROTULO || x > COLUNA_ROTULO + LARGURA_EIXO) return undefined;
    return x;
  });

  type LinhaGantt =
    | { tipo: 'grupo'; onda: OndaDossie; rotulo: string; total: number; horasProj: number; y: number }
    | {
        tipo: 'item';
        item: ItemDossie;
        y: number;
        xBarra: number;
        larguraBarra: number;
        atrasado: boolean;
        anomalia: boolean;
      };

  const layoutGantt = $derived.by(() =>
  {
    const linhas: LinhaGantt[] = [];
    let yAtual = ALTURA_CABECALHO;
    const minX = COLUNA_ROTULO;
    const maxX = COLUNA_ROTULO + LARGURA_EIXO;

    for (const onda of ORDEM_ONDAS_DOSSIE)
    {
      const grupo = itens.filter((i) => i.onda === onda);
      if (!grupo.length) continue;

      const horasProj = grupo.reduce((s, i) => s + (i.horasNominais ?? 0), 0) * parametros.fatorMargem;

      linhas.push({
        tipo: 'grupo',
        onda,
        rotulo: ROTULOS_ONDA_DOSSIE[onda],
        total: grupo.length,
        horasProj,
        y: yAtual,
      });
      yAtual += ALTURA_GRUPO;

      for (const item of grupo)
      {
        const iniIso = item.inicio ?? item.vencimento ?? dataReferencia;
        const fimIso = item.vencimento ?? item.inicio ?? dataReferencia;
        const xIniBruto = escalaX(dataUtc(iniIso));
        const xFimBruto = escalaX(dataUtc(somarDiasIsoDossie(fimIso, 1)));
        const xBarra = Math.max(minX, Math.min(maxX - 8, Math.round(xIniBruto)));
        const xFim = Math.max(xBarra + 8, Math.min(maxX, Math.round(xFimBruto)));
        const atrasado = Boolean(
          item.vencimento
          && item.vencimento < dataReferencia
          && (item.onda === 'dezembro' || item.onda === 'estabilizacao'),
        );
        const anomalia = Boolean(
          item.anomaliaData && (item.diasUteis === 0 || /feriado|expediente|anterior/i.test(item.anomaliaData)),
        );

        linhas.push({
          tipo: 'item',
          item,
          y: yAtual,
          xBarra,
          larguraBarra: Math.max(8, xFim - xBarra),
          atrasado,
          anomalia,
        });
        yAtual += ALTURA_LINHA;
      }
    }

    return {
      linhas,
      alturaTotal: Math.max(130, yAtual + 12),
    };
  });

  const opcoesResponsaveis = $derived.by(() =>
  {
    const nomes = new Set(equipe.map((p) => p.nome));
    for (const item of itens)
    {
      if (item.responsavel) nomes.add(item.responsavel);
    }
    return [...nomes].sort((a, b) => a.localeCompare(b));
  });
</script>

<section class="gantt-ondas secao-gantt" aria-label="Cronograma executivo por faixa de entrega">
  <header class="topo-gantt">
    <div>
      <h2 class="titulo-gantt">Cronograma por faixa, pessoa e vencimento</h2>
      <p class="subtitulo-gantt">
        Referência em {formatarDataBrDossie(dataReferencia)} · Clique em qualquer demanda no gráfico para simular troca de responsável, faixa ou prazo.
      </p>
    </div>
    <div class="legenda-gantt" aria-label="Legenda do cronograma">
      <span class="legenda-item"><span class="ponto ponto-dez"></span>Dezembro</span>
      <span class="legenda-item"><span class="ponto ponto-jan"></span>Janeiro</span>
      <span class="legenda-item"><span class="ponto ponto-espera"></span>Espera</span>
      <span class="legenda-item"><span class="ponto ponto-alerta"></span>Atraso ou feriado</span>
    </div>
  </header>

  <div class="moldura-svg">
    <svg
      class="svg-gantt"
      data-pdf-svg="gantt"
      viewBox={`0 0 ${LARGURA_TOTAL} ${layoutGantt.alturaTotal}`}
      role="img"
      aria-label="Cronograma Gantt das demandas agrupadas por faixa"
    >
      <rect x="0" y="0" width={LARGURA_TOTAL} height={ALTURA_CABECALHO} class="fundo-cabecalho" />
      <text x="12" y="23" class="texto-cabecalho">Demanda e responsável</text>

      {#each marcasTempo as marca (marca.chave)}
        <line
          x1={marca.x}
          y1={ALTURA_CABECALHO}
          x2={marca.x}
          y2={layoutGantt.alturaTotal}
          class="linha-grade"
        />
        <text x={marca.x} y="23" text-anchor="middle" class="texto-tick">{marca.rotulo}</text>
      {/each}

      {#each faixasFeriado as faixa (faixa.id)}
        <rect
          x={faixa.x}
          y={ALTURA_CABECALHO}
          width={faixa.largura}
          height={layoutGantt.alturaTotal - ALTURA_CABECALHO}
          class="faixa-feriado"
        />
        <text x={faixa.x + 3} y={ALTURA_CABECALHO + 10} class="rotulo-feriado">{faixa.rotulo}</text>
      {/each}

      {#each layoutGantt.linhas as linha (linha.tipo === 'grupo' ? `g-${linha.onda}` : `i-${linha.item.codigo}`)}
        {#if linha.tipo === 'grupo'}
          <rect x="0" y={linha.y} width={LARGURA_TOTAL} height={ALTURA_GRUPO} class="faixa-grupo" />
          <text x="12" y={linha.y + 16} class="texto-grupo">
            {linha.rotulo} ({linha.total} · {fmt(linha.horasProj)}h proj.)
          </text>
        {:else}
          <g
            role="button"
            tabindex="0"
            aria-label={`${linha.item.codigo}: ${linha.item.titulo}`}
            class="linha-item"
            class:destacada={itemAtivo?.codigo === linha.item.codigo}
            onmouseenter={() => (codigoHover = linha.item.codigo)}
            onmouseleave={() => (codigoHover = undefined)}
            onclick={() => (codigoFocado = codigoFocado === linha.item.codigo ? undefined : linha.item.codigo)}
            onkeydown={(e) =>
            {
              if (e.key === 'Enter' || e.key === ' ')
              {
                e.preventDefault();
                codigoFocado = codigoFocado === linha.item.codigo ? undefined : linha.item.codigo;
              }
            }}
          >
            <line
              x1="0"
              y1={linha.y + ALTURA_LINHA}
              x2={LARGURA_TOTAL}
              y2={linha.y + ALTURA_LINHA}
              class="divisor-linha"
            />
            <text x="12" y={linha.y + 16} class="codigo-item">{linha.item.codigo}</text>
            <text x={X_TITULO} y={linha.y + 16} class="titulo-item">
              {truncarPorLargura(linha.item.titulo, larguraTitulo, FONTE_TITULO)}
            </text>
            <text x={COLUNA_ROTULO - 8} y={linha.y + 16} text-anchor="end" class="dono-item">
              {truncarPorLargura(linha.item.responsavel ? linha.item.responsavel.split(' ')[0]! : 'Sem dono', LARGURA_DONO, 9.5)}
            </text>

            <rect
              x={linha.xBarra}
              y={linha.y + 5}
              width={linha.larguraBarra}
              height="14"
              rx="2"
              class="barra-gantt"
              class:onda-estabilizacao={linha.item.onda === 'estabilizacao'}
              class:onda-dezembro={linha.item.onda === 'dezembro' && !linha.atrasado}
              class:onda-espera={linha.item.onda === 'espera'}
              class:onda-janeiro={linha.item.onda === 'janeiro'}
              class:onda-pausado={linha.item.onda === 'pausado_p2'}
              class:barra-atrasada={linha.atrasado}
              class:barra-anomalia={linha.anomalia}
            >
              <title>
                {linha.item.codigo}: {linha.item.titulo} | {formatarDataBrDossie(linha.item.inicio)} a {formatarDataBrDossie(linha.item.vencimento)} | {linha.item.responsavel || 'Sem responsável'}
              </title>
            </rect>

            {#if linha.anomalia}
              <text x={linha.xBarra + linha.larguraBarra + 5} y={linha.y + 16} class="tag-anomalia">!</text>
            {/if}
          </g>
        {/if}
      {/each}

      {#if xHoje !== undefined}
        <line
          x1={xHoje}
          y1={ALTURA_CABECALHO}
          x2={xHoje}
          y2={layoutGantt.alturaTotal}
          class="linha-hoje"
        />
        <text x={xHoje + 4} y={ALTURA_CABECALHO - 5} class="rotulo-hoje">Hoje</text>
      {/if}
    </svg>
  </div>

  <div class="faixa-detalhe sem-impressao" aria-live="polite">
    {#if itemAtivo}
      <div class="resumo-detalhe">
        <strong class="mono-codigo">{itemAtivo.codigo}</strong>
        <span>{itemAtivo.titulo}</span>
        <span class="meta-detalhe">
          · {fmt((itemAtivo.horasNominais ?? 0) * parametros.fatorMargem)}h proj. ({fmt(itemAtivo.horasNominais ?? 0)}h nom.)
          · {formatarDataBrDossie(itemAtivo.inicio) || 'Sem início'} a {formatarDataBrDossie(itemAtivo.vencimento) || 'Sem prazo'}
          {#if itemAtivo.diasUteis !== undefined}
            ({itemAtivo.diasUteis} d.u.)
          {/if}
        </span>
        {#if itemAtivo.anomaliaData}
          <span class="alerta-detalhe">· {itemAtivo.anomaliaData}</span>
        {:else if itemAtivo.bloqueioExterno}
          <span class="alerta-detalhe">· {itemAtivo.bloqueioExterno}</span>
        {/if}
      </div>

      {#if codigoFocado && aoSimularMudancaItem}
        <div class="controles-rapidos">
          <select
            class="controle-mini"
            aria-label={`Trocar faixa de ${itemAtivo.codigo}`}
            value={itemAtivo.onda}
            onchange={(e) =>
              aoSimularMudancaItem?.(
                itemAtivo.codigo,
                { onda: (e.currentTarget as HTMLSelectElement).value as OndaDossie },
                `${itemAtivo.codigo} movida para ${ROTULOS_ONDA_DOSSIE[(e.currentTarget as HTMLSelectElement).value as OndaDossie]}`,
              )}
          >
            {#each ORDEM_ONDAS_DOSSIE as onda (onda)}
              <option value={onda}>{ROTULOS_ONDA_DOSSIE[onda]}</option>
            {/each}
          </select>

          <select
            class="controle-mini"
            aria-label={`Trocar responsável de ${itemAtivo.codigo}`}
            value={itemAtivo.responsavel}
            onchange={(e) =>
            {
              const novoResp = (e.currentTarget as HTMLSelectElement).value;
              aoSimularMudancaItem?.(
                itemAtivo.codigo,
                { responsavel: novoResp },
                `${itemAtivo.codigo} atribuída para ${novoResp || 'Sem responsável'}`,
              );
            }}
          >
            <option value="">Sem responsável</option>
            {#each opcoesResponsaveis as nome (nome)}
              <option value={nome}>{nome}</option>
            {/each}
          </select>

          <input
            class="controle-mini"
            type="date"
            aria-label={`Ajustar prazo de ${itemAtivo.codigo}`}
            value={itemAtivo.vencimento ?? ''}
            onchange={(e) =>
            {
              const novaData = (e.currentTarget as HTMLInputElement).value;
              aoSimularMudancaItem?.(
                itemAtivo.codigo,
                { vencimento: novaData },
                `Prazo de ${itemAtivo.codigo} ajustado para ${formatarDataBrDossie(novaData) || 'sem data'}`,
              );
            }}
          />

          <button type="button" class="btn-fechar-foco" onclick={() => (codigoFocado = undefined)}>
            Soltar seleção
          </button>
        </div>
      {/if}
    {:else}
      <span class="meta-detalhe">Passe o cursor ou clique em uma barra para inspecionar e simular trocas imediatas de faixa, responsável e prazo.</span>
    {/if}
  </div>
</section>

<style>
  .gantt-ondas
  {
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-panel);
    padding: var(--space-16);
    display: flex;
    flex-direction: column;
    gap: var(--space-12);
    print-color-adjust: exact;
    -webkit-print-color-adjust: exact;
  }

  .topo-gantt
  {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--space-12);
  }

  .titulo-gantt
  {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    font-weight: 600;
    color: var(--color-ink);
  }

  .subtitulo-gantt
  {
    margin: var(--space-4) 0 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-muted);
  }

  .legenda-gantt
  {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-12);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-muted);
  }

  .legenda-item
  {
    display: inline-flex;
    align-items: center;
    gap: var(--space-4);
  }

  .ponto
  {
    width: 9px;
    height: 9px;
    border-radius: var(--radius-xs);
    display: inline-block;
  }

  .ponto-dez { background: var(--color-accent); }
  .ponto-jan { background: var(--color-info); }
  .ponto-espera { background: var(--color-warn); }
  .ponto-alerta { background: var(--color-danger); }

  .moldura-svg
  {
    overflow-x: auto;
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    background: var(--color-canvas);
  }

  .svg-gantt
  {
    display: block;
    width: 100%;
    min-width: 760px;
    height: auto;
  }

  .fundo-cabecalho { fill: var(--color-surface); }

  .texto-cabecalho
  {
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    font-weight: 600;
    fill: var(--color-muted);
  }

  .texto-tick
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    fill: var(--color-muted);
    font-variant-numeric: tabular-nums;
  }

  .linha-grade
  {
    stroke: var(--color-line);
    stroke-width: 1;
    stroke-dasharray: 2 3;
  }

  .faixa-feriado { fill: var(--alerta-fundo); }

  .rotulo-feriado
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    fill: var(--color-warn);
  }

  .faixa-grupo { fill: var(--color-hover); }

  .texto-grupo
  {
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    font-weight: 700;
    fill: var(--color-ink);
  }

  .divisor-linha
  {
    stroke: var(--color-line);
    stroke-width: 1;
  }

  .linha-item
  {
    cursor: pointer;
  }

  .linha-item:focus-visible
  {
    outline: none;
  }

  .linha-item.destacada .titulo-item,
  .linha-item.destacada .codigo-item
  {
    font-weight: 700;
    fill: var(--color-accent);
  }

  .codigo-item
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    fill: var(--color-muted);
    font-variant-numeric: tabular-nums;
  }

  .titulo-item
  {
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    fill: var(--color-ink);
  }

  .dono-item
  {
    font-family: var(--font-ui);
    font-size: var(--font-size-2xs);
    fill: var(--color-muted);
  }

  .barra-gantt { fill: var(--color-info); }
  .barra-gantt.onda-estabilizacao { fill: var(--color-ok); }
  .barra-gantt.onda-dezembro { fill: var(--color-accent); }
  .barra-gantt.onda-espera { fill: var(--color-warn); }
  .barra-gantt.onda-janeiro { fill: var(--color-info); }
  .barra-gantt.onda-pausado { fill: var(--color-faint); }
  .barra-gantt.barra-atrasada { fill: var(--color-danger); }

  .barra-gantt.barra-anomalia
  {
    stroke: var(--color-danger);
    stroke-width: 2;
    stroke-dasharray: 3 2;
  }

  .tag-anomalia
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
    font-weight: 700;
    fill: var(--color-danger);
  }

  .linha-hoje
  {
    stroke: var(--color-danger);
    stroke-width: 1.5;
    stroke-dasharray: 4 3;
  }

  .rotulo-hoje
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    font-weight: 700;
    fill: var(--color-danger);
  }

  .faixa-detalhe
  {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-8);
    padding: var(--space-8) var(--space-12);
    background: var(--color-field);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-ink);
  }

  .resumo-detalhe
  {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-4);
  }

  .mono-codigo
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
  }

  .meta-detalhe
  {
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
  }

  .alerta-detalhe
  {
    color: var(--color-danger);
    font-weight: 600;
  }

  .controles-rapidos
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-8);
  }

  .controle-mini
  {
    height: var(--space-32);
    padding: 0 var(--space-8);
    background: var(--color-surface);
    color: var(--color-ink);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
  }

  .controle-mini:focus-visible
  {
    outline: none;
    box-shadow: var(--shadow-focus);
  }

  .btn-fechar-foco
  {
    height: var(--space-32);
    padding: 0 var(--space-8);
    background: transparent;
    color: var(--color-muted);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    cursor: pointer;
  }

  .btn-fechar-foco:hover
  {
    color: var(--color-ink);
    background: var(--color-hover);
  }
</style>
