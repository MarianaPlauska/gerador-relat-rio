<script lang="ts">
  import { DropdownMenu } from 'bits-ui';
  import { goto } from '$app/navigation';

  let {
    nome,
    sair,
  }: {
    nome: string;
    sair: () => void | Promise<void>;
  } = $props();
</script>

<DropdownMenu.Root>
  <DropdownMenu.Trigger class="usuario" aria-label="Menu da conta">
    <span class="inicial">{(nome || '?').charAt(0).toUpperCase()}</span>
    <span class="nome">{nome.split(' ')[0]}</span>
  </DropdownMenu.Trigger>
  <DropdownMenu.Portal>
      <DropdownMenu.Content class="menu-conta" sideOffset={8} align="end">
        <DropdownMenu.Item class="menu-item" onSelect={() => goto('/perfil')}>Meu perfil (equipe e backup)</DropdownMenu.Item>
        <DropdownMenu.Separator class="menu-separador" />
        <DropdownMenu.Item class="menu-item perigo" onSelect={sair}>Sair</DropdownMenu.Item>
      </DropdownMenu.Content>
  </DropdownMenu.Portal>
</DropdownMenu.Root>

<style>
  :global(button.usuario)
  {
    display: inline-flex;
    flex-flow: row nowrap;
    align-items: center;
    gap: var(--space-8);
    height: var(--space-32);
    min-height: var(--space-32);
    max-height: var(--space-32);
    padding: 0 var(--space-8) 0 var(--space-4);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    background: transparent;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    white-space: nowrap;
  }
  :global(.usuario:hover)
  {
    border-color: var(--color-ink);
    background: var(--color-hover);
  }
  :global(.usuario:focus-visible)
  {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
  .inicial
  {
    width: 22px;
    height: 22px;
    display: inline-grid;
    flex: none;
    place-items: center;
    border-radius: var(--radius-pill);
    background: var(--color-hover);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-2xs);
    font-weight: 600;
    line-height: 1;
  }
  .nome
  {
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    line-height: 1;
    white-space: nowrap;
  }
  :global(.menu-conta)
  {
    z-index: var(--z-drawer);
    min-width: 224px;
    padding: var(--space-8);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-panel);
    background: var(--color-surface);
    box-shadow: var(--shadow-drawer);
    color: var(--color-ink);
    font-family: var(--font-ui);
  }
  :global(.menu-item)
  {
    padding: var(--space-8);
    border-radius: var(--radius-control);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    outline: none;
    cursor: pointer;
  }
  :global(.menu-item[data-highlighted])
  {
    background: var(--color-hover);
  }
  :global(.menu-item.perigo)
  {
    color: var(--color-danger);
  }
  :global(.menu-separador)
  {
    height: 1px;
    margin: var(--space-4) 0;
    background: var(--color-line);
  }
  @media (width < 768px)
  {
    .nome { display: none; }
    :global(button.usuario) { padding-right: var(--space-4); }
  }
</style>
