<script lang="ts">
  import type { Snippet } from 'svelte';
  import Button from '#lib/ui/Button.svelte';
  import Drawer from '#lib/ui/Drawer.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import Tabs from '#lib/ui/Tabs.svelte';
  import type { LeituraViva } from './leitura.ts';

  let {
    contexto,
    entrada,
    diario,
    telemetria,
    grafico,
    fechar,
    leitura,
    projeto = 'DEV',
    temArquivos = false,
    movel = $bindable('entrada'),
  }: {
    contexto: Snippet;
    entrada: Snippet;
    diario: Snippet;
    telemetria: Snippet<[LeituraViva]>;
    grafico: Snippet<[LeituraViva]>;
    fechar: Snippet;
    leitura: LeituraViva;
    projeto?: string;
    temArquivos?: boolean;
    movel?: 'entrada' | 'fechar' | 'diario' | 'telemetria' | 'grafico';
  } = $props();

  let gaveta = $state(false);
  let painelDireito = $state('diario');
  let tinhaArquivo = false;

  const abasDireita = $derived([
    ...(temArquivos ? [{ id: 'fechar', label: 'Fechar registro' }] : []),
    { id: 'diario', label: 'Histórico' },
    { id: 'telemetria', label: 'Telemetria' },
    { id: 'grafico', label: 'Gráfico' },
  ]);

  const abasMoveis = $derived([
    { id: 'entrada', label: 'Registro' },
    ...(temArquivos ? [{ id: 'fechar', label: 'Fechar' }] : []),
    { id: 'diario', label: 'Histórico' },
    { id: 'telemetria', label: 'Telemetria' },
    { id: 'grafico', label: 'Gráfico' },
  ]);

  const abaDireita = $derived(movel === 'entrada' ? painelDireito : movel);

  $effect(() =>
  {
    if (temArquivos && !tinhaArquivo) painelDireito = 'fechar';
    if (!temArquivos && (painelDireito === 'fechar' || movel === 'fechar'))
    {
      painelDireito = 'diario';
      if (movel === 'fechar') movel = 'entrada';
    }
    tinhaArquivo = temArquivos;
  });
</script>

<div class="bancada">
  <div class="barra">
    <Button variant="secondary" onclick={() => (gaveta = true)}>
      <Icon name="rows" />
      Contexto {projeto}
    </Button>
    <div class="seletor-movel">
      <Tabs items={abasMoveis} bind:value={movel} label="Zonas do diário" />
    </div>
  </div>

  <section class="entrada" class:ativa={movel === 'entrada'}>
    {@render entrada()}
  </section>
  <section class="painel-direito" class:ativa={movel !== 'entrada'}>
    <div class="abas-desktop">
      <Tabs items={abasDireita} bind:value={painelDireito} label="Painel do projeto" />
    </div>
    <div class="conteudo-direito">
      {#if abaDireita === 'fechar'}
        {@render fechar()}
      {:else if abaDireita === 'telemetria'}
        {@render telemetria(leitura)}
      {:else if abaDireita === 'grafico'}
        {@render grafico(leitura)}
      {:else}
        {@render diario()}
      {/if}
    </div>
  </section>
</div>

<Drawer bind:open={gaveta} title="Contexto do projeto">
  {@render contexto()}
</Drawer>

<style>
  .bancada
  {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 360px;
    align-items: start;
    border: 0;
    border-radius: var(--radius-none);
    background: transparent;
  }
  .barra
  {
    grid-column: 1;
    grid-row: 1;
    min-height: 50px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 0;
  }
  .barra :global(.ui-button svg)
  {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
  }
  .seletor-movel
  {
    display: none;
  }
  .entrada
  {
    grid-column: 1;
    grid-row: 2;
    min-width: 0;
    padding: var(--space-8) var(--space-24) var(--space-24) 0;
    border-right: 0;
  }
  .painel-direito
  {
    grid-column: 2;
    grid-row: 1 / span 2;
    position: sticky;
    top: var(--header-altura);
    max-height: calc(100vh - var(--header-altura) - var(--status-altura));
    border-left: 1px solid var(--color-line);
    min-width: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--s-painel);
  }
  .conteudo-direito
  {
    min-height: 0;
    flex: 1;
    overflow: auto;
    padding: var(--space-16) var(--space-24) var(--space-24);
  }
  .abas-desktop :global(.tabs)
  {
    width: 100%;
  }
  .abas-desktop :global(.tabs button)
  {
    flex: 1 1 0;
    min-width: 0;
    padding: 0 6px;
    font-size: var(--font-size-sm);
  }
  @media (width <= 1100px)
  {
    .bancada { grid-template-columns: minmax(0, 1fr) 300px; }
    .entrada { padding-right: var(--space-16); }
    .conteudo-direito { padding: var(--space-16); }
  }
  @media (width <= 840px)
  {
    .bancada
    {
      grid-template-columns: 1fr;
    }
    .barra, .entrada, .painel-direito
    {
      grid-column: 1;
      grid-row: auto;
    }
    .barra
    {
      gap: 10px;
      align-items: stretch;
      flex-direction: column;
    }
    .seletor-movel
    {
      display: block;
    }
    .abas-desktop
    {
      display: none;
    }
    .entrada, .painel-direito
    {
      display: none;
      border-right: none;
    }
    .painel-direito
    {
      position: static;
      top: auto;
      max-height: none;
      overflow: visible;
    }
    .entrada.ativa, .painel-direito.ativa
    {
      display: block;
      padding: 12px 0;
    }
    .painel-direito.ativa
    {
      display: flex;
      padding: 0;
    }
  }
</style>
