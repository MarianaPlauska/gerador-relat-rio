<script lang="ts">
  let { opcao, tamanho = 24 }: { opcao: 'a' | 'b' | 'c'; tamanho?: number } = $props();
  const uid = $props.id();
</script>

<svg width={tamanho} height={tamanho} viewBox="0 0 24 24" role="img" aria-label={opcao === 'a' ? 'Anel com o quadrante deslocado' : opcao === 'b' ? 'Arco de 270 graus e vetor meridiano' : 'Selo de carta com corte meridiano'}>
  {#if opcao === 'a'}
    <mask id="{uid}-vao">
      <rect width="24" height="24" fill="white" />
      <path d="M12 12 12 0h12V12Z" fill="black" />
    </mask>
    <circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="3" mask="url(#{uid}-vao)" />
    <path d="M16 2a7 7 0 0 1 6 8" fill="none" stroke="currentColor" stroke-width="3" />
  {:else if opcao === 'b'}
    <path d="M12 4a8 8 0 1 1 8 8" fill="none" stroke="currentColor" stroke-width="3" />
    <path class="desvio" d="M16 6 20 3" fill="none" stroke="currentColor" stroke-width="3" />
    <rect x="10.5" y="10.5" width="3" height="3" fill="currentColor" stroke="none" />
  {:else}
    <rect x="3" y="3" width="18" height="18" rx="4" fill="none" stroke="currentColor" stroke-width="2" />
    <path d="M8 15a5 5 0 0 1 7-7" fill="none" stroke="currentColor" stroke-width="2" />
    <path class="desvio" d="M16 3v9" fill="none" stroke="currentColor" stroke-width="2" />
  {/if}
</svg>

<style>
  svg { display: block; overflow: visible; }
  .desvio { stroke: var(--cor-desvio, currentColor); }
</style>
