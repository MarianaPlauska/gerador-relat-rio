<script lang="ts">
  export type TomSerie = 'accent' | 'ink' | 'muted' | 'warn';
  export type SerieBarra = { id: string; label: string; values: number[]; tone?: TomSerie };

  let {
    label,
    categories,
    series,
    unit = '',
  }: {
    label: string;
    categories: string[];
    series: SerieBarra[];
    unit?: string;
  } = $props();

  const uid = $props.id();
  const LARGURA = 640;
  const ROTULO = 128;
  const FOLGA = 52;
  const TRILHO = LARGURA - ROTULO - FOLGA;
  const ALTURA_BARRA = 11;
  const ESPACO = 4;
  const tons: TomSerie[] = ['accent', 'ink', 'muted', 'warn'];
  const formato = (n: number) =>
  {
    const texto = n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
    return unit ? `${texto}${unit}` : texto;
  };
  const curto = (texto: string) => (texto.length > 18 ? `${texto.slice(0, 17)}…` : texto);
  const maximo = $derived(Math.max(1, ...series.flatMap((serie) => serie.values)));
  const alturaGrupo = $derived(series.length * (ALTURA_BARRA + ESPACO) + 10);
  const altura = $derived(Math.max(200, categories.length * alturaGrupo + 8));
</script>

<figure>
  <figcaption id="{uid}-titulo">{label}</figcaption>
  {#if categories.length && series.length}
    <svg viewBox="0 0 {LARGURA} {altura}" preserveAspectRatio="xMinYMin meet" role="img" aria-labelledby="{uid}-titulo">
      {#each categories as categoria, indice (`${indice}-${categoria}`)}
        {@const topo = 4 + indice * alturaGrupo}
        <text class="rotulo" x={ROTULO - 8} y={topo + (series.length * (ALTURA_BARRA + ESPACO)) / 2}>{curto(categoria)}</text>
        {#each series as serie, ordem (serie.id)}
          {@const valor = serie.values[indice] ?? 0}
          {@const y = topo + ordem * (ALTURA_BARRA + ESPACO)}
          {@const largura = Math.max(0, (valor / maximo) * TRILHO)}
          <rect class="trilho" x={ROTULO} {y} width={TRILHO} height={ALTURA_BARRA} />
          <rect class="barra" data-tone={serie.tone ?? tons[ordem] ?? 'accent'} x={ROTULO} {y} width={largura} height={ALTURA_BARRA} />
          <text class="valor" x={ROTULO + largura + 6} y={y + 9}>{formato(valor)}</text>
        {/each}
      {/each}
    </svg>
    <ul class="legenda">
      {#each series as serie, ordem (serie.id)}
        <li data-tone={serie.tone ?? tons[ordem] ?? 'accent'}><i></i>{serie.label}</li>
      {/each}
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
      height: 200px;
      max-height: 220px;
    }
    .trilho { fill: var(--color-hover); }
    .barra[data-tone='accent'] { fill: var(--color-accent); }
    .barra[data-tone='ink'] { fill: var(--color-ink); }
    .barra[data-tone='muted'] { fill: var(--color-muted); }
    .barra[data-tone='warn'] { fill: var(--color-warn); }
    .rotulo,
    .valor
    {
      fill: var(--color-muted);
      font-family: var(--font-ui);
      font-size: var(--font-size-sm);
    }
    .rotulo { text-anchor: end; }
    .valor
    {
      fill: var(--color-ink);
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
    }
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
      width: var(--space-8);
      height: var(--space-8);
      background: var(--color-accent);
    }
    .legenda li[data-tone='ink'] i { background: var(--color-ink); }
    .legenda li[data-tone='muted'] i { background: var(--color-muted); }
    .legenda li[data-tone='warn'] i { background: var(--color-warn); }
  }
</style>
