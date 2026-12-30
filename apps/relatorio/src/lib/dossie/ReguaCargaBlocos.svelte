<script lang="ts">
  import { semAcento } from '@supervisao/core';
  import { tituloLimpoDemanda } from './guiaDossie.ts';
  import { legendaReguaCarga, cabeAoResponsavel, mesmoResponsavelDossie, type CargaPessoaAgente } from './agenteDecisao.ts';
  import { formatarDataBrDossie } from './parserAvantExpandido.ts';
  import { itemForaDaCargaAtiva, type ItemDossie, type ParametrosSimulacao } from './typesDossie.ts';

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
    if (itemForaDaCargaAtiva(item)) return false;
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
    return maior * 1.06;
  });

  interface BlocoRender
  {
    item: ItemDossie;
    horasProj: number;
    larguraPct: number;
    tom: 'dezembro' | 'estouro' | 'p2';
    rotuloCurto: string;
  }

  interface LinhaPessoaBlocos
  {
    pessoa: CargaPessoaAgente;
    pctLimite: number;
    alinhamentoLimite: 'inicio' | 'centro' | 'fim';
    blocos: BlocoRender[];
    excessoHoras: number;
  }

  const linhasEquipe = $derived.by((): LinhaPessoaBlocos[] =>
  {
    return equipe.map((pessoa) =>
    {
      const pctLimite = Math.min(98, Math.max(2, Math.round((pessoa.capacidadeSaudavelHoras / escalaMaxHoras) * 1000) / 10));
      const alinhamentoLimite: LinhaPessoaBlocos['alinhamentoLimite'] = pctLimite <= 16
        ? 'inicio'
        : pctLimite >= 84
          ? 'fim'
          : 'centro';

      const ativos = itens
        .filter((item) => contaNaBarraAtiva(item) && cabeAoResponsavel(item.responsavel, pessoa.nome))
        .sort((a, b) =>
        {
          const pa = pesoOrdemBloco(a);
          const pb = pesoOrdemBloco(b);
          if (pa !== pb) return pa - pb;
          return (a.vencimento ?? '9999-12-31').localeCompare(b.vencimento ?? '9999-12-31')
            || a.codigo.localeCompare(b.codigo);
        });

      let horasAcumuladas = 0;
      const blocos: BlocoRender[] = [];

      for (const item of ativos)
      {
        const horasProj = Math.max(0.5, Math.round((item.horasNominais ?? 1) * parametros.fatorMargem * 10) / 10);
        horasAcumuladas += horasProj;
        const larguraPct = Math.max(1.5, Math.round((horasProj / escalaMaxHoras) * 1000) / 10);

        let tom: BlocoRender['tom'] = 'dezembro';
        if (ehVazamentoAtivo(item) && item.onda !== 'dezembro' && item.onda !== 'estabilizacao')
        {
          tom = 'p2';
        }
        else if (horasAcumuladas > pessoa.capacidadeSaudavelHoras + 0.2)
        {
          tom = 'estouro';
        }

        const comHoras = `${item.codigo} · ${fmt(horasProj)}h`;
        const rotuloCurto = larguraPct >= 14 ? comHoras : larguraPct >= 7 ? item.codigo : '';

        blocos.push({
          item,
          horasProj,
          larguraPct,
          tom,
          rotuloCurto,
        });
      }

      const excessoHoras = Math.max(
        0,
        Math.round((pessoa.horasProjetadasAtivas - pessoa.capacidadeSaudavelHoras) * 10) / 10,
      );

      return {
        pessoa,
        pctLimite,
        alinhamentoLimite,
        blocos,
        excessoHoras,
      };
    });
  });

  const itensSemDonoDezembro = $derived(
    itens.filter((i) => !itemForaDaCargaAtiva(i) && Boolean(i.semResponsavel) && (i.onda === 'dezembro' || i.onda === 'estabilizacao')),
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
    <h2 class="titulo-regua">{(linhasEquipe[0]?.pessoa.semanas ?? 1) > 1 ? 'Carga do mês por pessoa' : 'Carga semanal por pessoa'}</h2>
  </header>

  <div class="lista-pessoas">
    {#each linhasEquipe as linha (linha.pessoa.id)}
      {@const selecionadaNestaPessoa = Boolean(
        itemSelecionado && cabeAoResponsavel(itemSelecionado.responsavel, linha.pessoa.nome),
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

        <!-- eslint-disable-next-line svelte/no-inline-styles -- a posição marca a fração medida do corte saudável -->
        <div class="regua-visual" style:--pct-limite={`${linha.pctLimite}%`}>
          <div class="faixa-limite" aria-hidden="true">
            <span class="rotulo-limite" data-alinha={linha.alinhamentoLimite}>
              Limite saudável {fmt(linha.pessoa.capacidadeSaudavelHoras)}h
            </span>
          </div>

          <div
            class="barra-trilha"
            role="group"
            aria-label={`Barra de capacidade de ${linha.pessoa.nome}: ${fmt(linha.pessoa.horasProjetadasAtivas)} horas de ${fmt(linha.pessoa.capacidadeSaudavelHoras)} horas saudáveis`}
          >
            <div class="fundo-saudavel" aria-hidden="true"></div>

            {#if linha.blocos.length === 0}
              <span class="rotulo-vazio">Sem demandas ativas nesta janela</span>
            {:else}
              <div class="blocos-flex">
                {#each linha.blocos as bloco (bloco.item.codigo)}
                  {@const ativo = codigoSelecionado === bloco.item.codigo}
                  <!-- eslint-disable-next-line svelte/no-inline-styles -- a largura representa a fração proporcional de horas -->
                  <button style:--largura-bloco={`${bloco.larguraPct}%`}
                    type="button"
                    class="bloco-barra"
                    class:onda-dezembro={bloco.tom === 'dezembro'}
                    class:barra-risco={bloco.tom === 'estouro'}
                    class:barra-alerta={bloco.tom === 'p2'}
                    class:selecionado={ativo}
                    aria-pressed={ativo}
                    aria-label={`${bloco.item.codigo}: ${bloco.item.titulo} (${fmt(bloco.horasProj)}h projetadas)`}
                    title={`${bloco.item.codigo}: ${bloco.item.titulo} · ${fmt(bloco.horasProj)}h proj. (${fmt(bloco.item.horasNominais ?? 0)}h nom.) · Prazo: ${formatarDataBrDossie(bloco.item.vencimento) || 'Sem data'}`}
                    onclick={() => selecionarBloco(bloco.item.codigo)}
                  >
                    {#if bloco.rotuloCurto}
                      <span class="texto-bloco">{bloco.rotuloCurto}</span>
                    {/if}
                  </button>
                {/each}
              </div>
            {/if}

            <span class="linha-limite" aria-hidden="true"></span>
          </div>
        </div>

        {#if linha.blocos.length > 0}
          <ul class="tarefas-pessoa" aria-label={`Tarefas de ${linha.pessoa.nome} na barra`}>
            {#each linha.blocos as bloco (bloco.item.codigo)}
              <li>
                <span class="amostra amostra-{bloco.tom === 'dezembro' ? 'dez' : bloco.tom}" aria-hidden="true"></span>
                <span class="mono-id">{bloco.item.codigo}</span>
                <span class="nome-tarefa" title={bloco.item.titulo}>{tituloLimpoDemanda(bloco.item.titulo)}</span>
                <span class="meta-inline">{fmt(bloco.horasProj)}h</span>
              </li>
            {/each}
          </ul>
        {/if}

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
                Mover para próxima janela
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
          <span class="nome-pessoa">Sem responsável na janela ({itensSemDonoDezembro.length})</span>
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
                Mover para próxima janela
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
          {item.tipo === 'dez' ? 'Janela atual' : item.tipo === 'estouro' ? 'Estouro' : item.tipo === 'p2' ? 'Futuro/Espera' : 'Corte saudável'}
        </dt>
      </div>
    {/each}
  </dl>
</div>

<style>
  .regua-blocos
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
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

  .legenda-regua
  {
    margin: 0;
    padding-top: var(--space-8);
    border-top: 1px solid var(--color-line);
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-8) var(--space-12);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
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

  .amostra
  {
    width: 10px;
    height: 10px;
    border-radius: var(--radius-xs);
    display: inline-block;
  }

  .amostra-dez { background: var(--color-accent); }
  .amostra-estouro { background: var(--color-danger); }
  .amostra-p2 { background: var(--color-warn); }

  .traco-limite
  {
    width: 2px;
    height: 12px;
    background: var(--color-ink);
    display: inline-block;
  }

  .lista-pessoas
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
  }

  .linha-pessoa,
  .linha-sem-dono
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    padding-bottom: var(--space-8);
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
    flex-wrap: wrap;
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
    font-size: var(--font-size-sm);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--color-muted);
  }

  .numeros-pessoa.ok { color: var(--color-ok); }
  .numeros-pessoa.alerta { color: var(--color-warn); }
  .numeros-pessoa.estouro { color: var(--color-danger); }

  .regua-visual
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    width: 100%;
    min-width: 0;
  }

  .faixa-limite
  {
    position: relative;
    height: 18px;
    width: 100%;
  }

  .rotulo-limite
  {
    position: absolute;
    bottom: 0;
    left: var(--pct-limite);
    transform: translateX(-50%);
    white-space: nowrap;
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
    color: var(--color-muted);
  }

  .rotulo-limite[data-alinha='inicio']
  {
    left: 0;
    transform: none;
  }

  .rotulo-limite[data-alinha='fim']
  {
    left: auto;
    right: 0;
    transform: none;
  }

  .barra-trilha
  {
    position: relative;
    display: flex;
    align-items: center;
    width: 100%;
    height: 28px;
    border-radius: var(--radius-control);
    background: transparent;
  }

  .fundo-saudavel
  {
    position: absolute;
    inset: 0 auto 0 0;
    width: var(--pct-limite);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    background: var(--color-field);
    pointer-events: none;
  }

  .rotulo-vazio
  {
    position: relative;
    padding-left: var(--space-8);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
    color: var(--color-muted);
  }

  .blocos-flex
  {
    position: relative;
    display: flex;
    align-items: stretch;
    gap: 2px;
    width: 100%;
    height: 100%;
    min-width: 0;
  }

  .bloco-barra
  {
    flex: 0 1 var(--largura-bloco);
    display: inline-flex;
    align-items: center;
    min-width: 10px;
    height: 100%;
    padding: 0 var(--space-4);
    border: 0;
    border-radius: var(--radius-control);
    overflow: hidden;
    cursor: pointer;
    transition: opacity var(--motion-fast) var(--motion-ease);
  }

  .bloco-barra:hover
  {
    opacity: 0.88;
  }

  .bloco-barra:focus-visible
  {
    outline: 2px solid var(--color-ink);
    outline-offset: 1px;
  }

  .bloco-barra.onda-dezembro
  {
    background: var(--color-accent);
    color: var(--color-on-accent);
  }

  .bloco-barra.barra-risco
  {
    background: var(--color-danger);
    color: var(--color-on-danger);
  }

  .bloco-barra.barra-alerta
  {
    background: var(--color-warn);
    color: var(--color-on-accent);
  }

  .bloco-barra.selecionado
  {
    outline: 2px solid var(--color-ink);
    outline-offset: -2px;
  }

  .texto-bloco
  {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--font-mono);
    font-size: var(--font-size-sm);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    line-height: 1;
  }

  .linha-limite
  {
    position: absolute;
    top: -3px;
    bottom: -3px;
    left: var(--pct-limite);
    width: 0;
    border-left: 2px dashed var(--color-ink);
    pointer-events: none;
  }

  .tarefas-pessoa
  {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr));
    gap: var(--space-4) var(--space-16);
    margin: 0;
    padding: 0;
    list-style: none;
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
    color: var(--color-ink);
  }

  .tarefas-pessoa li
  {
    display: grid;
    grid-template-columns: auto auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-8);
  }

  .nome-tarefa
  {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
    font-size: var(--font-size-sm);
    color: var(--color-ink);
  }

  .mono-id
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-sm);
    font-weight: 600;
  }

  .titulo-inline
  {
    font-weight: 600;
  }

  .meta-inline
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-sm);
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
    min-height: var(--size-control);
    padding: 0 var(--space-12);
    background: var(--color-surface);
    color: var(--color-ink);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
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
    min-height: var(--size-control);
    padding: 0 var(--space-8);
    background: transparent;
    color: var(--color-muted);
    border: 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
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
    font-size: var(--font-size-sm);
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
    min-height: var(--size-control);
    padding: var(--space-4) var(--space-8);
    background: var(--color-field);
    color: var(--color-ink);
    border: 1px solid var(--color-warn);
    border-radius: var(--radius-control);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
    cursor: pointer;
  }

  .bloco-orfao.ativo
  {
    background: var(--alerta-fundo);
    border-color: var(--color-ink);
  }
</style>
