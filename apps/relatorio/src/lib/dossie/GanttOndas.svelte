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
    modoEdicao?: boolean;
    aoAtualizarItem?: (
      codigo: string,
      mudancas: Partial<Pick<ItemDossie, 'onda' | 'responsavel' | 'notaDecisao'>>,
    ) => void;
    aoFocarCampo?: (chave: string) => void;
    aoLiberarCampo?: (chave: string) => void;
  }

  let {
    itens,
    equipe,
    parametros,
    dataReferencia,
    modoEdicao = false,
    aoAtualizarItem,
    aoFocarCampo,
    aoLiberarCampo,
  }: Props = $props();

  let itemDestacado = $state<ItemDossie | undefined>(undefined);

  const LARGURA_TOTAL = 960;
  const COLUNA_ROTULO = 268;
  const MARGEM_DIREITA = 24;
  const ALTURA_CABECALHO = 42;
  const ALTURA_GRUPO = 26;
  const ALTURA_LINHA = 28;
  const LARGURA_EIXO = LARGURA_TOTAL - COLUNA_ROTULO - MARGEM_DIREITA;

  function dataUtc(iso: string): Date
  {
    return new Date(`${iso}T12:00:00Z`);
  }

  function truncar(texto: string, limite: number): string
  {
    if (texto.length <= limite) return texto;
    return `${texto.slice(0, limite - 1).trim()}...`;
  }

  // Dominio temporal automatico com folga de 3 dias nas pontas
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
    if (parametros.regime === 'recesso_21_31')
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
    | { tipo: 'grupo'; onda: OndaDossie; rotulo: string; total: number; y: number }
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

      linhas.push({
        tipo: 'grupo',
        onda,
        rotulo: ROTULOS_ONDA_DOSSIE[onda],
        total: grupo.length,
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
        const anomalia = Boolean(item.anomaliaData && (item.diasUteis === 0 || /feriado|expediente|anterior/i.test(item.anomaliaData)));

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
      alturaTotal: Math.max(140, yAtual + 16),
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
      <h3 class="titulo-gantt">Cronograma por faixa de entrega</h3>
      <p class="subtitulo-gantt">
        Linha vertical marca a data de referência ({formatarDataBrDossie(dataReferencia)}). Faixas sombreadas indicam recesso e feriados.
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
      viewBox={`0 0 ${LARGURA_TOTAL} ${layoutGantt.alturaTotal}`}
      role="img"
      aria-label="Cronograma Gantt das demandas agrupadas por faixa"
    >
      <!-- Cabecalho de datas -->
      <rect x="0" y="0" width={LARGURA_TOTAL} height={ALTURA_CABECALHO} class="fundo-cabecalho" />
      <text x="12" y="26" class="texto-cabecalho">Demanda e responsável</text>

      {#each marcasTempo as marca (marca.chave)}
        <line
          x1={marca.x}
          y1={ALTURA_CABECALHO}
          x2={marca.x}
          y2={layoutGantt.alturaTotal}
          class="linha-grade"
        />
        <text x={marca.x} y="26" text-anchor="middle" class="texto-tick">{marca.rotulo}</text>
      {/each}

      <!-- Faixas de feriados e recesso -->
      {#each faixasFeriado as faixa (faixa.id)}
        <rect
          x={faixa.x}
          y={ALTURA_CABECALHO}
          width={faixa.largura}
          height={layoutGantt.alturaTotal - ALTURA_CABECALHO}
          class="faixa-feriado"
        />
        <text x={faixa.x + 3} y={ALTURA_CABECALHO + 11} class="rotulo-feriado">{faixa.rotulo}</text>
      {/each}

      <!-- Linhas agrupadas por faixa -->
      {#each layoutGantt.linhas as linha, idx (linha.tipo === 'grupo' ? `g-${linha.onda}` : `i-${linha.item.codigo}`)}
        {#if linha.tipo === 'grupo'}
          <rect x="0" y={linha.y} width={LARGURA_TOTAL} height={ALTURA_GRUPO} class="faixa-grupo" />
          <text x="12" y={linha.y + 17} class="texto-grupo">
            {linha.rotulo} ({linha.total})
          </text>
        {:else}
          <g
            role="group"
            aria-label={`${linha.item.codigo}: ${linha.item.titulo}`}
            class="linha-item"
            class:destacada={itemDestacado?.codigo === linha.item.codigo}
            onmouseenter={() => (itemDestacado = linha.item)}
            onmouseleave={() => (itemDestacado = undefined)}
          >
            <line
              x1="0"
              y1={linha.y + ALTURA_LINHA}
              x2={LARGURA_TOTAL}
              y2={linha.y + ALTURA_LINHA}
              class="divisor-linha"
            />
            <text x="12" y={linha.y + 18} class="codigo-item">{linha.item.codigo}</text>
            <text x="72" y={linha.y + 18} class="titulo-item">
              {truncar(linha.item.titulo, 26)}
            </text>
            <text x={COLUNA_ROTULO - 8} y={linha.y + 18} text-anchor="end" class="dono-item">
              {linha.item.responsavel ? linha.item.responsavel.split(' ')[0] : 'Sem dono'}
            </text>

            <rect
              x={linha.xBarra}
              y={linha.y + 6}
              width={linha.larguraBarra}
              height="15"
              rx="3"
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
                {linha.item.codigo}: {linha.item.titulo} | {formatarDataBrDossie(linha.item.inicio)} a {formatarDataBrDossie(linha.item.vencimento)} | {linha.item.responsavel || 'Sem responsável'}{linha.item.anomaliaData ? ` | Atenção: ${linha.item.anomaliaData}` : ''}{linha.item.bloqueioExterno ? ` | Espera: ${linha.item.bloqueioExterno}` : ''}
              </title>
            </rect>

            {#if linha.anomalia}
              <text x={linha.xBarra + linha.larguraBarra + 5} y={linha.y + 17} class="tag-anomalia">!</text>
            {/if}
          </g>
        {/if}
      {/each}

      <!-- Linha vertical de Hoje -->
      {#if xHoje !== undefined}
        <line
          x1={xHoje}
          y1={ALTURA_CABECALHO}
          x2={xHoje}
          y2={layoutGantt.alturaTotal}
          class="linha-hoje"
        />
        <text x={xHoje + 4} y={ALTURA_CABECALHO - 6} class="rotulo-hoje">Hoje</text>
      {/if}
    </svg>
  </div>

  <!-- Barra de detalhe ao passar o mouse (substitui tooltip com inline style) -->
  <div class="faixa-detalhe sem-impressao" aria-live="polite">
    {#if itemDestacado}
      <strong>{itemDestacado.codigo}</strong>
      <span>{itemDestacado.titulo}</span>
      <span class="meta-detalhe">
        {formatarDataBrDossie(itemDestacado.inicio) || 'Sem início'} até {formatarDataBrDossie(itemDestacado.vencimento) || 'Sem prazo'}
        {#if itemDestacado.diasUteis !== undefined}
          ({itemDestacado.diasUteis} d.u.)
        {/if}
      </span>
      {#if itemDestacado.anomaliaData}
        <span class="alerta-detalhe">{itemDestacado.anomaliaData}</span>
      {:else if itemDestacado.bloqueioExterno}
        <span class="alerta-detalhe">{itemDestacado.bloqueioExterno}</span>
      {:else if itemDestacado.notaDecisao}
        <span class="meta-detalhe">{itemDestacado.notaDecisao}</span>
      {/if}
    {:else}
      <span class="meta-detalhe">Passe o cursor sobre uma barra do cronograma para ver detalhes de prazo, bloqueios e decisões.</span>
    {/if}
  </div>

  <!-- Edicao inline de faixa, responsavel e nota em Modo Edicao -->
  {#if modoEdicao && aoAtualizarItem}
    <div class="edicao-inline sem-impressao">
      <h4 class="titulo-edicao">Ajuste rápido ao vivo na reunião</h4>
      <div class="tabela-wrapper">
        <table class="tabela-edicao">
          <thead>
            <tr>
              <th>Código</th>
              <th>Demanda</th>
              <th>Faixa</th>
              <th>Responsável</th>
              <th>Nota de decisão</th>
            </tr>
          </thead>
          <tbody>
            {#each itens as item (item.codigo)}
              <tr>
                <td class="cel-mono">{item.codigo}</td>
                <td class="cel-titulo">{item.titulo}</td>
                <td>
                  <select
                    class="campo-inline"
                    aria-label={`Faixa de ${item.codigo}`}
                    value={item.onda}
                    onfocus={() => aoFocarCampo?.(`item.${item.codigo}.onda`)}
                    onblur={() => aoLiberarCampo?.(`item.${item.codigo}.onda`)}
                    onchange={(e) =>
                      aoAtualizarItem?.(item.codigo, {
                        onda: (e.currentTarget as HTMLSelectElement).value as OndaDossie,
                      })}
                  >
                    {#each ORDEM_ONDAS_DOSSIE as onda (onda)}
                      <option value={onda}>{ROTULOS_ONDA_DOSSIE[onda]}</option>
                    {/each}
                  </select>
                </td>
                <td>
                  <select
                    class="campo-inline"
                    aria-label={`Responsável de ${item.codigo}`}
                    value={item.responsavel}
                    onfocus={() => aoFocarCampo?.(`item.${item.codigo}.responsavel`)}
                    onblur={() => aoLiberarCampo?.(`item.${item.codigo}.responsavel`)}
                    onchange={(e) =>
                      aoAtualizarItem?.(item.codigo, {
                        responsavel: (e.currentTarget as HTMLSelectElement).value,
                      })}
                  >
                    <option value="">Sem responsável</option>
                    {#each opcoesResponsaveis as nome (nome)}
                      <option value={nome}>{nome}</option>
                    {/each}
                  </select>
                </td>
                <td>
                  <input
                    class="campo-inline campo-nota"
                    type="text"
                    aria-label={`Nota de decisão de ${item.codigo}`}
                    placeholder="Combinado na reunião..."
                    value={item.notaDecisao ?? ''}
                    onfocus={() => aoFocarCampo?.(`item.${item.codigo}.notaDecisao`)}
                    onblur={() => aoLiberarCampo?.(`item.${item.codigo}.notaDecisao`)}
                    onchange={(e) =>
                      aoAtualizarItem?.(item.codigo, {
                        notaDecisao: (e.currentTarget as HTMLInputElement).value,
                      })}
                  />
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </div>
  {/if}
</section>

<style>
  .gantt-ondas
  {
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-panel);
    padding: var(--space-16) var(--space-24);
    print-color-adjust: exact;
    -webkit-print-color-adjust: exact;
  }

  .topo-gantt
  {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-start;
    gap: var(--space-12);
    margin-bottom: var(--space-12);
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
    width: 10px;
    height: 10px;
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

  .fundo-cabecalho
  {
    fill: var(--color-surface);
  }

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

  .faixa-feriado
  {
    fill: var(--alerta-fundo);
  }

  .rotulo-feriado
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    fill: var(--color-warn);
  }

  .faixa-grupo
  {
    fill: var(--color-hover);
  }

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
    cursor: default;
  }

  .linha-item.destacada .titulo-item,
  .linha-item.destacada .codigo-item
  {
    font-weight: 700;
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

  .barra-gantt
  {
    fill: var(--color-info);
  }

  .barra-gantt.onda-estabilizacao
  {
    fill: var(--color-ok);
  }

  .barra-gantt.onda-dezembro
  {
    fill: var(--color-accent);
  }

  .barra-gantt.onda-espera
  {
    fill: var(--color-warn);
  }

  .barra-gantt.onda-janeiro
  {
    fill: var(--color-info);
  }

  .barra-gantt.onda-pausado
  {
    fill: var(--color-faint);
  }

  .barra-gantt.barra-atrasada
  {
    fill: var(--color-danger);
  }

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
    align-items: center;
    gap: var(--space-8);
    margin-top: var(--space-8);
    padding: var(--space-8) var(--space-12);
    background: var(--color-field);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-ink);
    min-height: var(--size-control);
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

  .edicao-inline
  {
    margin-top: var(--space-16);
    padding-top: var(--space-16);
    border-top: 1px solid var(--color-line);
  }

  .titulo-edicao
  {
    margin: 0 0 var(--space-8);
    font-family: var(--font-display);
    font-size: var(--font-size-sm);
    font-weight: 600;
    color: var(--color-ink);
  }

  .tabela-wrapper
  {
    overflow-x: auto;
  }

  .tabela-edicao
  {
    width: 100%;
    border-collapse: collapse;
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
  }

  .tabela-edicao th,
  .tabela-edicao td
  {
    text-align: left;
    padding: var(--space-8);
    border-bottom: 1px solid var(--color-line);
    vertical-align: middle;
  }

  .tabela-edicao th
  {
    color: var(--color-muted);
    font-weight: 600;
  }

  .cel-mono
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    color: var(--color-muted);
    white-space: nowrap;
  }

  .cel-titulo
  {
    color: var(--color-ink);
    min-width: 180px;
  }

  .campo-inline
  {
    width: 100%;
    min-width: 140px;
    height: var(--size-control);
    padding: 0 var(--space-8);
    background: var(--color-field);
    color: var(--color-ink);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
  }

  .campo-nota
  {
    min-width: 200px;
  }

  .campo-inline:focus-visible
  {
    outline: none;
    box-shadow: var(--shadow-focus);
  }

  @media print
  {
    .sem-impressao
    {
      display: none;
    }

    .moldura-svg
    {
      overflow: visible;
    }

    .svg-gantt
    {
      min-width: 0;
    }
  }
</style>
