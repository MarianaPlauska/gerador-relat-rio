<script lang="ts">
  import { DropdownMenu } from 'bits-ui';
  import { goto } from '$app/navigation';
  import { nuvem } from '#lib/nuvem.svelte.ts';

  let {
    nome,
    escuro,
    trocarTema,
    baixarBackup,
    sair,
  }: {
    nome: string;
    escuro: boolean;
    trocarTema: () => void;
    baixarBackup: () => void;
    sair: () => void | Promise<void>;
  } = $props();
</script>

<div class="acoes">
  <button class="tema" onclick={trocarTema} title="Trocar tema" aria-label="Trocar para o tema {escuro ? 'claro' : 'escuro'}">
    {#if escuro}
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="5" /><path d="M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5" /></svg>
    {:else}
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" /></svg>
    {/if}
  </button>

  <DropdownMenu.Root>
    <DropdownMenu.Trigger class="usuario" aria-label="Menu da conta">
      <span class="inicial">{(nome || '?').charAt(0).toUpperCase()}</span>
      <span class="nome">{nome.split(' ')[0]}</span>
    </DropdownMenu.Trigger>
    <DropdownMenu.Portal>
      <DropdownMenu.Content class="menu-conta" sideOffset={8} align="end">
        <div class="menu-titulo">
          {nome || 'sem nome'}
          <span>{nuvem.email ?? (nuvem.verificando ? 'verificando conta...' : 'modo local')}</span>
        </div>
        <DropdownMenu.Item class="menu-item" onSelect={() => goto('/perfil')}>Meu perfil e pedidos</DropdownMenu.Item>
        <DropdownMenu.Item class="menu-item" onSelect={() => goto('/perfil#seguranca')}>Trocar / recuperar senha</DropdownMenu.Item>
        <DropdownMenu.Item class="menu-item" onSelect={() => goto('/comecar')}>Pasta e equipe (início)</DropdownMenu.Item>
        <DropdownMenu.Item class="menu-item" onSelect={() => goto('/retornos')}>Retornos dos links</DropdownMenu.Item>
        <DropdownMenu.Item class="menu-item" onSelect={baixarBackup}>Baixar backup</DropdownMenu.Item>
        <DropdownMenu.Item class="menu-item" onSelect={trocarTema}>Tema {escuro ? 'claro' : 'escuro'}</DropdownMenu.Item>
        <DropdownMenu.Separator class="menu-separador" />
        <DropdownMenu.Item class="menu-item perigo" onSelect={sair}>Sair</DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  </DropdownMenu.Root>
</div>

<style>
  .acoes
  {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .tema
  {
    width: 34px;
    height: 34px;
    display: grid;
    place-items: center;
    padding: 0;
    overflow: hidden;
    border: none;
    background: transparent;
    color: var(--t-2);
  }
  .tema:hover:not(:disabled)
  {
    border: none;
    background: var(--s-hover);
    color: var(--t-1);
  }
  .tema svg
  {
    width: 18px;
    height: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linecap: round;
  }
  :global(.usuario)
  {
    min-height: 34px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 2px 10px 2px 2px;
    border: 1px solid var(--l-controle);
    border-radius: var(--raio-controle);
    background: transparent;
    color: var(--t-1);
  }
  :global(.usuario:hover)
  {
    border-color: var(--l-forte) !important;
    background: var(--s-hover) !important;
  }
  .inicial
  {
    width: 28px;
    height: 28px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--s-hover);
    font-weight: 600;
  }
  .nome
  {
    font-size: 0.8rem;
  }
  :global(.menu-conta)
  {
    z-index: 80;
    min-width: 224px;
    padding: 6px;
    border: 1px solid var(--l-controle);
    border-radius: var(--raio);
    background: var(--s-elevada);
    box-shadow: var(--sombra-flutuante);
  }
  .menu-titulo
  {
    display: grid;
    gap: 2px;
    padding: 5px 8px 9px;
    color: var(--t-2);
    font-size: 0.75rem;
  }
  .menu-titulo span
  {
    color: var(--t-3);
    font-size: 0.68rem;
  }
  :global(.menu-item)
  {
    padding: 8px;
    border-radius: var(--raio-pequeno);
    color: var(--t-1);
    font-size: 0.82rem;
    outline: none;
  }
  :global(.menu-item[data-highlighted])
  {
    background: var(--s-hover);
  }
  :global(.menu-item.perigo)
  {
    color: var(--erro);
  }
  :global(.menu-separador)
  {
    height: 1px;
    margin: 4px 0;
    background: var(--l-divisor);
  }
  @media (max-width: 700px)
  {
    .nome { display: none; }
    :global(.usuario) { padding-right: 2px; }
  }
</style>
