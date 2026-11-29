<script lang="ts">
  import SimboloOrbis from './brand/SimboloOrbis.svelte';

  let { tamanho = 18 }: { tamanho?: number } = $props();
</script>

<span class="orbita" style:width="{tamanho}px" style:height="{tamanho}px">
  <SimboloOrbis variante="reticulo" {tamanho} />
</span>

<style>
  .orbita
  {
    flex: none;
    display: block;
    line-height: 0;
  }
</style>
