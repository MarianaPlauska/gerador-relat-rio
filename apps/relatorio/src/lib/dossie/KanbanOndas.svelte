<script lang="ts">
  import { resumirOndas, rotulosDasOndas, type OndaExecutiva } from './pdfVetorial/ondas.ts';
  import CardOnda from './CardOnda.svelte';
  import { periodoDoDossie } from './periodoDossie.ts';
  import { situacaoDoItem, type DossieVivo, type ItemDossie, type MudancasItemDossie, type NivelComplexidade, type NivelPrioridade, type SituacaoItemDossie } from './typesDossie.ts';

  let {
    dossie,
    responsaveis,
    aoMover,
    aoTrocarResponsavel,
    aoMudarHoras,
    aoMudarPrioridade,
    aoMudarComplexidade,
    aoMudarSituacao,
    aoMudarTextos,
    consulta = '',
  }: {
    dossie: DossieVivo;
    responsaveis: string[];
    aoMover: (item: ItemDossie, onda: OndaExecutiva) => void;
    aoTrocarResponsavel: (item: ItemDossie, nome: string) => void;
    aoMudarHoras: (item: ItemDossie, horas: number) => void;
    aoMudarPrioridade: (item: ItemDossie, prioridade: NivelPrioridade) => void;
    aoMudarComplexidade: (item: ItemDossie, complexidade: NivelComplexidade) => void;
    aoMudarSituacao: (item: ItemDossie, situacao: SituacaoItemDossie) => void;
    aoMudarTextos: (codigo: string, mudancas: MudancasItemDossie) => void;
    consulta?: string;
  } = $props();

  const rotulosOnda = $derived(rotulosDasOndas(dossie));
  const periodo = $derived(periodoDoDossie(dossie));
  // coluna que começa depois do fim do período escolhido só aparece quando tem demanda
  const resumo = $derived(resumirOndas($state.snapshot(dossie) as DossieVivo)
    .filter((c) => c.itens.length || !dossie.parametros.periodoFim || c.janela.inicio <= periodo.limite));
  const termo = $derived(consulta.trim().toLocaleLowerCase('pt-BR'));
  let arrastando = $state<ItemDossie | undefined>();
  let sobre = $state<OndaExecutiva | undefined>();
  let abertas = $state<Partial<Record<OndaExecutiva, boolean>>>({});
  const LIMITE = 8;

  function soltar(onda: OndaExecutiva, origem: OndaExecutiva | undefined): void
  {
    if (arrastando && origem !== onda) aoMover(arrastando, onda);
    arrastando = undefined;
    sobre = undefined;
  }

  const ondaDe = (codigo?: string) => resumo.find((c) => c.itens.some((i) => i.codigo === codigo))?.onda;
  const visivel = (item: ItemDossie): boolean => !termo || `${item.codigo} ${item.titulo} ${item.modulo} ${item.notaDecisao ?? ''}`.toLocaleLowerCase('pt-BR').includes(termo);
</script>

<section class="kanban-ondas" aria-label="Alocação por janela de entrega">
  {#each resumo as coluna (coluna.onda)}
    {@const visiveis = coluna.itens.filter(visivel)}
    {@const mostrar = termo || abertas[coluna.onda] || visiveis.length <= LIMITE + 1 ? visiveis : visiveis.slice(0, LIMITE)}
    {@const abertasNaOnda = coluna.itens.filter((i) => situacaoDoItem(i) !== 'concluida').length}
    <section
      class="coluna-onda"
      class:alvo={arrastando && sobre === coluna.onda}
      aria-label={rotulosOnda[coluna.onda]}
      ondragover={(e) => { if (arrastando) { e.preventDefault(); sobre = coluna.onda; } }}
      ondrop={(e) => { e.preventDefault(); soltar(coluna.onda, ondaDe(arrastando?.codigo)); }}
    >
      <header class="cabecalho-onda">
        <h2>{rotulosOnda[coluna.onda]}</h2>
        {#if coluna.janela.diasUteis}
          <p>{coluna.janela.diasUteis} {coluna.janela.diasUteis === 1 ? 'dia útil' : 'dias úteis'}, {coluna.ocupacaoPct}% ocupados</p>
          <p class:acima={abertasNaOnda > coluna.tetoSeguro}>{abertasNaOnda} {abertasNaOnda === 1 ? 'demanda' : 'demandas'}, cabem {coluna.tetoSeguro} com folga</p>
        {:else}
          <p>Sem dia útil</p>
          <p class:acima={abertasNaOnda > 0}>{abertasNaOnda} {abertasNaOnda === 1 ? 'demanda' : 'demandas'}</p>
        {/if}
      </header>
      <ul class="lista-cards">
        {#each mostrar as item (item.codigo)}
          <CardOnda
            {item}
            {periodo}
            {rotulosOnda}
            onda={coluna.onda}
            aoArrastar={(alvo) => { arrastando = alvo; if (!alvo) sobre = undefined; }}
            fatorMargem={dossie.parametros.fatorMargem}
            {responsaveis}
            {aoMover}
            {aoTrocarResponsavel}
            {aoMudarHoras}
            {aoMudarPrioridade}
            {aoMudarComplexidade}
            {aoMudarSituacao}
            {aoMudarTextos}
          />
        {:else}
          <li class="vazio">Sem demandas.</li>
        {/each}
      </ul>
      {#if mostrar.length < visiveis.length || (abertas[coluna.onda] && !termo)}
        <button type="button" class="mais" onclick={() => (abertas[coluna.onda] = !abertas[coluna.onda])}>
          {abertas[coluna.onda] ? 'Mostrar menos' : `Mostrar mais ${visiveis.length - mostrar.length}`}
        </button>
      {/if}
    </section>
  {/each}
</section>

<style>
  .kanban-ondas
  {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    gap: var(--space-24);
    width: 100%;
    min-width: 0;
  }

  .coluna-onda
  {
    min-width: 0;
    border-radius: var(--radius-control);
  }

  .coluna-onda.alvo
  {
    background: var(--color-hover);
    outline: 1px solid var(--color-accent);
  }

  .cabecalho-onda
  {
    padding: 0 0 var(--space-8);
    border-bottom: 1px solid var(--color-line-strong);
  }

  .cabecalho-onda h2
  {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    font-weight: 600;
    color: var(--color-ink);
  }

  .cabecalho-onda p
  {
    margin: var(--space-4) 0 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    font-variant-numeric: tabular-nums;
    color: var(--color-muted);
  }

  .cabecalho-onda p + p { margin-top: 0; }
  .cabecalho-onda .acima { color: var(--color-warn); }

  .mais
  {
    min-height: var(--space-40);
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }

  .mais:hover { color: var(--color-ink); }

  .lista-cards
  {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .vazio
  {
    padding: var(--space-12) 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    color: var(--color-muted);
  }

  @media (width <= 1024px)
  {
    .kanban-ondas { grid-auto-flow: row; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }

  @media (width <= 640px)
  {
    .kanban-ondas { grid-template-columns: 1fr; }
  }
</style>
