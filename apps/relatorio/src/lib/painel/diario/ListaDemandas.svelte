<script lang="ts">
  import type { CardSnapshot, Pessoa } from '@supervisao/core';
  import EscreverComIa from '#lib/EscreverComIa.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import { tituloLimpoDemanda } from '#lib/dossie/guiaDossie.ts';
  import { prazoDoCard } from '#lib/prazoAvant.ts';
  import { SEM_RESPONSAVEL, acharPessoa, demandaNaCarga, donoDoCard, horasTexto, type LeituraViva } from './leitura.ts';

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

  let busca = $state('');
  let quem = $state('');
  let soRisco = $state(false);
  let abertaId = $state<string | null>(null);
  let textos = $state<Record<string, boolean>>({});
  let confirmar = $state<string | null>(null);

  const dono = (c: CardSnapshot) =>
  {
    const bruto = donoDoCard(c) ?? '';
    return acharPessoa(bruto, pessoas)?.id ?? bruto;
  };
  const nome = (id?: string) => (id ? acharPessoa(id, pessoas)?.nome ?? id : 'Sem responsável');
  const emRisco = (c: CardSnapshot) => c.ritmoPainel === 'em_risco' || c.ritmoPainel === 'atrasado' || (c.motivosRisco?.length ?? 0) > 0;
  const motivoRisco = (c: CardSnapshot) => c.motivosRisco?.join(', ') || (c.ritmoPainel === 'atrasado' ? 'Atrasada' : 'Em risco');
  const prazo = (c: CardSnapshot) =>
  {
    const iso = prazoDoCard(c);
    return iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '';
  };
  // na lista o título aparece sem código, marcação nem travessão; o campo de edição guarda o original
  const titulo = (c: CardSnapshot) => (c.titulo ? tituloLimpoDemanda(c.titulo).replace(/\s*[\u2013\u2014]\s*/g, ' - ') : 'Sem título');
  const feitas = (c: CardSnapshot) => (c.etapas ?? []).filter((e) => e.situacao === 'concluida').length;
  const etapaAgora = (c: CardSnapshot) => c.etapas?.find((e) => e.situacao === 'rodando') ?? c.etapas?.find((e) => e.situacao !== 'concluida');
  const SITUACAO_ETAPA = { nao_iniciada: 'A fazer', rodando: 'Em andamento', concluida: 'Feita', outra: '' };

  const ativas = $derived(cards.filter(demandaNaCarga));
  const donosNaLista = $derived([...new Set(ativas.map(dono))].sort((a, b) => nome(a).localeCompare(nome(b), 'pt')));
  const visiveis = $derived(ativas.filter((c) =>
  {
    if (soRisco && !emRisco(c)) return false;
    if (quem && (dono(c) || 'sem') !== quem) return false;
    const termo = busca.trim().toLowerCase();
    return !termo || `${c.codigo} ${c.titulo ?? ''}`.toLowerCase().includes(termo);
  }));

  let gruposAbertos = $state<Record<string, boolean>>({});
  const filtrando = $derived(!!busca.trim() || !!quem || soRisco);
  const grupos = $derived(donosNaLista
    .map((id) => ({
      id,
      carga: leitura.pessoas.find((p) => p.id === id) ?? leitura.pessoas.find((p) => p.id === SEM_RESPONSAVEL),
      cards: visiveis.filter((c) => dono(c) === id).sort((a, b) => Number(emRisco(b)) - Number(emRisco(a)) || (prazo(a) ? 0 : 1) - (prazo(b) ? 0 : 1)),
    }))
    .filter((grupo) => grupo.cards.length));
  // ao filtrar, tudo que sobrou abre; sem filtro, só a primeira pessoa
  const grupoAberto = (id: string, indice: number) => gruposAbertos[id] ?? (filtrando || indice === 0);
  const aoFiltrar = () => { gruposAbertos = {}; };

  const instrucao = 'Corrija ortografia e clareza. Enxugue para linguagem executiva. Devolva primeiro o porquê em uma linha, depois as ações começando com "- ". Use somente o texto recebido. Não invente prazo, pessoa, entrega ou número.';

  function alternar(codigo: string)
  {
    abertaId = abertaId === codigo ? null : codigo;
    confirmar = null;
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
      <h2>Demandas do arquivo</h2>
      <p>{ativas.length} abertas, {horasTexto(leitura.horas)}h no total. Clique em uma para corrigir.</p>
    </div>
    <EscreverComIa compacto rotuloBotao="Organizar textos com IA" instrucao="Para cada demanda, reescreva só o porquê em uma linha. Formato: CODIGO: texto. Não invente demanda, prazo, pessoa ou entrega." fatos={fatosDaSemana} aceitar={aplicarSemana} />
  </header>

  <div class="filtros">
    <input class="ui-control" type="search" aria-label="Buscar demanda" placeholder="Buscar por código ou título" bind:value={busca} oninput={aoFiltrar} />
    <select class="ui-control" aria-label="Filtrar por responsável" bind:value={quem} onchange={aoFiltrar}>
      <option value="">Todas as pessoas</option>
      {#each donosNaLista as id (id)}
        <option value={id || 'sem'}>{nome(id)} ({ativas.filter((c) => dono(c) === id).length})</option>
      {/each}
    </select>
    <label class="so-risco"><input type="checkbox" bind:checked={soRisco} onchange={aoFiltrar} /> Só em risco ({ativas.filter(emRisco).length})</label>
  </div>

  {#if visiveis.length}
    <div class="grupos">
    {#each grupos as grupo, indice (grupo.id)}
      {@const grupoVisivel = grupoAberto(grupo.id, indice)}
      {@const riscos = grupo.cards.filter(emRisco).length}
      <section class="grupo" aria-label={nome(grupo.id)}>
      <button type="button" class="pessoa" aria-expanded={grupoVisivel} onclick={() => (gruposAbertos[grupo.id] = !grupoVisivel)}>
        <svg class:aberta={grupoVisivel} viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3.5 4.5 4.5L6 12.5" /></svg>
        <span class="nome">{nome(grupo.id)}</span>
        <span class="contagem">{grupo.cards.length} {grupo.cards.length === 1 ? 'demanda' : 'demandas'}{#if riscos}, <span class="risco">{riscos} em risco</span>{/if}</span>
        {#if grupo.carga}
          <span class="carga" class:acima={grupo.carga.capacidade > 0 && grupo.carga.horas > grupo.carga.capacidade}>{horasTexto(grupo.carga.horas)}h{grupo.carga.capacidade > 0 ? ` de ${horasTexto(grupo.carga.capacidade)}h` : ''}</span>
        {/if}
      </button>
      {#if grupoVisivel}
      {#each grupo.cards as card (card.codigo)}
        {@const aberta = abertaId === card.codigo}
        {@const donoAtual = dono(card)}
        <article class:aberta>
          <button type="button" class="linha" aria-expanded={aberta} onclick={() => alternar(card.codigo)}>
            <svg class:aberta viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3.5 4.5 4.5L6 12.5" /></svg>
            <span class="principal">
              <span class="titulo" class:cortado={!aberta}>{titulo(card)}</span>
              <span class="sobre">
                <span>{card.codigo}</span>
                <span>{prazo(card) ? `Prazo ${prazo(card)}` : 'Sem prazo'}</span>
                {#if emRisco(card)}<span class="risco">{motivoRisco(card)}</span>{/if}
              </span>
            </span>
            <span class="horas">{card.horasEstimadas ? `${horasTexto(card.horasEstimadas)}h` : 'Sem horas'}</span>
          </button>
          {#if aberta}
            <div class="corpo">
              <label>Título
                <input class="ui-control" value={card.titulo ?? ''} onchange={(e) => aoCampo(card.codigo, { titulo: e.currentTarget.value })} />
              </label>
              <div class="campos">
                <label>Responsável
                  <select class="ui-control" value={donoAtual} onchange={(e) => aoCampo(card.codigo, { responsavelEtapaAtual: e.currentTarget.value, responsaveis: e.currentTarget.value ? [e.currentTarget.value] : [] })}>
                    <option value="">Sem responsável</option>
                    {#if donoAtual && !pessoas.some((p) => p.id === donoAtual)}<option value={donoAtual}>{donoAtual}</option>{/if}
                    {#each pessoas as pessoa (pessoa.id)}<option value={pessoa.id}>{pessoa.nome}</option>{/each}
                  </select>
                </label>
                <label>Prazo
                  <input class="ui-control" type="date" value={prazoDoCard(card) ?? ''} onchange={(e) => aoCampo(card.codigo, { previsao: e.currentTarget.value || undefined })} />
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
              </div>
              <label>Por quê vamos fazer
                <textarea class="ui-control" rows="2" value={card.porque ?? ''} oninput={(e) => aoCampo(card.codigo, { porque: e.currentTarget.value })}></textarea>
              </label>
              {#if card.etapas?.length}
                {@const agora = etapaAgora(card)}
                <details class="etapas">
                  <summary>
                    <span>{feitas(card)} de {card.etapas.length} etapas feitas</span>
                    {#if agora}<span class="agora">Agora: {agora.nome}{agora.pessoa ? `, ${nome(agora.pessoa)}` : ''}</span>{/if}
                  </summary>
                  <ol>
                    {#each card.etapas as etapa (etapa.ordem)}
                      {@const chave = `${card.codigo}-${etapa.ordem}`}
                      <li class:feita={etapa.situacao === 'concluida'}>
                        <p class="etapa-topo">
                          <span>{etapa.nome}</span>
                          <small>{[etapa.pessoa && nome(etapa.pessoa), SITUACAO_ETAPA[etapa.situacao]].filter(Boolean).join(', ')}</small>
                        </p>
                        {#if etapa.descricao}
                          <p class="descricao" class:cortado={!textos[chave]}>{etapa.descricao}</p>
                          {#if etapa.descricao.length > 160 || etapa.descricao.includes('\n')}
                            <button type="button" class="ver" onclick={() => (textos[chave] = !textos[chave])}>{textos[chave] ? 'Mostrar menos' : 'Ler tudo'}</button>
                          {/if}
                        {/if}
                      </li>
                    {/each}
                  </ol>
                </details>
              {/if}
              <div class="acoes-card">
                <EscreverComIa
                  compacto
                  rotuloBotao="Organizar com IA"
                  {instrucao}
                  fatos={() => `${card.codigo} ${card.titulo ?? ''}\nPor quê: ${card.porque ?? card.descricaoCompleta ?? ''}\nEtapas:\n${(card.etapas ?? []).map((e) => `- ${e.nome}: ${e.descricao ?? ''}`).join('\n')}`}
                  aceitar={(t) => aplicarDemanda(card, t)}
                />
                {#if confirmar === card.codigo}
                  <span class="confirma">
                    <button type="button" class="excluir" onclick={() => { aoRemover(card.codigo); confirmar = null; abertaId = null; }}>Confirmar exclusão</button>
                    <button type="button" class="ver" onclick={() => (confirmar = null)}>Cancelar</button>
                  </span>
                {:else}
                  <IconButton label={`Excluir ${card.codigo}`} variant="ghost" onclick={() => (confirmar = card.codigo)}>{#snippet icon()}<Icon name="trash" />{/snippet}</IconButton>
                {/if}
              </div>
            </div>
          {/if}
        </article>
      {/each}
      {/if}
      </section>
    {/each}
    </div>
  {:else}
    <p class="vazio">{ativas.length ? 'Nenhuma demanda neste filtro.' : 'Nenhuma demanda aberta no arquivo.'}</p>
  {/if}
</section>

<style>
  .lista { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; margin-top: 24px; container-type: inline-size; }
  header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: start; gap: 12px; }
  header > div { flex: 1 1 280px; }
  h2 { margin: 0; font-size: var(--font-size-md); }
  header p, .vazio { margin: 2px 0 0; color: var(--t-2); font-size: var(--font-size-label); line-height: 1.4; }
  .filtros { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 220px) max-content; align-items: center; gap: 8px; }
  .filtros .ui-control { padding: 0 10px; }
  .so-risco { display: flex; align-items: center; gap: 6px; min-height: 36px; color: var(--t-1); font-size: var(--font-size-label); font-weight: 400; }
  .grupos { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .grupo:has(article) { margin-bottom: 24px; }
  article + article { border-top: 1px solid var(--l-divisor); }
  .pessoa
  {
    width: 100%;
    min-height: 48px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-start;
    gap: 2px 12px;
    padding: 8px 0;
    border: 0;
    border-bottom: 1px solid var(--color-line-strong);
    border-radius: 0;
    background: transparent;
    color: var(--t-1);
    text-align: left;
  }
  .pessoa:hover:not(:disabled) { background: var(--s-hover); }
  .nome { font-size: var(--font-size-md); font-weight: 600; }
  .contagem, .carga { color: var(--t-2); font-size: var(--font-size-label); font-weight: 400; font-variant-numeric: tabular-nums; }
  .carga { margin-left: auto; }
  .carga.acima { color: var(--alerta); font-weight: 600; }
  .linha
  {
    width: 100%;
    min-height: 64px;
    display: grid;
    grid-template-columns: 16px minmax(0, 1fr) max-content;
    align-items: center;
    gap: 12px;
    padding: 12px 8px 12px 24px;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: var(--t-1);
    text-align: left;
  }
  .linha:hover, article.aberta > .linha { background: var(--s-hover); }
  article.aberta > .linha { background: var(--s-elevada); }
  svg { width: 14px; height: 14px; fill: none; stroke: var(--t-2); stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
  svg.aberta { transform: rotate(90deg); }
  .principal { display: grid; gap: 4px; min-width: 0; }
  .titulo { max-width: 80ch; font-size: var(--font-size-md); font-weight: 500; line-height: 1.4; overflow-wrap: anywhere; }
  .sobre { display: flex; flex-wrap: wrap; gap: 2px 16px; color: var(--t-2); font-size: var(--font-size-label); font-weight: 400; font-variant-numeric: tabular-nums; }
  .risco { color: var(--alerta); }
  .horas { color: var(--t-1); font-size: var(--font-size-ui); font-weight: 400; font-variant-numeric: tabular-nums; }
  .corpo { display: grid; gap: 16px; padding: 16px 8px 24px 52px; }
  .corpo .ui-control { padding: 7px 10px; }
  .campos { display: grid; grid-template-columns: minmax(0, 1fr) 160px 96px; gap: 12px; }
  .corpo label { display: grid; gap: 4px; min-width: 0; color: var(--t-2); font-size: var(--font-size-label); font-weight: 500; }
  textarea { resize: vertical; }
  .etapas { border-top: 1px solid var(--l-divisor); }
  summary { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 16px; min-height: 40px; color: var(--t-1); font-size: var(--font-size-label); font-weight: 500; }
  summary::before { content: ''; width: 6px; height: 6px; border-right: 1.5px solid var(--t-2); border-bottom: 1.5px solid var(--t-2); transform: rotate(-45deg); }
  details[open] > summary::before { transform: rotate(45deg); }
  .agora { color: var(--t-2); font-weight: 400; }
  ol { margin: 4px 0 0; padding: 0; list-style: none; }
  li { padding: 8px 0; }
  li + li { border-top: 1px solid var(--l-divisor); }
  .etapa-topo { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 12px; margin: 0; font-size: var(--font-size-label); font-weight: 600; }
  .etapa-topo small { color: var(--t-2); font-size: var(--font-size-label); font-weight: 400; }
  .descricao { margin: 4px 0 0; max-width: 72ch; color: var(--t-2); font-size: var(--font-size-label); line-height: 1.5; white-space: pre-line; overflow-wrap: anywhere; }
  .cortado { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .feita .etapa-topo span { color: var(--t-3); text-decoration: line-through; }
  .acoes-card { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; }
  .confirma { display: flex; align-items: center; gap: 12px; }
  .excluir, .ver { min-height: 36px; padding: 0; border: 0; background: transparent; font-size: var(--font-size-label); text-decoration: underline; text-underline-offset: 3px; }
  .excluir { color: var(--erro); }
  .ver { color: var(--t-2); }
  .ver:hover { color: var(--t-1); }
  @container (width < 620px)
  {
    .filtros { grid-template-columns: minmax(0, 1fr) max-content; }
    .filtros input[type='search'] { grid-column: 1 / -1; }
    .campos { grid-template-columns: minmax(0, 1fr) 96px; }
    .campos label:first-child { grid-column: 1 / -1; }
    .corpo, .linha { padding-left: 0; padding-right: 0; }
  }
  @media (width <= 640px)
  {
    .excluir, .ver, .so-risco, .ui-control { min-height: 40px; }
  }
</style>
