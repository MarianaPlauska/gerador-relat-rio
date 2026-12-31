<script lang="ts">
  import Icon from '#lib/ui/Icon.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import { entradaResumo } from '#lib/demandas/entradaResumo.svelte.ts';
  import { retornosResumo } from '#lib/retornosResumo.svelte.ts';
  import { gruposMenu, inicioMenu, type GrupoMenu, type ItemMenu } from './navigation';

  let {
    caminho,
    recolhida = false,
    embutida = false,
    aoAlternar,
    aonavegar,
  }: {
    caminho: string;
    recolhida?: boolean;
    embutida?: boolean;
    aoAlternar?: () => void;
    aonavegar?: () => void;
  } = $props();

  let aberto = $state('');
  let maisAberto = $state<boolean>();

  const ativo = (href: string) => caminho === href || (href !== '/' && caminho.startsWith(`${href}/`));
  const grupoAtivo = (grupo: GrupoMenu) => grupo.itens.some((item) => ativo(item.href));

  function mostrar(id: string)
  {
    if (recolhida) aberto = id;
  }

  function esconder(evento: MouseEvent | FocusEvent)
  {
    const raiz = evento.currentTarget as HTMLElement;
    const proximo = 'relatedTarget' in evento ? evento.relatedTarget as Node | null : null;
    if (proximo && raiz.contains(proximo)) return;
    aberto = '';
  }

  function ir(evento?: MouseEvent)
  {
    aberto = '';
    aonavegar?.();
    evento?.stopPropagation();
  }
</script>

<svelte:window onkeydown={(evento) => { if (evento.key === 'Escape') aberto = ''; }} />

<aside class="sidebar" data-recolhida={recolhida && !embutida} data-embutida={embutida} aria-label="Seções">
  {#if !embutida}
    <div class="borda">
      <IconButton
        label={recolhida ? 'Expandir navegação (Ctrl+B)' : 'Recolher navegação (Ctrl+B)'}
        variant="ghost"
        expanded={!recolhida}
        onclick={aoAlternar}
      >
        {#snippet icon()}
          <Icon name="sidebar" />
        {/snippet}
      </IconButton>
    </div>
  {/if}

  <nav class="lista" aria-label="Navegação principal">
    {#if recolhida && !embutida}
      <a class="trilho" href={inicioMenu.href} aria-current={ativo(inicioMenu.href) ? 'page' : undefined} aria-label={inicioMenu.nome} onclick={() => ir()}>
        <Icon name="home" />
        <span class="dica" role="tooltip" aria-hidden="true">{inicioMenu.nome}</span>
      </a>
      {#each gruposMenu as grupo (grupo.id)}
        <div
          class="grupo"
          role="group"
          aria-label={grupo.nome}
          onmouseenter={() => mostrar(grupo.id)}
          onmouseleave={esconder}
          onfocusin={() => mostrar(grupo.id)}
          onfocusout={esconder}
        >
          <button
            type="button"
            class="trilho"
            data-ativo={grupoAtivo(grupo)}
            aria-expanded={aberto === grupo.id}
            aria-haspopup="true"
            aria-label={grupo.nome}
            onclick={() => (aberto = aberto === grupo.id ? '' : grupo.id)}
          >
            <Icon name={grupo.icone} />
            <span class="dica" role="tooltip" aria-hidden="true">{grupo.nome}</span>
          </button>
          {#if aberto === grupo.id}
            <div class="voo" role="group" aria-label={grupo.nome}>
              <div class="voo-painel">
                <p>{grupo.nome}</p>
                {#each grupo.itens as item (item.href)}
                  {@render destino(item)}
                {/each}
              </div>
            </div>
          {/if}
        </div>
      {/each}
    {:else}
      <a class="item" href={inicioMenu.href} aria-current={ativo(inicioMenu.href) ? 'page' : undefined} onclick={() => ir()}>{inicioMenu.nome}</a>
      {#each gruposMenu as grupo (grupo.id)}
        {@const mostra = !grupo.recolhivel || (maisAberto ?? grupoAtivo(grupo))}
        <div class="grupo" role="group" aria-label={grupo.nome}>
          {#if grupo.recolhivel}
            <button type="button" class="grupo-nome" aria-expanded={mostra} onclick={() => (maisAberto = !mostra)}>
              <span><b>{grupo.nome}</b><span class="serve">{grupo.serve}</span></span>
              <Icon name="chevron" />
            </button>
          {:else}
            <p class="grupo-nome"><b>{grupo.nome}</b><span class="serve">{grupo.serve}</span></p>
          {/if}
          {#if mostra}
            {#each grupo.itens as item (item.href)}
              {@render destino(item)}
            {/each}
          {/if}
        </div>
      {/each}
    {/if}
  </nav>
</aside>

{#snippet destino(item: ItemMenu)}
  <a
    class="item"
    href={item.href}
    aria-current={ativo(item.href) ? 'page' : undefined}
    title={item.dica}
    onclick={() => ir()}
  >
    <span>{item.nome}</span>
    {#if item.href === '/entrada' && entradaResumo.total > 0}
      <span class="contador">{entradaResumo.total}</span>
    {/if}
    {#if item.href === '/retornos' && retornosResumo.total > 0}
      <span class="contador" data-alerta={retornosResumo.duvidas > 0 ? 'true' : undefined}>
        {retornosResumo.total}
      </span>
    {/if}
  </a>
{/snippet}

<style>
  .sidebar
  {
    position: fixed;
    z-index: var(--z-sidebar);
    top: var(--header-altura);
    bottom: var(--status-altura);
    left: 0;
    width: var(--shell-sidebar);
    display: flex;
    flex-direction: column;
    border-right: 1px solid var(--color-line);
    border-radius: var(--radius-none);
    background: var(--color-surface);
    color: var(--color-ink);
    transition: width var(--motion-fast) var(--motion-ease);
  }
  .sidebar[data-recolhida='true']
  {
    width: var(--shell-rail);
  }
  .sidebar[data-embutida='true']
  {
    position: static;
    width: auto;
    border: 0;
    background: transparent;
  }
  .borda
  {
    display: flex;
    justify-content: flex-end;
    padding: var(--space-8);
    border-bottom: 1px solid var(--color-line);
  }
  .sidebar[data-recolhida='true'] .borda
  {
    justify-content: center;
    padding-right: 0;
    padding-left: 0;
  }
  .lista
  {
    min-height: 0;
    flex: 1;
    overflow: auto;
    padding: var(--space-8) 0 var(--space-16);
  }
  .sidebar[data-recolhida='true'] .lista
  {
    overflow: visible;
  }
  .grupo
  {
    position: relative;
  }
  .grupo + .grupo
  {
    margin-top: var(--space-16);
  }
  .grupo-nome
  {
    margin: 0;
    display: grid;
    padding: var(--space-8) var(--space-16) var(--space-4);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    font-weight: 400;
    text-align: left;
  }
  .grupo-nome b
  {
    display: block;
    font-weight: 600;
  }
  .serve
  {
    color: var(--color-muted);
  }
  button.grupo-nome
  {
    width: 100%;
    grid-template-columns: 1fr auto;
    align-items: center;
    min-height: var(--space-40);
    border: 0;
    border-radius: var(--radius-none);
    background: transparent;
    cursor: pointer;
  }
  button.grupo-nome:hover
  {
    background: var(--color-hover);
  }
  button.grupo-nome:focus-visible
  {
    outline: 2px solid var(--color-accent);
    outline-offset: -2px;
  }
  button.grupo-nome[aria-expanded='true'] :global(svg)
  {
    transform: rotate(180deg);
  }
  .item
  {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-8);
    min-height: var(--space-32);
    padding: 0 var(--space-16);
    border-radius: var(--radius-none);
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    text-decoration: none;
  }
  .contador
  {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: var(--space-20);
    padding: 0 var(--space-4);
    border-radius: var(--radius-control);
    background: var(--color-accent);
    color: var(--color-on-accent);
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }
  .contador[data-alerta='true']
  {
    background: var(--color-danger);
    color: var(--color-on-accent);
  }
  .grupo .item
  {
    padding-left: var(--space-24);
  }
  .trilho
  {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    min-height: var(--space-40);
    padding: 0;
    border: 0;
    border-radius: var(--radius-none);
    background: transparent;
    color: var(--color-muted);
    cursor: pointer;
  }
  .item:hover,
  .trilho:hover
  {
    background: var(--color-hover);
    color: var(--color-ink);
  }
  .item[aria-current='page'],
  .trilho[aria-current='page'],
  .trilho[data-ativo='true']
  {
    background: var(--color-hover);
    color: var(--color-ink);
    box-shadow: var(--shadow-deviation);
  }
  .item:focus-visible,
  .trilho:focus-visible
  {
    outline: 2px solid var(--color-accent);
    outline-offset: -2px;
  }
  .dica
  {
    position: absolute;
    z-index: var(--z-header);
    top: 50%;
    left: calc(100% + var(--space-8));
    display: none;
    padding: var(--space-4) var(--space-8);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    background: var(--color-surface);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    white-space: nowrap;
    transform: translateY(-50%);
    pointer-events: none;
  }
  .trilho:hover > .dica,
  .trilho:focus-visible > .dica
  {
    display: block;
  }
  .trilho[aria-expanded='true'] > .dica
  {
    display: none;
  }
  .voo
  {
    position: absolute;
    z-index: var(--z-header);
    top: 0;
    left: 100%;
    padding-left: var(--space-8);
  }
  .voo-painel
  {
    min-width: 220px;
    display: grid;
    gap: var(--space-4);
    padding: var(--space-8);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-panel);
    background: var(--color-surface);
  }
  .voo-painel p
  {
    margin: 0;
    padding: var(--space-4) var(--space-8);
    color: var(--color-faint);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    font-weight: 400;
  }
</style>
