<script lang="ts">
  import type { GrupoMenu } from './navigation';

  let {
    grupo,
    caminho,
    aberto = $bindable(false),
    aoNavegar,
  }: {
    grupo: GrupoMenu;
    caminho: string;
    aberto?: boolean;
    aoNavegar: () => void;
  } = $props();

  const ativo = $derived(grupo.itens.some((item) => caminho === item.href));
</script>

<div
  class="grupo"
  onmouseenter={() => (aberto = true)}
  onmouseleave={() => (aberto = false)}
>
  <button
    type="button"
    class="gatilho"
    class:ativo
    aria-expanded={aberto}
    onclick={() => (aberto = !aberto)}
  >
    <span>{grupo.nome}</span>
    <svg class:aberta={aberto} viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
  </button>
  {#if aberto}
    <div class="menu" role="menu">
      {#each grupo.itens as item (item.href)}
        <a
          href={item.href}
          role="menuitem"
          class:ativo={caminho === item.href}
          onclick={() => { aberto = false; aoNavegar(); }}
        >
          <b>{item.nome}</b>
          <small>{item.dica}</small>
        </a>
      {/each}
    </div>
  {/if}
</div>

<style>
  .grupo
  {
    position: relative;
    height: 100%;
  }
  .gatilho
  {
    position: relative;
    height: 100%;
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 0 10px;
    border: none;
    border-radius: 0;
    background: transparent;
    color: var(--t-2);
    font-size: 0.82rem;
    white-space: nowrap;
  }
  .gatilho::after
  {
    content: '';
    position: absolute;
    right: 10px;
    bottom: 0;
    left: 10px;
    height: 2px;
    background: transparent;
  }
  .gatilho:hover:not(:disabled)
  {
    border: none;
    background: var(--s-hover);
    color: var(--t-1);
  }
  .gatilho.ativo
  {
    color: var(--t-1);
  }
  .gatilho.ativo::after
  {
    background: var(--marca);
  }
  svg
  {
    width: 13px;
    height: 13px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
    opacity: 0.72;
    transition: transform var(--motion-fast) var(--motion-ease);
  }
  svg.aberta
  {
    transform: rotate(180deg);
  }
  .menu
  {
    position: absolute;
    top: 100%;
    left: 0;
    z-index: 50;
    min-width: 272px;
    display: grid;
    gap: 2px;
    padding: 6px;
    border: 1px solid var(--l-controle);
    border-radius: 0 0 var(--raio) var(--raio);
    background: var(--s-elevada);
    box-shadow: var(--sombra-flutuante);
    animation: entrar var(--motion-fast) var(--motion-ease);
  }
  .menu a
  {
    display: grid;
    gap: 2px;
    padding: 9px 10px;
    border-radius: var(--raio-pequeno);
    color: var(--t-1);
    text-decoration: none;
  }
  .menu a:hover, .menu a.ativo
  {
    background: var(--s-hover);
  }
  .menu a.ativo
  {
    box-shadow: inset 2px 0 var(--marca);
  }
  b
  {
    font-size: 0.82rem;
    font-weight: 500;
  }
  small
  {
    color: var(--t-3);
    font-size: 0.72rem;
  }
  @keyframes entrar
  {
    from { opacity: 0; transform: translateY(-4px); }
  }
</style>
