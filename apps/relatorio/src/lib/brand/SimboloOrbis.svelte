<script lang="ts">
  let {
    variante,
    tamanho = 64,
    titulo,
  }: {
    variante: 'trajetoria' | 'eclipse' | 'reticulo';
    tamanho?: number;
    titulo?: string;
  } = $props();

  const traco = $derived(Math.max(2.6, 128 / tamanho));
</script>

<svg
  class="simbolo"
  width={tamanho}
  height={tamanho}
  viewBox="0 0 64 64"
  style:--traco={traco}
  role={titulo ? 'img' : undefined}
  aria-label={titulo}
  aria-hidden={titulo ? undefined : 'true'}
>
  {#if variante === 'trajetoria'}
    <!-- Dois arcos interrompidos: percurso mensurável, núcleo fora do óbvio e ponto em movimento. -->
    <path d="M48.5 14.5A23 23 0 0 1 52 45" />
    <path d="M15.5 49.5A23 23 0 0 1 12 19" />
    <path d="M19 12.8A23 23 0 0 1 41 10.8" class="secundario" />
    <path d="M45 51.2A23 23 0 0 1 23 53.2" class="secundario" />
    <circle cx="32" cy="32" r="4" class="nucleo" />
    <circle cx="49" cy="15" r="2.5" class="satelite" />
  {:else if variante === 'eclipse'}
    <!-- Elipse inclinada e eixo de precisão: a órbita é vista como sistema, não como planeta decorativo. -->
    <ellipse cx="32" cy="32" rx="25" ry="13" transform="rotate(-28 32 32)" />
    <path d="M32 10v8M32 46v8" class="secundario" />
    <circle cx="32" cy="32" r="4" class="nucleo" />
    <circle cx="53.5" cy="22" r="2.5" class="satelite" />
  {:else}
    <!-- Retículo orbital: centro de decisão, coordenadas e leitura de desvio. -->
    <path d="M32 8a24 24 0 0 1 21 12M56 32a24 24 0 0 1-12 21M32 56A24 24 0 0 1 11 44M8 32A24 24 0 0 1 20 11" />
    <path d="M32 18v8M32 38v8M18 32h8M38 32h8" class="secundario" />
    <rect x="28.5" y="28.5" width="7" height="7" rx="1.5" class="nucleo" />
    <circle cx="52.5" cy="19.5" r="2.5" class="satelite" />
  {/if}
</svg>

<style>
  .simbolo
  {
    display: block;
    flex: none;
    overflow: visible;
    color: currentColor;
  }
  path, ellipse
  {
    fill: none;
    stroke: currentColor;
    stroke-width: var(--traco);
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .secundario
  {
    opacity: 0.72;
  }
  .nucleo
  {
    fill: currentColor;
    stroke: none;
  }
  .satelite
  {
    fill: transparent;
    stroke: currentColor;
    stroke-width: var(--traco);
  }
</style>
