<script lang="ts">
  let {
    aberto = false,
    tamanho = 14,
  }: {
    aberto?: boolean;
    tamanho?: number;
  } = $props();
</script>

<svg
  class:aberto
  width={tamanho}
  height={tamanho}
  viewBox="0 0 16 16"
  aria-hidden="true"
>
  <path d="m6 3.5 4.5 4.5L6 12.5" />
</svg>

<style>
  svg
  {
    display: block;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
    transition: transform 0.15s var(--curva);
  }
  svg.aberto
  {
    transform: rotate(90deg);
  }
</style>
