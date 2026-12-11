<script lang="ts">
  import type { Pessoa } from '@supervisao/core';
  import RegrasDescartePainel from '#lib/painel/RegrasDescartePainel.svelte';
  import Field from '#lib/ui/Field.svelte';
  import InputGroup from '#lib/ui/InputGroup.svelte';

  let {
    pastaAtual = $bindable(),
    pastas,
    novaPasta = $bindable(),
    criarPasta,
    pessoas,
    pessoaFocada = $bindable(),
    novaPessoa = $bindable(),
    adicionarPessoa,
    removerPessoa,
    aoCapacidade,
    abrirEquipe,
    regras,
    aoAdicionarRegras,
    aoRemoverRegra,
    aoLimparRegras,
  }: {
    pastaAtual: string;
    pastas: string[];
    novaPasta: string;
    criarPasta: () => void;
    pessoas: Pessoa[];
    pessoaFocada: string | null;
    novaPessoa: string;
    adicionarPessoa: () => void;
    removerPessoa: (pessoa: Pessoa) => void;
    aoCapacidade: (pessoaId: string, horas: string) => void;
    abrirEquipe: () => void;
    regras: string[];
    aoAdicionarRegras: (novas: string[]) => void;
    aoRemoverRegra: (regra: string) => void;
    aoLimparRegras: () => void;
  } = $props();

  let regrasAbertas = $state(false);
</script>

<div class="coluna">
  <Field label="Projeto" hint="Troque o projeto ativo ou crie um novo.">
    <select class="ui-control" bind:value={pastaAtual}>
      {#each pastas as p (p)}<option value={p}>{p}</option>{/each}
    </select>
  </Field>
  <InputGroup
    bind:value={novaPasta}
    placeholder="Novo projeto"
    label="Novo projeto"
    actionLabel="Criar projeto"
    disabled={!novaPasta.trim()}
    onaction={criarPasta}
  />

  <div class="bloco">
    <div class="topo">
      <h2>Equipe <span class="maquina">{pastaAtual}</span></h2>
      <span class="maquina">{pessoas.length}</span>
    </div>
    {#if pessoas.length}
      <ul>
        {#each pessoas as p (p.id)}
          <li>
            <button type="button" class="nome" aria-pressed={pessoaFocada === p.id} onclick={() => (pessoaFocada = pessoaFocada === p.id ? null : p.id)}>
              {p.nome}
            </button>
            <label class="carga">
              <span class="sr">Carga horária semanal de {p.nome}</span>
              <input class="ui-control" type="number" min="4" max="120" value={p.capacidadeHorasSemana || 40} aria-label="Carga horária semanal de {p.nome}" onchange={(e) => aoCapacidade(p.id, e.currentTarget.value)} />
              <span>h</span>
            </label>
            <button type="button" class="tirar" aria-label="Remover {p.nome} do projeto" onclick={() => removerPessoa(p)}>×</button>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="vazio">Nenhuma pessoa neste projeto.</p>
    {/if}
    <InputGroup
      bind:value={novaPessoa}
      placeholder="Adicionar pessoa"
      label="Adicionar pessoa ao projeto"
      actionLabel="Adicionar pessoa"
      disabled={!novaPessoa.trim()}
      onaction={adicionarPessoa}
    />
    <button type="button" class="texto" onclick={abrirEquipe}>Gerenciar equipe</button>
  </div>

  <button type="button" class="texto" onclick={() => (regrasAbertas = true)}>
    Regras de descarte <span class="maquina">{regras.length}</span>
  </button>
</div>

{#if regrasAbertas}
  <div class="gaveta" role="dialog" aria-label="Regras de descarte">
    <div class="gaveta-topo">
      <h2>Regras de descarte</h2>
      <button type="button" class="texto" onclick={() => (regrasAbertas = false)}>Fechar</button>
    </div>
    <RegrasDescartePainel {regras} prefixo={pastaAtual} {aoAdicionarRegras} {aoRemoverRegra} {aoLimparRegras} iniciaAberta />
  </div>
{/if}

<style>
  .coluna
  {
    display: grid;
    align-content: start;
    gap: 16px;
  }
  .bloco
  {
    display: grid;
    gap: 8px;
    font-size: var(--font-size-label);
    color: var(--t-2);
  }
  h2
  {
    margin: 0;
    font-size: var(--font-size-label);
    font-weight: 600;
    color: var(--t-1);
  }
  .topo
  {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }
  ul
  {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
  }
  li
  {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 72px 16px;
    align-items: center;
    gap: 8px;
    min-height: 36px;
    border-top: 1px solid var(--l-divisor);
  }
  .carga
  {
    display: flex;
    align-items: center;
    gap: 4px;
    color: var(--t-3);
    font-size: var(--font-size-xs);
  }
  .carga input
  {
    width: 48px;
    min-height: 28px;
    padding: 2px 6px;
    text-align: right;
  }
  .sr
  {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .nome
  {
    flex: 1;
    min-width: 0;
    border: none;
    background: transparent;
    color: var(--t-1);
    text-align: left;
    padding: 6px 0;
    font-size: var(--font-size-label);
  }
  .nome[aria-pressed='true']
  {
    color: var(--t-1);
    background: var(--s-hover);
    box-shadow: var(--shadow-deviation);
  }
  .nome:hover:not(:disabled), button.texto:hover:not(:disabled)
  {
    background: transparent;
    border-color: transparent;
    color: var(--t-1);
  }
  .tirar:hover:not(:disabled)
  {
    background: transparent;
    border-color: transparent;
    color: var(--erro);
  }
  .tirar, button.texto
  {
    border: none;
    background: transparent;
    color: var(--t-2);
    padding: 0;
    font-size: var(--font-size-label);
  }
  button.texto
  {
    display: flex;
    justify-content: space-between;
    justify-self: stretch;
    width: 100%;
    text-align: left;
  }
  .vazio
  {
    margin: 0;
    color: var(--t-2);
    font-size: var(--font-size-label);
  }
  .gaveta
  {
    position: fixed;
    z-index: var(--z-drawer);
    top: var(--header-altura);
    bottom: var(--status-altura);
    left: 0;
    width: min(440px, 100vw);
    padding: 16px;
    overflow: auto;
    background: var(--s-elevada);
    border-right: 1px solid var(--l-divisor);
  }
  .gaveta-topo
  {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 12px;
  }
</style>
