<script lang="ts">
  import type { CardSnapshot, Pessoa } from '@supervisao/core';
  import EscreverComIa from '#lib/EscreverComIa.svelte';
  import { demandaNaCarga, horasTexto, tomDaPessoa, type LeituraViva } from './leitura.ts';

  let {
    cards,
    pessoas,
    leitura,
    aoCampo,
    aoHoras,
    aoDescricaoEtapa,
    aoRemover,
  }: {
    cards: CardSnapshot[];
    pessoas: Pessoa[];
    leitura: LeituraViva;
    aoCampo: (codigo: string, parcial: Partial<CardSnapshot>) => void;
    aoHoras: (codigo: string, valor: string) => void;
    aoDescricaoEtapa: (codigo: string, ordem: number, descricao: string) => void;
    aoRemover: (codigo: string) => void;
  } = $props();

  let filtro = $state('todas');
  let abertas = $state<string[]>([]);
  let textos = $state<Record<string, boolean>>({});
  let confirmar = $state<string | null>(null);

  const nome = (id?: string) => pessoas.find((p) => p.id === id)?.nome ?? id ?? 'Sem responsável';
  const primeiro = (id?: string) => nome(id).split(' ')[0] ?? 'Sem responsável';
  const dono = (c: CardSnapshot) => c.responsavelEtapaAtual ?? c.responsaveis[0] ?? '';
  const emRisco = (c: CardSnapshot) => c.ritmoPainel === 'em_risco' || c.ritmoPainel === 'atrasado' || (c.motivosRisco?.length ?? 0) > 0;
  const prazo = (c: CardSnapshot) =>
  {
    const iso = c.previsao ?? c.vencimento;
    return iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '—';
  };
  const ativas = $derived(cards.filter(demandaNaCarga));
  const pessoasNaLista = $derived([...new Map(ativas.map((c) => [dono(c) || 'sem', primeiro(dono(c))])).entries()]);
  const visiveis = $derived(ativas.filter((c) =>
  {
    if (filtro === 'risco') return emRisco(c);
    if (filtro === 'todas') return true;
    return (dono(c) || 'sem') === filtro;
  }));
  const todasAbertas = $derived(visiveis.length > 0 && visiveis.every((c) => abertas.includes(c.codigo)));

  const instrucao = 'Corrija ortografia e clareza. Enxugue para linguagem executiva. Devolva primeiro o porquê em uma linha, depois as ações começando com "- ". Use somente o texto recebido. Não invente prazo, pessoa, entrega ou número.';

  function alternar(codigo: string)
  {
    abertas = abertas.includes(codigo) ? abertas.filter((id) => id !== codigo) : [...abertas, codigo];
  }

  function alternarTudo()
  {
    abertas = todasAbertas ? [] : visiveis.map((c) => c.codigo);
  }

  function fatosDaSemana()
  {
    return ativas.map((c) => `${c.codigo} | ${c.titulo ?? ''} | porquê: ${c.porque ?? c.descricaoCompleta ?? ''}`).join('\n');
  }

  function aplicarSemana(texto: string)
  {
    for (const linha of texto.split('\n'))
    {
      const achou = linha.match(/^([A-Z][A-Z0-9]*-\d+)\s*:\s*(.+)$/);
      if (achou?.[1] && achou[2]) aoCampo(achou[1], { porque: achou[2].trim() });
    }
  }

  function aplicarDemanda(card: CardSnapshot, texto: string)
  {
    const linhas = texto.split('\n').map((l) => l.trim()).filter(Boolean);
    const porque = linhas.find((l) => !l.startsWith('-')) ?? linhas[0];
    if (porque) aoCampo(card.codigo, { porque: porque.replace(/^porqu[eê]:\s*/i, '') });
    const acoes = linhas.filter((l) => l.startsWith('-')).map((l) => l.replace(/^-\s*/, ''));
    (card.etapas ?? []).forEach((etapa, i) =>
    {
      if (acoes[i]) aoDescricaoEtapa(card.codigo, etapa.ordem, acoes[i]!);
    });
  }
</script>

<section class="lista">
  <header>
    <div>
      <h2>Demandas da semana</h2>
      <p>{visiveis.length} de {ativas.length} na tela.</p>
      {#if leitura.demandas}
        <p class="esforco">
          <span>{horasTexto(leitura.horas)}h de esforço</span>
          {#each leitura.pessoas as fatia, i (fatia.id)}
            {#if fatia.horas > 0}
              <span><i style:background={tomDaPessoa(i)}></i>{fatia.nome.split(' ')[0]} {horasTexto(fatia.horas)}h</span>
            {/if}
          {/each}
        </p>
        <div class="faixa" aria-hidden="true">
          {#each leitura.pessoas as fatia, i (fatia.id)}
            {#if fatia.horas > 0}
              <span style:width={`${leitura.horas ? (fatia.horas / leitura.horas) * 100 : 0}%`} style:background={tomDaPessoa(i)}></span>
            {/if}
          {/each}
        </div>
      {/if}
    </div>
    <EscreverComIa compacto rotuloBotao="Organizar textos da semana" instrucao="Para cada demanda, reescreva só o porquê em uma linha. Formato: CODIGO: texto. Não invente demanda, prazo, pessoa ou entrega." fatos={fatosDaSemana} aceitar={aplicarSemana} />
  </header>

  <div class="filtros" role="toolbar" aria-label="Filtrar demandas">
    <button type="button" class:ativo={filtro === 'todas'} onclick={() => (filtro = 'todas')}>Todas ({ativas.length})</button>
    <button type="button" class:ativo={filtro === 'risco'} onclick={() => (filtro = 'risco')}>Em risco ({ativas.filter(emRisco).length})</button>
    {#each pessoasNaLista as [id, rotulo] (id)}
      <button type="button" class:ativo={filtro === id} onclick={() => (filtro = id)}>{rotulo} ({ativas.filter((c) => (dono(c) || 'sem') === id).length})</button>
    {/each}
    <button type="button" class="tudo" onclick={alternarTudo}>{todasAbertas ? 'Recolher tudo' : 'Expandir tudo'}</button>
  </div>

  {#if !visiveis.length}
    <p class="vazio">Nenhuma demanda neste filtro.</p>
  {/if}

  <div class="rolagem">
    {#each visiveis as card (card.codigo)}
      {@const aberta = abertas.includes(card.codigo)}
      <article class:aberta>
        <button type="button" class="linha" aria-expanded={aberta} onclick={() => alternar(card.codigo)}>
          <svg class:aberta viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3.5 4.5 4.5L6 12.5" /></svg>
          <b>{card.codigo}</b>
          <span class="titulo">{card.titulo || 'Sem título'}</span>
          <span class="pessoa">{primeiro(dono(card))}</span>
          <span class="horas">{card.horasEstimadas ? `${card.horasEstimadas}h` : '—'}</span>
          <span class="prazo">{prazo(card)}</span>
          {#if emRisco(card)}<span class="risco">{card.motivosRisco?.[0] ?? 'Em risco'}</span>{:else}<span></span>{/if}
        </button>
        {#if aberta}
          <div class="corpo">
            <div class="acoes-card">
              <span>{card.etapas?.length ?? 0} etapas</span>
              <div class="botoes">
              {#if confirmar === card.codigo}
                <button type="button" class="excluir" onclick={() => { aoRemover(card.codigo); confirmar = null; abertas = abertas.filter((id) => id !== card.codigo); }}>Confirmar exclusão</button>
                <button type="button" class="ver" onclick={() => (confirmar = null)}>Cancelar</button>
              {:else}
                <button type="button" class="excluir" onclick={() => (confirmar = card.codigo)}>Excluir demanda</button>
              {/if}
              <EscreverComIa
                compacto
                rotuloBotao="Organizar demanda com IA"
                {instrucao}
                fatos={() => `${card.codigo} ${card.titulo ?? ''}\nPor quê: ${card.porque ?? card.descricaoCompleta ?? ''}\nEtapas:\n${(card.etapas ?? []).map((e) => `- ${e.nome}: ${e.descricao ?? ''}`).join('\n')}`}
                aceitar={(t) => aplicarDemanda(card, t)}
              />
              </div>
            </div>
            <div class="campos">
              <label>Título
                <input class="ui-control" value={card.titulo ?? ''} onchange={(e) => aoCampo(card.codigo, { titulo: e.currentTarget.value })} />
              </label>
              <label>Responsável
                <select class="ui-control" value={dono(card)} onchange={(e) => aoCampo(card.codigo, { responsavelEtapaAtual: e.currentTarget.value, responsaveis: e.currentTarget.value ? [e.currentTarget.value] : [] })}>
                  <option value="">Sem responsável</option>
                  {#each pessoas as pessoa (pessoa.id)}<option value={pessoa.id}>{pessoa.nome}</option>{/each}
                </select>
              </label>
              <label>Horas
                <input
                  class="ui-control"
                  type="number"
                  step="0.5"
                  min="0"
                  value={card.horasEstimadas ?? ''}
                  oninput={(e) => { const v = e.currentTarget.value; if (/^\d+(\.\d+)?$/.test(v)) aoHoras(card.codigo, v); }}
                  onchange={(e) => { const v = e.currentTarget.value; if (v === '' || /^\d+(\.\d+)?$/.test(v)) aoHoras(card.codigo, v === '' ? '0' : v); }}
                />
              </label>
              <label>Prazo
                <input class="ui-control" type="date" value={card.previsao ?? card.vencimento ?? ''} onchange={(e) => aoCampo(card.codigo, { previsao: e.currentTarget.value || undefined })} />
              </label>
            </div>
            <label class="bloco">Por quê vamos fazer
              <textarea class="ui-control" rows="2" value={card.porque ?? ''} oninput={(e) => aoCampo(card.codigo, { porque: e.currentTarget.value })}></textarea>
            </label>
            <div class="bloco">
              <span>Etapas e ações</span>
              {#if card.etapas?.length}
                <ul>
                  {#each card.etapas as etapa (etapa.ordem)}
                    {@const chave = `${card.codigo}-${etapa.ordem}`}
                    <li class:feita={etapa.situacao === 'concluida'}>
                      <b>{etapa.ordem}. {etapa.nome}</b>
                      {#if etapa.descricao}
                        <p class:cortado={!textos[chave]}>{etapa.descricao}</p>
                        <button type="button" class="ver" onclick={() => (textos[chave] = !textos[chave])}>{textos[chave] ? 'recolher' : 'ver tudo'}</button>
                      {/if}
                    </li>
                  {/each}
                </ul>
              {:else}
                <p class="vazio">Sem etapas lidas.</p>
              {/if}
            </div>
          </div>
        {/if}
      </article>
    {/each}
  </div>
</section>

<style>
  .lista { display: grid; gap: 10px; margin-top: 16px; }
  header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: end; gap: 12px; }
  h2 { margin: 0; font-size: var(--font-size-md); }
  header p, .vazio { margin: 2px 0 0; color: var(--t-3); font-size: var(--font-size-ui); }
  .esforco { display: flex; flex-wrap: wrap; gap: 4px 10px; color: var(--t-2); font-variant-numeric: tabular-nums; }
  .esforco i { display: inline-block; width: 8px; height: 8px; margin-right: 4px; border-radius: var(--radius-xs); }
  .faixa { display: flex; height: 6px; margin-top: 6px; overflow: hidden; border-radius: var(--radius-pill); background: var(--s-hover); }
  .faixa span { height: 100%; transition: width var(--motion-normal) var(--motion-ease); }
  .filtros { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .filtros button
  {
    min-height: 28px;
    padding: 2px 8px;
    border: 1px solid var(--l-divisor);
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--t-2);
    font-size: var(--font-size-xs);
  }
  .filtros button.ativo { border-color: var(--l-forte); background: var(--s-hover); color: var(--t-1); }
  .filtros .tudo { margin-left: auto; border-radius: var(--raio-controle); }
  .rolagem { border: 1px solid var(--l-divisor); border-radius: var(--raio); background: var(--s-painel); overflow: hidden; }
  article + article { border-top: 1px solid var(--l-divisor); }
  .linha
  {
    width: 100%;
    height: 46px;
    display: grid;
    grid-template-columns: 16px 78px minmax(0, 1fr) 96px 48px 52px max-content;
    align-items: center;
    gap: 8px;
    padding: 0 12px;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: var(--t-1);
    text-align: left;
  }
  .linha:hover { background: var(--s-hover); }
  article.aberta > .linha { background: var(--s-elevada); }
  svg { width: 14px; height: 14px; fill: none; stroke: var(--t-3); stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
  svg.aberta { transform: rotate(90deg); }
  b { font-family: var(--fonte-mono); font-size: var(--font-size-sm); font-weight: 600; }
  .titulo, .pessoa, .horas, .prazo { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--font-size-ui); }
  .pessoa, .horas, .prazo { color: var(--t-2); font-variant-numeric: tabular-nums; }
  .horas, .prazo { font-family: var(--fonte-mono); font-size: var(--font-size-xs); text-align: right; }
  .risco { padding: 2px 6px; border-radius: var(--radius-pill); background: var(--alerta-fundo); color: var(--alerta); font-size: var(--font-size-2xs); }
  .corpo { display: grid; gap: 10px; padding: 12px 12px 14px 36px; background: var(--s-canvas); }
  .acoes-card, .botoes { display: flex; justify-content: space-between; align-items: center; gap: 8px; color: var(--t-3); font-size: var(--font-size-sm); }
  .botoes { margin-left: auto; }
  .excluir { padding: 2px 8px; border: 1px solid var(--erro-fundo); border-radius: var(--raio-controle); background: transparent; color: var(--erro); font-size: var(--font-size-xs); }
  .campos { display: grid; grid-template-columns: 1.4fr 1.1fr 0.5fr 0.8fr; gap: 8px; }
  label, .bloco { display: grid; gap: 4px; color: var(--t-2); font-size: var(--font-size-sm); font-weight: 600; }
  ul { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; font-weight: 400; }
  li b { font-family: var(--fonte-ui); font-size: var(--font-size-ui); }
  li p { margin: 2px 0 0; color: var(--t-2); font-size: var(--font-size-ui); line-height: 1.4; }
  .cortado
  {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .feita { color: var(--t-3); }
  .ver { justify-self: start; padding: 0; border: 0; background: transparent; color: var(--t-3); font-size: var(--font-size-xs); }
  .ver:hover { color: var(--t-1); }
  @media (width <= 800px)
  {
    .linha { grid-template-columns: 16px 70px minmax(0, 1fr) max-content; height: auto; min-height: 46px; padding: 8px 12px; }
    .pessoa, .horas, .prazo { display: none; }
    .campos, .corpo { grid-template-columns: 1fr; padding-left: 12px; }
  }
</style>
