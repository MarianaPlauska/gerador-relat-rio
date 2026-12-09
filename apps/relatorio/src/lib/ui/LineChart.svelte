<script lang="ts">
  import type { SerieBarra, TomSerie } from './BarChart.svelte';

  let {
    label,
    categories,
    series,
    reference,
    unit = '',
  }: {
    label: string;
    categories: string[];
    series: SerieBarra[];
    reference?: { label: string; values: number[] };
    unit?: string;
  } = $props();

  const uid = $props.id();
  const LARGURA = 640;
  const ALTURA = $derived(categories.length <= 2 ? 128 : 188);
  const ESQ = 40;
  const DIR = 16;
  const TOPO = 16;
  const BASE = $derived(ALTURA - 32);
  const tons: TomSerie[] = ['accent', 'ink', 'muted', 'warn'];
  const formato = (n: number) =>
  {
    const texto = n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
    return unit ? `${texto}${unit}` : texto;
  };
  const valores = $derived([
    ...series.flatMap((serie) => serie.values),
    ...(reference?.values ?? []),
  ]);
  const topoEscala = $derived(unit === '%' ? Math.max(100, ...valores, 1) : Math.max(...valores, 1) * 1.12);
  const xDe = (indice: number) =>
  {
    if (categories.length <= 1) return (ESQ + LARGURA - DIR) / 2;
    return ESQ + (indice * (LARGURA - ESQ - DIR)) / (categories.length - 1);
  };
  const yDe = (valor: number) => BASE - (valor / topoEscala) * (BASE - TOPO);
  const caminho = (pontos: number[]) => pontos
    .map((valor, indice) => `${indice ? 'L' : 'M'}${xDe(indice)},${yDe(valor)}`)
    .join(' ');
  const marcas = $derived([0, 0.5, 1].map((fracao) => topoEscala * fracao));
  const mostrarRotulo = (indice: number) => categories.length <= 8 || indice % 2 === 0 || indice === categories.length - 1;
</script>

<figure>
  <figcaption id="{uid}-titulo">{label}</figcaption>
  {#if categories.length && series.length}
    <svg viewBox="0 0 {LARGURA} {ALTURA}" preserveAspectRatio="xMinYMin meet" role="img" aria-labelledby="{uid}-titulo">
      {#each marcas as marca (marca)}
        <line class="grade" x1={ESQ} x2={LARGURA - DIR} y1={yDe(marca)} y2={yDe(marca)} />
        <text class="eixo" x={ESQ - 6} y={yDe(marca) + 3}>{formato(Math.round(marca))}</text>
      {/each}
      {#if reference}
        <path class="meta" d={caminho(categories.map((_, indice) => reference.values[indice] ?? 0))} />
      {/if}
      {#each series as serie, ordem (serie.id)}
        {@const tom = serie.tone ?? tons[ordem] ?? 'accent'}
        <path class="linha" data-tone={tom} d={caminho(categories.map((_, indice) => serie.values[indice] ?? 0))} />
        {#each categories as _, indice (`${serie.id}-${indice}`)}
          <circle class="ponto" data-tone={tom} cx={xDe(indice)} cy={yDe(serie.values[indice] ?? 0)} r="2.5" />
        {/each}
      {/each}
      {#each categories as categoria, indice (`rotulo-${indice}`)}
        {#if mostrarRotulo(indice)}
          <text class="eixo rotulo" x={xDe(indice)} y={ALTURA - 8}>{categoria}</text>
        {/if}
      {/each}
    </svg>
    <ul class="legenda">
      {#each series as serie, ordem (serie.id)}
        <li data-tone={serie.tone ?? tons[ordem] ?? 'accent'}><i></i>{serie.label}</li>
      {/each}
      {#if reference}<li data-tone="meta"><i></i>{reference.label}</li>{/if}
    </ul>
  {:else}
    <p class="vazio">Sem leitura para este gráfico.</p>
  {/if}
</figure>

<style>
  @layer primitives {
    figure
    {
      display: grid;
      gap: var(--space-8);
      margin: 0;
    }
    figcaption,
    .vazio,
    .legenda
    {
      margin: 0;
      color: var(--color-ink);
      font-family: var(--font-ui);
      font-size: var(--font-size-sm);
    }
    .vazio, .legenda { color: var(--color-muted); }
    svg
    {
      display: block;
      width: 100%;
      height: auto;
      max-height: 190px;
    }
    .grade { stroke: var(--color-line); stroke-width: 1; }
    .linha, .meta
    {
      fill: none;
      stroke-width: 1.5px;
      stroke-linecap: butt;
      stroke-linejoin: miter;
    }
    .linha[data-tone='accent'] { stroke: var(--color-accent); }
    .linha[data-tone='ink'] { stroke: var(--color-ink); }
    .linha[data-tone='muted'] { stroke: var(--color-muted); }
    .linha[data-tone='warn'] { stroke: var(--color-warn); }
    .meta
    {
      stroke: var(--color-ink);
      stroke-dasharray: 4 3;
    }
    .ponto
    {
      fill: var(--color-surface);
      stroke-width: 1.5px;
    }
    .ponto[data-tone='accent'] { stroke: var(--color-accent); }
    .ponto[data-tone='ink'] { stroke: var(--color-ink); }
    .ponto[data-tone='muted'] { stroke: var(--color-muted); }
    .ponto[data-tone='warn'] { stroke: var(--color-warn); }
    .eixo
    {
      fill: var(--color-muted);
      font-family: var(--font-mono);
      font-size: var(--font-size-sm);
      font-variant-numeric: tabular-nums;
      text-anchor: end;
    }
    .rotulo { text-anchor: middle; }
    .legenda
    {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-8) var(--space-16);
      padding: 0;
      list-style: none;
    }
    .legenda li
    {
      display: inline-flex;
      align-items: center;
      gap: var(--space-8);
    }
    .legenda i
    {
      width: var(--space-12);
      height: 2px;
      background: var(--color-accent);
    }
    .legenda li[data-tone='ink'] i { background: var(--color-ink); }
    .legenda li[data-tone='muted'] i { background: var(--color-muted); }
    .legenda li[data-tone='warn'] i { background: var(--color-warn); }
    .legenda li[data-tone='meta'] i
    {
      background: var(--color-ink);
    }
  }
</style>
