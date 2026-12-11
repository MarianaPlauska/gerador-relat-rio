<script lang="ts">
  import { PALETA_IMPRESSAO, limparTextoCena, type Cena } from './pdfVetorial/cena.ts';

  let { cena }: { cena: Cena } = $props();

  // Mesma geometria do PDF; na tela cada cor de impressão vira uma classe ligada a um token T3.
  const NOME_COR: Record<string, string> = Object.fromEntries(Object.entries(PALETA_IMPRESSAO).map(([nome, hex]) => [hex, nome]));
  const f = (hex: string | undefined) => `f-${hex ? NOME_COR[hex] ?? 'tinta' : 'nenhum'}`;
  const s = (hex: string | undefined) => `s-${hex ? NOME_COR[hex] ?? 'tinta' : 'nenhum'}`;
  const tracejado = (dash: number[] | undefined) => dash?.join(' ') ?? 'none';
</script>

<svg viewBox="0 0 {cena.largura} {cena.altura}" role="img" aria-label={cena.titulo}>
  {#each cena.prims as p, i (i)}
    {#if p.t === 'rect'}
      <rect
        x={p.x}
        y={p.y}
        width={Math.max(0, p.w)}
        height={Math.max(0, p.h)}
        rx={p.rx ?? 0}
        class="{f(p.fill)} {s(p.stroke)}"
        stroke-width={p.sw ?? 0}
        stroke-dasharray={tracejado(p.dash)}
        opacity={p.op ?? 1}
      />
    {:else if p.t === 'line'}
      <line
        x1={p.x1}
        y1={p.y1}
        x2={p.x2}
        y2={p.y2}
        class={s(p.stroke)}
        stroke-width={p.sw}
        stroke-dasharray={tracejado(p.dash)}
        opacity={p.op ?? 1}
      />
    {:else if p.t === 'path'}
      <polyline
        points={p.pontos.map(([x, y]) => `${x},${y}`).join(' ')}
        class="f-nenhum {s(p.stroke)}"
        stroke-width={p.sw}
        opacity={p.op ?? 1}
      />
    {:else if p.t === 'circle'}
      <circle cx={p.cx} cy={p.cy} r={p.r} class={f(p.fill)} opacity={p.op ?? 1} />
    {:else}
      <text
        x={p.x}
        y={p.y}
        font-size={p.tam}
        text-anchor={p.ancora ?? 'start'}
        class={f(p.cor ?? PALETA_IMPRESSAO.tinta)}
        class:mono={p.fonte === 'mono'}
        class:negrito={p.peso === 'bold'}
        opacity={p.op ?? 1}
      >{limparTextoCena(p.texto)}</text>
    {/if}
  {/each}
</svg>

<style>
  svg
  {
    display: block;
    width: 100%;
    min-width: 720px;
    height: auto;
  }

  text
  {
    font-family: var(--font-ui);
    font-variant-numeric: tabular-nums;
  }

  text.mono
  {
    font-family: var(--font-mono);
  }

  text.negrito
  {
    font-weight: 700;
  }

  .f-nenhum { fill: none; }
  .f-fundo { fill: var(--color-surface); }
  .f-tinta { fill: var(--color-ink); }
  .f-estrutura { fill: var(--color-line-strong); }
  .f-seguro { fill: var(--color-ok); }
  .f-atencao { fill: var(--color-warn); }
  .f-estouro { fill: var(--color-danger); }
  .f-janeiro { fill: var(--color-info); }
  .s-nenhum { stroke: none; }
  .s-fundo { stroke: var(--color-surface); }
  .s-tinta { stroke: var(--color-ink); }
  .s-estrutura { stroke: var(--color-line-strong); }
  .s-seguro { stroke: var(--color-ok); }
  .s-atencao { stroke: var(--color-warn); }
  .s-estouro { stroke: var(--color-danger); }
  .s-janeiro { stroke: var(--color-info); }
</style>
