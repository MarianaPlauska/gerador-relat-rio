<script lang="ts">
  import MetricCard from '#lib/ui/MetricCard.svelte';
  import type { ItemResumo } from './tipos.ts';

  let { itens }: { itens: ItemResumo[] } = $props();

  function tomDe(item: ItemResumo): 'brand' | 'success' | 'warning' | 'danger'
  {
    if (item.tom === 'vermelho' || item.ponto === 'vermelho') return 'danger';
    if (item.tom === 'amarelo' || item.ponto === 'amarelo') return 'warning';
    if (item.ponto === 'verde') return 'success';
    return 'brand';
  }
</script>

<section class="resumo" aria-label="Resumo da semana">
  {#each itens as i (i.rotulo)}
    <MetricCard
      label={i.rotulo}
      value={i.valor}
      detail={i.sub ? `${i.sub} · ${i.detalhe}` : i.detalhe}
      progress={i.barra}
      tone={tomDe(i)}
      interactive
    />
  {/each}
</section>

<style>
  .resumo
  {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 10px;
  }
  @media (max-width: 860px)
  {
    .resumo
    {
      grid-template-columns: 1fr 1fr;
    }
  }
  @media (max-width: 520px)
  {
    .resumo
    {
      grid-template-columns: 1fr;
    }
  }
</style>
