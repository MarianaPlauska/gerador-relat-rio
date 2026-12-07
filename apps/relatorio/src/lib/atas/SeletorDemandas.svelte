<script lang="ts">
  import type { CardSnapshot } from '@supervisao/core';
  import { Button, Field, Input } from '#lib/ui/index.ts';

  let { cards, selecionadas = [], rotulo, onSelecionadas }: { cards: CardSnapshot[]; selecionadas?: string[]; rotulo: string; onSelecionadas: (codigos: string[]) => void } = $props();
  let busca = $state('');
  const normalizar = (texto: string) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const opcoes = $derived(cards.filter((card) => !selecionadas.includes(card.codigo) && normalizar(`${card.codigo} ${card.titulo ?? ''}`).includes(normalizar(busca))).slice(0, 8));
  const escolhidas = $derived(selecionadas.map((codigo) => cards.find((card) => card.codigo === codigo)).filter((card): card is CardSnapshot => !!card));
</script>

<section class="seletor" aria-label={rotulo}>
  <Input label={rotulo} hint="Busque por código ou título na leitura ativa." type="search" bind:value={busca} placeholder="DEV-123 ou título da demanda" />
  {#if busca && opcoes.length}
    <ul class="opcoes">
      {#each opcoes as card (card.codigo)}
        <li><Button size="compact" onclick={() => { onSelecionadas([...selecionadas, card.codigo]); busca = ''; }}>{card.codigo} · {card.titulo ?? 'Sem título'}</Button></li>
      {/each}
    </ul>
  {:else if busca}
    <p class="vazio">Nenhuma demanda encontrada.</p>
  {/if}
  {#if escolhidas.length}
    <ul class="demandas">
      {#each escolhidas as card (card.codigo)}
        <li>
          <div><strong>{card.codigo}</strong><span>{card.titulo ?? 'Sem título'}</span><small>{card.responsavelEtapaAtual ?? card.responsaveis[0] ?? 'Sem responsável'} · aberta em {card.abertura ?? 'data indisponível'}{card.etapaAtualRodandoHaDias !== undefined ? ` · ${card.etapaAtualRodandoHaDias} dias em aberto` : ''}</small></div>
          <Button variant="ghost" size="compact" ariaLabel="Remover {card.codigo}" onclick={() => onSelecionadas(selecionadas.filter((codigo) => codigo !== card.codigo))}>Remover</Button>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  @layer primitives {
    .seletor { display: grid; gap: var(--space-8); }
    .opcoes, .demandas { display: grid; gap: var(--space-4); margin: 0; padding: 0; list-style: none; }
    .opcoes li { display: flex; }
    .demandas li { display: flex; align-items: center; justify-content: space-between; gap: var(--space-8); padding: var(--space-8); border: 1px solid var(--color-line); background: var(--color-surface); }
    .demandas li div { display: grid; gap: var(--space-4); min-width: 0; }
    .demandas strong, .demandas small { font-family: var(--font-mono); font-size: var(--font-size-xs); }
    .demandas span { color: var(--color-ink); font-size: var(--font-size-sm); }
    .demandas small, .vazio { color: var(--color-muted); }
    .vazio { margin: 0; font-size: var(--font-size-sm); }
  }
</style>
