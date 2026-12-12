<script lang="ts">
  import { semAcento } from '@supervisao/core';
  import { legendaReguaCarga, mesmoResponsavelDossie, type CargaPessoaAgente } from './agenteDecisao.ts';
  import { formatarDataBrDossie } from './parserAvantExpandido.ts';
  import type { ItemDossie, ParametrosSimulacao } from './typesDossie.ts';

  interface Props
  {
    itens: ItemDossie[];
    equipe: CargaPessoaAgente[];
    parametros: ParametrosSimulacao;
    aoMoverJaneiro: (item: ItemDossie) => void;
    aoPausar: (item: ItemDossie) => void;
    aoTrocarResponsavel: (item: ItemDossie, novoResponsavel: string) => void;
  }

  let {
    itens,
    equipe,
    parametros,
    aoMoverJaneiro,
    aoPausar,
    aoTrocarResponsavel,
  }: Props = $props();

  let codigoSelecionado = $state<string | undefined>(undefined);
  let trocandoDono = $state(false);

  const LARGURA_SVG = 620;
  const ALTURA_SVG = 46;
  const Y_BARRA = 16;
  const Y_TEXTO_BLOCO = Y_BARRA + 16;
  const ALTURA_BARRA = 24;
  const GAP_BLOCO = 2;

  const fmt = (n: number): string => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const legendaRegua = $derived(legendaReguaCarga(parametros));

  function estaPausada(item: ItemDossie): boolean
  {
    return /\bpausad[oa]\b/i.test(semAcento(item.notaDecisao ?? ''));
  }

  function ehVazamentoAtivo(item: ItemDossie): boolean
  {
    return Boolean(item.vazamentoP2) && !estaPausada(item);
  }

  function estaEmExecucao(item: ItemDossie): boolean
  {
    return /em execucao|em andamento|rodando/i.test(
      semAcento(`${item.statusOriginal} ${item.situacaoOriginal ?? ''}`),
    );
  }

  function contaNaBarraAtiva(item: ItemDossie): boolean
  {
    if (item.onda === 'dezembro' || item.onda === 'estabilizacao') return true;
    if (ehVazamentoAtivo(item)) return true;
    if (item.onda === 'janeiro' && estaEmExecucao(item)) return true;
    return false;
  }

  function pesoOrdemBloco(item: ItemDossie): number
  {
    if (ehVazamentoAtivo(item) && item.onda !== 'dezembro' && item.onda !== 'estabilizacao') return 3;
    if (item.onda === 'janeiro') return 2;
    if (item.compromissoDezembro) return 0;
    return 1;
  }

  const escalaMaxHoras = $derived.by(() =>
  {
    let maior = 30;
    for (const p of equipe)
    {
      if (p.capacidadeSaudavelHoras > maior) maior = p.capacidadeSaudavelHoras;
      if (p.horasProjetadasAtivas > maior) maior = p.horasProjetadasAtivas;
    }
    return maior * 1.08;
  });

  interface BlocoRender
  {
    item: ItemDossie;
    horasProj: number;
    x: number;
    largura: number;
    tom: 'dezembro' | 'estouro' | 'p2';
    rotuloCurto: string;
  }

  interface LinhaPessoaBlocos
  {
    pessoa: CargaPessoaAgente;
    xLimite: number;
    blocos: BlocoRender[];
    excessoHoras: number;
  }

  const linhasEquipe = $derived.by((): LinhaPessoaBlocos[] =>
  {
    return equipe.map((pessoa) =>
    {
      const xLimite = Math.round((pessoa.capacidadeSaudavelHoras / escalaMaxHoras) * LARGURA_SVG);
      const ativos = itens
        .filter((item) => contaNaBarraAtiva(item) && mesmoResponsavelDossie(item.responsavel, pessoa.nome))
        .sort((a, b) =>
        {
          const pa = pesoOrdemBloco(a);
          const pb = pesoOrdemBloco(b);
          if (pa !== pb) return pa - pb;
          return (a.vencimento ?? '9999-12-31').localeCompare(b.vencimento ?? '9999-12-31')
            || a.codigo.localeCompare(b.codigo);
        });

      let cursorX = 0;
      let horasAcumuladas = 0;
      const blocos: BlocoRender[] = [];

      for (const item of ativos)
      {
        const horasProj = Math.max(0.5, Math.round((item.horasNominais ?? 1) * parametros.fatorMargem * 10) / 10);
        horasAcumuladas += horasProj;
        const largBruta = Math.round((horasProj / escalaMaxHoras) * LARGURA_SVG);
        const largura = Math.max(18, Math.min(LARGURA_SVG - cursorX, largBruta - GAP_BLOCO));

        let tom: BlocoRender['tom'] = 'dezembro';
        if (ehVazamentoAtivo(item) && item.onda !== 'dezembro' && item.onda !== 'estabilizacao')
        {
          tom = 'p2';
        }
        else if (horasAcumuladas > pessoa.capacidadeSaudavelHoras + 0.2)
        {
          tom = 'estouro';
        }

        // Bloco estreito mostra só o código inteiro; as horas nunca aparecem cortadas.
        let rotuloCurto = '';
        if (largura >= 110) rotuloCurto = `${item.codigo} · ${fmt(horasProj)}h`;
        else if (largura >= 58) rotuloCurto = item.codigo;

        blocos.push({
          item,
          horasProj,
          x: cursorX,
          largura,
          tom,
          rotuloCurto,
        });

        cursorX += largura + GAP_BLOCO;
        if (cursorX >= LARGURA_SVG - 12) break;
      }

      const excessoHoras = Math.max(
        0,
        Math.round((pessoa.horasProjetadasAtivas - pessoa.capacidadeSaudavelHoras) * 10) / 10,
      );

      return {
        pessoa,
        xLimite,
        blocos,
        excessoHoras,
      };
    });
  });

  const itensSemDonoDezembro = $derived(
    itens.filter((i) => Boolean(i.semResponsavel) && (i.onda === 'dezembro' || i.onda === 'estabilizacao')),
  );

  const itemSelecionado = $derived(
    codigoSelecionado ? itens.find((i) => i.codigo === codigoSelecionado) : undefined,
  );

  function selecionarBloco(codigo: string): void
  {
    if (codigoSelecionado === codigo)
    {
      codigoSelecionado = undefined;
      trocandoDono = false;
    }
    else
    {
      codigoSelecionado = codigo;
      trocandoDono = false;
    }
  }

  function executarMoverJaneiro(item: ItemDossie): void
  {
    codigoSelecionado = undefined;
    trocandoDono = false;
    aoMoverJaneiro(item);
  }

  function executarPausar(item: ItemDossie): void
  {
    codigoSelecionado = undefined;
    trocandoDono = false;
    aoPausar(item);
  }

  function executarTrocaDono(item: ItemDossie, nomeDestino: string): void
  {
    codigoSelecionado = undefined;
    trocandoDono = false;
    aoTrocarResponsavel(item, nomeDestino);
  }
</script>

<div class="regua-blocos" aria-label="Régua de capacidade por pessoa com blocos proporcionais às horas">
  <header class="topo-regua">
    <div>
      <h2 class="titulo-regua">Carga semanal por pessoa (blocos proporcionais às horas)</h2>
      <p class="subtitulo-regua">
        Clique em qualquer bloco da barra para mover para janeiro, pausar ou trocar o responsável em 1 clique.
      </p>
    </div>
  </header>

  <div class="lista-pessoas">
    {#each linhasEquipe as linha (linha.pessoa.id)}
      {@const selecionadaNestaPessoa = Boolean(
        itemSelecionado && mesmoResponsavelDossie(itemSelecionado.responsavel, linha.pessoa.nome),
      )}
      <div class="linha-pessoa">
        <div class="cabecalho-pessoa">
          <span class="nome-pessoa">{linha.pessoa.nome}</span>
          <span
            class="numeros-pessoa"
            class:estouro={linha.pessoa.status === 'sobrecarregado'}
            class:alerta={linha.pessoa.status === 'no_limite'}
            class:ok={linha.pessoa.status === 'com_espaco'}
          >
            {fmt(linha.pessoa.horasProjetadasAtivas)}h / {fmt(linha.pessoa.capacidadeSaudavelHoras)}h
            {#if linha.excessoHoras > 0}
              · +{fmt(linha.excessoHoras)}h acima
            {:else}
              · {linha.pessoa.rotuloStatus}
            {/if}
          </span>
        </div>

        <svg
          class="svg-barra-pessoa"
          data-pdf-svg="regua-pessoa"
          data-pessoa-nome={linha.pessoa.nome}
          data-pessoa-resumo={`${fmt(linha.pessoa.horasProjetadasAtivas)}h / ${fmt(linha.pessoa.capacidadeSaudavelHoras)}h (${linha.pessoa.rotuloStatus})`}
          viewBox={`0 0 ${LARGURA_SVG} ${ALTURA_SVG}`}
          role="group"
          aria-label={`Barra de capacidade de ${linha.pessoa.nome}: ${fmt(linha.pessoa.horasProjetadasAtivas)} horas de ${fmt(linha.pessoa.capacidadeSaudavelHoras)} horas saudáveis`}
        >
          <!-- Faixa da capacidade saudavel semanal -->
          <rect
            x="0"
            y={Y_BARRA}
            width={linha.xLimite}
            height={ALTURA_BARRA}
            rx="3"
            class="trilha-barra"
          />

          <!-- Limite atrás dos blocos e rótulo acima da barra: a linha não cruza os números -->
          <text
            x={Math.min(LARGURA_SVG - 70, Math.max(70, linha.xLimite))}
            y="10"
            text-anchor="middle"
            class="rotulo-corte"
          >
            Limite saudável {fmt(linha.pessoa.capacidadeSaudavelHoras)}h
          </text>
          <line
            x1={linha.xLimite}
            y1="13"
            x2={linha.xLimite}
            y2={ALTURA_SVG - 1}
            class="linha-guia-forte"
          />

          {#if linha.blocos.length === 0}
            <text x="10" y={Y_TEXTO_BLOCO} class="rotulo-vazio">Sem demandas ativas nesta janela</text>
          {/if}

          {#each linha.blocos as bloco (bloco.item.codigo)}
            {@const ativo = codigoSelecionado === bloco.item.codigo}
            <g
              role="button"
              tabindex="0"
              class="grupo-bloco"
              class:selecionado={ativo}
              aria-pressed={ativo}
              aria-label={`${bloco.item.codigo}: ${bloco.item.titulo} (${fmt(bloco.horasProj)}h projetadas)`}
              onclick={() => selecionarBloco(bloco.item.codigo)}
              onkeydown={(e) =>
              {
                if (e.key === 'Enter' || e.key === ' ')
                {
                  e.preventDefault();
                  selecionarBloco(bloco.item.codigo);
                }
              }}
            >
              <rect
                x={bloco.x}
                y={Y_BARRA}
                width={bloco.largura}
                height={ALTURA_BARRA}
                rx="3"
                class="rect-bloco"
                class:onda-dezembro={bloco.tom === 'dezembro'}
                class:barra-risco={bloco.tom === 'estouro'}
                class:barra-alerta={bloco.tom === 'p2'}
                class:borda-ativa={ativo}
              >
                <title>
                  {bloco.item.codigo}: {bloco.item.titulo} · {fmt(bloco.horasProj)}h proj. ({fmt(bloco.item.horasNominais ?? 0)}h nom.) · Prazo: {formatarDataBrDossie(bloco.item.vencimento) || 'Sem data'}
                </title>
              </rect>
              {#if bloco.rotuloCurto}
                <text
                  x={bloco.x + 6}
                  y={Y_TEXTO_BLOCO}
                  data-codigo={bloco.item.codigo}
                  data-horas={`${fmt(bloco.horasProj)}h`}
                  data-x={bloco.x}
                  data-largura={bloco.largura}
                  class="texto-bloco"
                  class:texto-escuro={bloco.tom === 'dezembro' || bloco.tom === 'p2'}
                >
                  {bloco.rotuloCurto}
                </text>
              {/if}
            </g>
          {/each}

        </svg>

        {#if selecionadaNestaPessoa && itemSelecionado}
          <div class="acao-bloco-inline sem-impressao" role="region" aria-label={`Ações rápidas para ${itemSelecionado.codigo}`}>
            <div class="info-bloco-inline">
              <strong class="mono-id">{itemSelecionado.codigo}</strong>
              <span class="titulo-inline">{itemSelecionado.titulo}</span>
              <span class="meta-inline">
                · {fmt((itemSelecionado.horasNominais ?? 0) * parametros.fatorMargem)}h
                {#if itemSelecionado.vencimento}
                  · Vence {formatarDataBrDossie(itemSelecionado.vencimento).slice(0, 5)}
                {/if}
              </span>
            </div>

            <div class="botoes-inline">
              <button
                type="button"
                class="btn-rapido"
                onclick={() => executarMoverJaneiro(itemSelecionado)}
              >
                Mover para Janeiro
              </button>
              <button
                type="button"
                class="btn-rapido"
                onclick={() => executarPausar(itemSelecionado)}
              >
                Pausar
              </button>
              <button
                type="button"
                class="btn-rapido"
                class:ativo={trocandoDono}
                onclick={() => (trocandoDono = !trocandoDono)}
              >
                Trocar responsável
              </button>
              <button
                type="button"
                class="btn-fechar"
                aria-label="Fechar ações do bloco"
                onclick={() =>
                {
                  codigoSelecionado = undefined;
                  trocandoDono = false;
                }}
              >
                Fechar
              </button>
            </div>

            {#if trocandoDono}
              <div class="destinos-dono">
                <span class="rotulo-destino">Passar para:</span>
                {#each equipe.filter((p) => !mesmoResponsavelDossie(itemSelecionado.responsavel, p.nome)) as destino (destino.id)}
                  <button
                    type="button"
                    class="btn-destino"
                    onclick={() => executarTrocaDono(itemSelecionado, destino.nome)}
                  >
                    {destino.nome.split(' ')[0]} ({fmt(destino.horasProjetadasAtivas)}h / {fmt(destino.capacidadeSaudavelHoras)}h)
                  </button>
                {/each}
              </div>
            {/if}
          </div>
        {/if}
      </div>
    {/each}

    {#if itensSemDonoDezembro.length > 0}
      {@const selecionadoSemDono = Boolean(
        itemSelecionado && itensSemDonoDezembro.some((i) => i.codigo === itemSelecionado.codigo),
      )}
      <div class="linha-sem-dono">
        <div class="cabecalho-pessoa">
          <span class="nome-pessoa">Sem responsável em dezembro ({itensSemDonoDezembro.length})</span>
          <span class="numeros-pessoa alerta">Clique para alocar ou adiar</span>
        </div>
        <div class="chips-sem-dono">
          {#each itensSemDonoDezembro as item (item.codigo)}
            <button
              type="button"
              class="bloco-orfao"
              class:ativo={codigoSelecionado === item.codigo}
              onclick={() => selecionarBloco(item.codigo)}
            >
              <span class="mono-id">{item.codigo}</span>
              <span>{item.titulo}</span>
              <span class="meta-inline">{fmt((item.horasNominais ?? 0) * parametros.fatorMargem)}h</span>
            </button>
          {/each}
        </div>

        {#if selecionadoSemDono && itemSelecionado}
          <div class="acao-bloco-inline sem-impressao" role="region" aria-label={`Ações rápidas para ${itemSelecionado.codigo}`}>
            <div class="info-bloco-inline">
              <strong class="mono-id">{itemSelecionado.codigo}</strong>
              <span class="titulo-inline">{itemSelecionado.titulo}</span>
            </div>
            <div class="botoes-inline">
              <button type="button" class="btn-rapido" onclick={() => executarMoverJaneiro(itemSelecionado)}>
                Mover para Janeiro
              </button>
              <button type="button" class="btn-rapido" onclick={() => executarPausar(itemSelecionado)}>
                Pausar
              </button>
              {#each equipe as destino (destino.id)}
                <button
                  type="button"
                  class="btn-destino"
                  onclick={() => executarTrocaDono(itemSelecionado, destino.nome)}
                >
                  Atribuir a {destino.nome.split(' ')[0]} ({destino.percentualUso}%)
                </button>
              {/each}
            </div>
          </div>
        {/if}
      </div>
    {/if}
  </div>

  <dl class="legenda-regua" aria-label="Como ler a régua">
    {#each legendaRegua as item (item.rotulo)}
      <div class="item-legenda">
        <dt>
          {#if item.tipo === 'traco'}
            <span class="traco-limite"></span>
          {:else}
            <span class="amostra amostra-{item.tipo}"></span>
          {/if}
          {item.rotulo}
        </dt>
        <dd>{item.texto}</dd>
      </div>
    {/each}
  </dl>
</div>

<style>
  .regua-blocos
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-16);
    min-width: 0;
  }

  .topo-regua
  {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-start;
    gap: var(--space-8);
  }

  .titulo-regua
  {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    font-weight: 600;
    color: var(--color-ink);
  }

  .subtitulo-regua
  {
    margin: var(--space-4) 0 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-muted);
  }

  .legenda-regua
  {
    margin: 0;
    padding-top: var(--space-12);
    border-top: 1px solid var(--color-line);
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: var(--space-8) var(--space-16);
    font-family: var(--font-ui);
    font-size: var(--font-size-2xs);
    color: var(--color-muted);
  }

  .item-legenda dt
  {
    display: inline-flex;
    align-items: center;
    gap: var(--space-4);
    font-weight: 600;
    color: var(--color-ink);
  }

  .item-legenda dd
  {
    margin: var(--space-4) 0 0;
    line-height: 1.4;
  }

  .amostra
  {
    width: 9px;
    height: 9px;
    border-radius: var(--radius-xs);
    display: inline-block;
  }

  .amostra-dez { background: var(--color-accent); }
  .amostra-estouro { background: var(--color-danger); }
  .amostra-p2 { background: var(--color-warn); }

  .traco-limite
  {
    width: 2px;
    height: 11px;
    background: var(--color-ink);
    display: inline-block;
  }

  .lista-pessoas
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-12);
  }

  .linha-pessoa,
  .linha-sem-dono
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    padding-bottom: var(--space-12);
    border-bottom: 1px solid var(--color-line);
  }

  .linha-pessoa:last-child,
  .linha-sem-dono:last-child
  {
    padding-bottom: 0;
    border-bottom: 0;
  }

  .cabecalho-pessoa
  {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--space-8);
  }

  .nome-pessoa
  {
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    font-weight: 600;
    color: var(--color-ink);
  }

  .numeros-pessoa
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--color-muted);
  }

  .numeros-pessoa.ok { color: var(--color-ok); }
  .numeros-pessoa.alerta { color: var(--color-warn); }
  .numeros-pessoa.estouro { color: var(--color-danger); }

  .svg-barra-pessoa
  {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }

  .trilha-barra
  {
    fill: var(--color-field);
    stroke: var(--color-line);
    stroke-width: 1;
  }

  .rotulo-vazio
  {
    font-family: var(--font-ui);
    font-size: var(--font-size-2xs);
    fill: var(--color-muted);
  }

  .grupo-bloco
  {
    cursor: pointer;
  }

  .grupo-bloco:focus-visible
  {
    outline: none;
  }

  .rect-bloco
  {
    transition: opacity var(--motion-fast) var(--motion-ease);
  }

  .grupo-bloco:hover .rect-bloco
  {
    opacity: 0.88;
  }

  .onda-dezembro { fill: var(--color-accent); }
  .barra-risco { fill: var(--color-danger); }
  .barra-alerta { fill: var(--color-warn); }

  .borda-ativa
  {
    stroke: var(--color-ink);
    stroke-width: 2;
  }

  .rotulo-corte
  {
    font-family: var(--font-ui);
    font-size: var(--font-size-2xs);
    fill: var(--color-muted);
  }

  .texto-bloco
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    font-weight: 600;
    fill: var(--color-on-danger);
    pointer-events: none;
    font-variant-numeric: tabular-nums;
  }

  .texto-bloco.texto-escuro
  {
    fill: var(--color-on-accent);
  }

  .linha-guia-forte
  {
    stroke: var(--color-ink);
    stroke-width: 1.8;
    stroke-dasharray: 3 2;
    pointer-events: none;
  }

  .acao-bloco-inline
  {
    margin-top: var(--space-4);
    padding: var(--space-8) var(--space-12);
    background: var(--color-field);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
  }

  .info-bloco-inline
  {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-4);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-ink);
  }

  .mono-id
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    font-weight: 600;
  }

  .titulo-inline
  {
    font-weight: 600;
  }

  .meta-inline
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
  }

  .botoes-inline,
  .destinos-dono
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-8);
  }

  .btn-rapido,
  .btn-destino
  {
    height: 28px;
    padding: 0 var(--space-8);
    background: var(--color-surface);
    color: var(--color-ink);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    font-weight: 600;
    cursor: pointer;
  }

  .btn-rapido:hover,
  .btn-destino:hover
  {
    background: var(--color-hover);
    border-color: var(--color-ink);
  }

  .btn-rapido.ativo,
  .btn-destino
  {
    border-color: var(--color-accent);
    background: var(--marca-suave);
  }

  .btn-fechar
  {
    height: 28px;
    padding: 0 var(--space-8);
    background: transparent;
    color: var(--color-muted);
    border: 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    cursor: pointer;
  }

  .btn-fechar:hover
  {
    color: var(--color-ink);
    text-decoration: underline;
  }

  .rotulo-destino
  {
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-muted);
  }

  .chips-sem-dono
  {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-8);
  }

  .bloco-orfao
  {
    display: inline-flex;
    align-items: center;
    gap: var(--space-8);
    padding: var(--space-4) var(--space-8);
    background: var(--color-field);
    color: var(--color-ink);
    border: 1px solid var(--color-warn);
    border-radius: var(--radius-control);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    cursor: pointer;
  }

  .bloco-orfao.ativo
  {
    background: var(--alerta-fundo);
    border-color: var(--color-ink);
  }
</style>
