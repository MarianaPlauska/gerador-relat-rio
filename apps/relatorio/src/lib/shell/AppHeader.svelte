<script lang="ts">
  import AccountMenu from './AccountMenu.svelte';
  import CopilotoDrawer from '#lib/demandas/CopilotoDrawer.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import OrbisMark from '#lib/ui/OrbisMark.svelte';
  import Select from '#lib/ui/Select.svelte';

  let {
    movel,
    gavetaAberta,
    projeto,
    semana,
    opcoesProjeto,
    opcoesSemana,
    projetoTravado,
    nome,
    escuro,
    trocarTema,
    alternarNav,
    sair,
    definirProjeto,
    definirSemana,
  }: {
    movel: boolean;
    gavetaAberta: boolean;
    projeto: string;
    semana: string;
    opcoesProjeto: { id: string; label: string }[];
    opcoesSemana: { id: string; label: string }[];
    projetoTravado: boolean;
    nome: string;
    escuro: boolean;
    trocarTema: () => void;
    alternarNav: () => void;
    sair: () => void | Promise<void>;
    definirProjeto: (valor: string) => void;
    definirSemana: (valor: string) => void;
  } = $props();
</script>

<header class="cabecalho">
  {#if movel}
    <IconButton
      label={gavetaAberta ? 'Fechar navegação' : 'Abrir navegação'}
      variant="ghost"
      expanded={gavetaAberta}
      onclick={alternarNav}
    >
      {#snippet icon()}
        <Icon name={gavetaAberta ? 'close' : 'sidebar'} />
      {/snippet}
    </IconButton>
  {/if}

  <a class="marca" href="/">
    <OrbisMark size={20} />
    <span>OrbisOS</span>
  </a>

  <div class="seletor" title={projetoTravado ? 'Nesta tela a pasta do diário define o projeto' : 'Projeto'}>
    <Select
      label="Projeto"
      compact
      disabled={projetoTravado}
      options={opcoesProjeto}
      value={projeto}
      aomudar={definirProjeto}
    />
  </div>

  <div class="seletor semana">
    <Select
      label="Semana ativa"
      compact
      options={opcoesSemana}
      value={semana}
      aomudar={definirSemana}
    />
  </div>

  <div class="espaco"></div>

  <CopilotoDrawer {projeto} />

  <IconButton
    label={escuro ? 'Alternar para modo claro' : 'Alternar para modo escuro'}
    variant="ghost"
    size="compact"
    onclick={trocarTema}
  >
    {#snippet icon()}
      <Icon name={escuro ? 'sun' : 'moon'} />
    {/snippet}
  </IconButton>

  <AccountMenu {nome} {sair} />
</header>

<style>
  .cabecalho
  {
    position: fixed;
    z-index: var(--z-header);
    top: 0;
    right: 0;
    left: 0;
    height: var(--header-altura);
    display: flex;
    align-items: center;
    gap: var(--space-12);
    padding: 0 var(--space-16);
    border-bottom: 1px solid var(--color-bar-line);
    border-radius: var(--radius-none);
    background: var(--color-bar);
    color: var(--color-on-bar);
  }
  .marca
  {
    display: inline-flex;
    align-items: center;
    gap: var(--space-8);
    color: var(--color-on-bar);
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
  }
  .marca:focus-visible
  {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
  .seletor
  {
    width: 168px;
    min-width: 0;
    flex: 0 1 168px;
  }
  .seletor :global(select)
  {
    height: var(--space-32);
    min-height: var(--space-32);
    max-height: var(--space-32);
    border-color: var(--color-bar-control-line);
    background: var(--color-bar-control);
    color: var(--color-on-bar);
  }
  .seletor :global(select:hover)
  {
    border-color: var(--color-on-bar-muted);
    background: var(--color-bar-control-hover);
  }
  .seletor :global(select:disabled)
  {
    color: var(--color-on-bar-muted);
  }
  .seletor :global(option)
  {
    background: var(--color-bar);
    color: var(--color-on-bar);
  }
  .cabecalho :global(button.usuario)
  {
    display: inline-flex;
    flex: none;
    flex-flow: row nowrap;
    align-items: center;
    height: var(--space-32);
    border-color: var(--color-bar-control-line);
    background: var(--color-bar-control);
    color: var(--color-on-bar);
    white-space: nowrap;
  }
  .cabecalho :global(button.usuario:hover)
  {
    border-color: var(--color-on-bar-muted);
    background: var(--color-bar-control-hover);
  }
  .cabecalho :global(.usuario .inicial)
  {
    background: var(--color-bar-control-hover);
    color: var(--color-on-bar);
  }
  .semana
  {
    width: 148px;
    flex-basis: 148px;
  }
  .espaco
  {
    flex: 1;
  }
  .cabecalho :global(button.icone[data-variant='ghost']),
  .cabecalho :global(button.icone[data-variant='ghost']:hover)
  {
    border-color: transparent;
    background: transparent;
    color: var(--color-on-bar);
  }
  .cabecalho :global(button.icone[data-variant='ghost']:hover)
  {
    background: var(--color-bar-control-hover);
  }
  @media (width < 768px)
  {
    .cabecalho
    {
      gap: var(--space-8);
      padding: 0 var(--space-12);
    }
    .semana
    {
      display: none;
    }
    .seletor
    {
      flex: 1 1 auto;
      width: auto;
    }
  }
</style>
