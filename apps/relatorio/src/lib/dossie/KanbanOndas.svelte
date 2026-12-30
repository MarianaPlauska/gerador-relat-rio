<script lang="ts">
  import { resumirOndas, rotulosDasOndas, type OndaExecutiva } from './pdfVetorial/ondas.ts';
  import CardOnda from './CardOnda.svelte';
  import { periodoDoDossie } from './periodoDossie.ts';
  import type { DossieVivo, ItemDossie, NivelComplexidade, NivelPrioridade, SituacaoItemDossie } from './typesDossie.ts';

  let {
    dossie,
    responsaveis,
    aoMover,
    aoTrocarResponsavel,
    aoMudarHoras,
    aoMudarPrioridade,
    aoMudarComplexidade,
    aoMudarSituacao,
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
    consulta?: string;
  } = $props();

  const resumo = $derived(resumirOndas($state.snapshot(dossie) as DossieVivo));
  const rotulosOnda = $derived(rotulosDasOndas(dossie));
  const periodo = $derived(periodoDoDossie(dossie));
  const termo = $derived(consulta.trim().toLocaleLowerCase('pt-BR'));
  let arrastando = $state<ItemDossie | undefined>();
  let sobre = $state<OndaExecutiva | undefined>();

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
    <section
      class="coluna-onda"
      class:alvo={arrastando && sobre === coluna.onda}
      aria-label={rotulosOnda[coluna.onda]}
      ondragover={(e) => { if (arrastando) { e.preventDefault(); sobre = coluna.onda; } }}
      ondrop={(e) => { e.preventDefault(); soltar(coluna.onda, ondaDe(arrastando?.codigo)); }}
    >
      <header class="cabecalho-onda">
        <h2>{rotulosOnda[coluna.onda]}</h2>
        <p>{coluna.janela.diasUteis ? `${coluna.janela.diasUteis} d.u. · ${coluna.ocupacaoPct}% · teto ${coluna.tetoSeguro}` : 'Sem dia útil'}</p>
      </header>
      <ul class="lista-cards">
        {#each coluna.itens.filter(visivel) as item (item.codigo)}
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
          />
        {:else}
          <li class="vazio">Sem demandas.</li>
        {/each}
      </ul>
    </section>
  {/each}
</section>

<style>
  .kanban-ondas
  {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--space-12);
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
    padding: 0 var(--space-8) var(--space-8) calc(var(--space-8) + var(--size-filete));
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
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    font-variant-numeric: tabular-nums;
    color: var(--color-muted);
    white-space: nowrap;
  }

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
    padding: var(--space-8);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-faint);
  }

  @media (width <= 1024px)
  {
    .kanban-ondas { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }

  @media (width <= 640px)
  {
    .kanban-ondas { grid-template-columns: 1fr; }
    .cabecalho-onda p { white-space: normal; }
  }
</style>
