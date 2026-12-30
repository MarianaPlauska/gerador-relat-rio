<script lang="ts">
  import type { Snippet } from 'svelte';
  import Button from '#lib/ui/Button.svelte';
  import Drawer from '#lib/ui/Drawer.svelte';
  import Tabs from '#lib/ui/Tabs.svelte';
  import type { LeituraViva } from './leitura.ts';

  let {
    contexto,
    entrada,
    diario,
    extras,
    grafico,
    fechar,
    leitura,
    temArquivos = false,
    movel = $bindable('entrada'),
    gaveta = $bindable(false),
  }: {
    contexto: Snippet;
    entrada: Snippet;
    diario: Snippet;
    extras: Snippet;
    grafico: Snippet<[LeituraViva]>;
    fechar: Snippet;
    leitura: LeituraViva;
    temArquivos?: boolean;
    movel?: 'entrada' | 'fechar' | 'diario' | 'grafico';
    gaveta?: boolean;
  } = $props();

  let painelDireito = $state('fechar');
  const abasDireita = [
    { id: 'fechar', label: 'Gerar relatório' },
    { id: 'grafico', label: 'Carga' },
    { id: 'diario', label: 'Histórico' },
  ];
  const abasMoveis = [{ id: 'entrada', label: 'Demandas' }, { id: 'fechar', label: 'Gerar' }, ...abasDireita.slice(1)];
  const abaDireita = $derived(movel === 'entrada' ? painelDireito : movel);

  $effect(() =>
  {
    if (temArquivos) return;
    painelDireito = 'fechar';
    movel = 'entrada';
  });
</script>

{#if temArquivos}
  <div class="seletor-movel"><Tabs items={abasMoveis} bind:value={movel} label="Partes do registro" /></div>
  <div class="bancada">
    <section class="entrada" class:ativa={movel === 'entrada'}>
      {@render entrada()}
      <div class="seguir"><Button variant="primary" onclick={() => (movel = 'fechar')}>Continuar para gerar o relatório</Button></div>
    </section>
    <section class="painel-direito" class:ativa={movel !== 'entrada'}>
      <div class="abas-desktop"><Tabs items={abasDireita} bind:value={painelDireito} label="Fechamento do registro" /></div>
      <div class="conteudo-direito">
        {#if abaDireita === 'grafico'}
          {@render grafico(leitura)}
        {:else if abaDireita === 'diario'}
          {@render diario()}
        {:else}
          {@render fechar()}
        {/if}
      </div>
    </section>
  </div>
{:else}
  <div class="inicio">
    {@render entrada()}
    {@render diario()}
    <div>{@render extras()}</div>
  </div>
{/if}

<Drawer bind:open={gaveta} title="Projeto e equipe">
  {@render contexto()}
</Drawer>

<style>
  .inicio { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-32); }
  .bancada
  {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 360px;
    align-items: start;
    gap: var(--space-32);
  }
  .entrada { min-width: 0; }
  .painel-direito
  {
    position: sticky;
    top: var(--header-altura);
    display: flex;
    flex-direction: column;
    min-width: 0;
    max-height: calc(100vh - var(--header-altura) - var(--status-altura));
    overflow: hidden;
  }
  .conteudo-direito { flex: 1; min-height: 0; overflow: auto; padding: var(--space-16) var(--space-4) 0; }
  .seletor-movel, .seguir { display: none; }
  @media (width <= 1100px)
  {
    .bancada { grid-template-columns: minmax(0, 1fr) 300px; gap: var(--space-24); }
  }
  @media (width <= 840px)
  {
    .bancada { grid-template-columns: minmax(0, 1fr); }
    .seletor-movel { display: block; margin-bottom: var(--space-12); overflow-x: auto; }
    .abas-desktop, .entrada, .painel-direito { display: none; }
    .painel-direito { position: static; max-height: none; overflow: visible; }
    .conteudo-direito { padding: 0; overflow: visible; }
    .entrada.ativa, .painel-direito.ativa { display: block; }
    .seguir
    {
      position: sticky;
      bottom: var(--status-altura);
      display: grid;
      padding: var(--space-12) 0;
      border-top: 1px solid var(--color-line);
      background: var(--color-canvas);
    }
  }
</style>
