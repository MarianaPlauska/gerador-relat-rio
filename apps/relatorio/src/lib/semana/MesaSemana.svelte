<script lang="ts">
  import { classificarRiscos, type CardSnapshot, type Pessoa } from '@supervisao/core';

  let {
    cards,
    pessoas,
    hoje,
    incluirPrints = $bindable(false),
    aoFechar,
  }: {
    cards: CardSnapshot[];
    pessoas: Pessoa[];
    hoje: string;
    incluirPrints?: boolean;
    aoFechar: (tipo: 'extrato' | 'fechamento') => void;
  } = $props();

  let aberta = $state<string | null>(null);
  let inspecao = $state<string | null>(null);

  const nome = (id?: string) => pessoas.find((p) => p.id === id)?.nome ?? id ?? 'Sem responsável';
  const dono = (c: CardSnapshot) => c.responsavelEtapaAtual ?? c.responsaveis[0];
  const abertaDemanda = (c: CardSnapshot) => !c.concluidoEm && !/resolvido|cancelado|conclu/i.test(c.statusCard ?? '');
  const grupos = $derived.by(() =>
  {
    const mapa = new Map<string, CardSnapshot[]>();
    for (const card of cards.filter(abertaDemanda))
    {
      const chave = nome(dono(card));
      mapa.set(chave, [...(mapa.get(chave) ?? []), card]);
    }
    return [...mapa.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  });

  function horasDe(card: CardSnapshot)
  {
    return card.horasEstimadas ?? card.etapas?.reduce((s, e) => s + (e.horasEstimadas ?? 0), 0) ?? 0;
  }

  function cargaDe(lista: CardSnapshot[])
  {
    return Math.round(lista.reduce((s, c) => s + horasDe(c), 0) * 10) / 10;
  }

  function capacidadeDe(lista: CardSnapshot[])
  {
    const id = dono(lista[0]!);
    return pessoas.find((p) => p.id === id)?.capacidadeHorasSemana ?? 40;
  }

  function reclassificar()
  {
    const marcados = classificarRiscos(cards, { hoje, pessoas });
    for (const novo of marcados)
    {
      const card = cards.find((c) => c.codigo === novo.codigo);
      if (!card) continue;
      card.motivosRisco = novo.motivosRisco;
      card.ritmoPainel = novo.ritmoPainel;
    }
  }

  function definirHoras(card: CardSnapshot, valor: string)
  {
    const n = Number(valor.replace(',', '.'));
    card.horasEstimadas = Number.isFinite(n) && n > 0 ? n : undefined;
    reclassificar();
  }

  function definirPrazo(card: CardSnapshot, valor: string)
  {
    card.previsao = valor || undefined;
    reclassificar();
  }
</script>

<section class="mesa">
  <div class="barra">
    <div>
      <h2>Mesa da semana</h2>
      <p>{cards.filter(abertaDemanda).length} demandas abertas. O porquê, o prazo e o risco já vêm do CSV.</p>
    </div>
    <label class="check"><input type="checkbox" bind:checked={incluirPrints} /> Incluir prints anexos ao final</label>
    <button type="button" class="ui-button" data-variant="primary" onclick={() => aoFechar('extrato')}>Fechar extrato de segunda</button>
    <button type="button" class="ui-button" onclick={() => aoFechar('fechamento')}>Fechar semana</button>
  </div>

  {#if !grupos.length}
    <p class="vazio">Nenhuma demanda aberta nesta foto. Importe o CSV no diário para montar a mesa.</p>
  {/if}

  {#each grupos as [pessoa, lista] (pessoa)}
    {@const carga = cargaDe(lista)}
    {@const capacidade = capacidadeDe(lista)}
    <article>
      <header>
        <strong>{pessoa}</strong>
        <span>{lista.length} demandas</span>
        <span class="carga" class:acima={carga > capacidade}>{carga}h / {capacidade}h</span>
        <i style:width="{Math.min(100, capacidade ? (carga / capacidade) * 100 : 0)}%"></i>
      </header>
      <div class="grade">
        <span>Demanda</span><span>Por quê vamos fazer</span><span>Etapas e estimativa</span><span>Prazo e risco</span>
        {#each lista as card (card.codigo)}
          <div class="demanda">
            <button type="button" class="id" onclick={() => (inspecao = inspecao === card.codigo ? null : card.codigo)}>{card.codigo}</button>
            <b>{card.titulo}</b>
            <small>{card.prioridadeCard || 'Sem prioridade'} · {card.statusCard || 'Sem status'}</small>
            {#if inspecao === card.codigo}<p>{card.descricaoCompleta || card.titulo}</p>{/if}
          </div>
          <input class="ui-control" value={card.porque ?? ''} onchange={(e) => (card.porque = e.currentTarget.value)} aria-label="Por quê de {card.codigo}" />
          <div>
            <button type="button" class="etapas" onclick={() => (aberta = aberta === card.codigo ? null : card.codigo)}>
              {card.etapas?.length ?? card.etapasTotal ?? 0} etapas · {horasDe(card) || '-'}h
            </button>
            {#if aberta === card.codigo}
              <div class="popover">
                {#each card.etapas ?? [] as etapa (etapa.ordem)}
                  <label><input type="checkbox" checked={etapa.situacao === 'concluida'} onchange={() => (etapa.situacao = etapa.situacao === 'concluida' ? 'nao_iniciada' : 'concluida')} /> {etapa.nome}</label>
                {/each}
                <label>Horas <input class="ui-control" value={card.horasEstimadas ?? ''} onchange={(e) => definirHoras(card, e.currentTarget.value)} /></label>
              </div>
            {/if}
          </div>
          <div class="risco">
            <input class="ui-control" type="date" value={card.previsao ?? card.vencimento ?? ''} onchange={(e) => definirPrazo(card, e.currentTarget.value)} aria-label="Prazo de {card.codigo}" />
            <label class="check"><input type="checkbox" checked={!!card.reaberto} onchange={(e) => (card.reaberto = e.currentTarget.checked)} /> Retrabalho</label>
            {#if card.motivosRisco?.length}<span class="badge" title={card.motivosRisco.join(' · ')}>{card.motivosRisco[0]}</span>{/if}
          </div>
        {/each}
      </div>
    </article>
  {/each}
</section>

<style>
  .mesa { display: grid; gap: 12px; margin: 8px 0 20px; }
  .barra
  {
    position: sticky; top: var(--header-altura); z-index: var(--z-status);
    display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
    padding: 10px 12px; border: 1px solid var(--l-divisor); border-radius: var(--raio); background: var(--s-painel);
  }
  .barra div { flex: 1; min-width: 180px; }
  h2, p { margin: 0; }
  h2 { font-size: var(--font-size-md); }
  .barra p, .vazio { color: var(--t-3); font-size: var(--font-size-ui); }
  .check { display: flex; align-items: center; gap: 6px; color: var(--t-2); font-size: var(--font-size-ui); }
  article { border: 1px solid var(--l-divisor); border-radius: var(--raio); background: var(--s-painel); overflow: hidden; }
  header { display: grid; grid-template-columns: 1fr auto auto; gap: 8px 12px; align-items: center; padding: 10px 12px; background: var(--s-elevada); }
  header i { grid-column: 1 / -1; display: block; height: 4px; border-radius: var(--radius-pill); background: var(--marca); }
  .carga { font-family: var(--fonte-mono); font-size: var(--font-size-sm); color: var(--t-2); }
  .carga.acima { color: var(--erro); }
  .grade
  {
    display: grid; grid-template-columns: minmax(180px, 1.3fr) minmax(160px, 1.2fr) 140px minmax(150px, 0.9fr);
    gap: 8px 10px; align-items: start; padding: 10px 12px;
  }
  .grade > span { color: var(--t-3); font-size: var(--font-size-2xs); text-transform: uppercase; }
  .demanda { display: grid; gap: 2px; min-width: 0; }
  .id { justify-self: start; padding: 0; border: 0; background: transparent; color: var(--t-1); font-family: var(--fonte-mono); font-size: var(--font-size-ui); }
  .demanda b, .demanda small, .demanda p { font-size: var(--font-size-ui); }
  .demanda small, .demanda p { color: var(--t-2); }
  .etapas { border: 0; background: transparent; color: var(--t-1); padding: 0; font-size: var(--font-size-ui); text-align: left; }
  .popover { display: grid; gap: 6px; margin-top: 6px; padding: 8px; border: 1px solid var(--l-divisor); border-radius: var(--raio); background: var(--s-campo); }
  .risco { display: grid; gap: 6px; }
  .badge { width: fit-content; padding: 2px 6px; border-radius: var(--radius-pill); background: var(--alerta-fundo); color: var(--alerta); font-size: var(--font-size-2xs); }
  @media (width <= 900px)
  {
    .grade { grid-template-columns: 1fr; }
    .grade > span { display: none; }
  }
</style>
