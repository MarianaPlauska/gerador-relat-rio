<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { agoraLocal } from '@supervisao/core';
  import { carregar, salvar } from '#lib/armazenamento.ts';
  import { anonimizarTexto } from '#lib/correlacao/dossie.ts';
  import { lerSessao } from '#lib/sessao.ts';
  import Button from '#lib/ui/Button.svelte';
  import Select from '#lib/ui/Select.svelte';
  import { snapshotCopiloto } from './assistente.ts';
  import { aplicar, preparar, type Acao, type AcaoCard, type Rascunho } from './comando.ts';
  import type { DadosOrbis } from './crudDemandas.ts';
  import ListaRascunhos from './ListaRascunhos.svelte';

  let { projeto }: { projeto: string } = $props();

  // o redator usa o mesmo caminho do comando: a IA só escreve sobre os números do painel
  const modelos: Record<string, string> = {
    diretoria: 'Escreva um e-mail para a diretoria com o estado da semana: o que foi entregue, o que está atrasado ou em risco com os códigos, e as decisões que preciso.',
    tradeoff: 'Escreva um memorando de trade-off por e-mail para a diretoria: se for preciso priorizar, o que fica e o que sai da semana entre as demandas em risco, citando códigos e prazos.',
    ata: 'Escreva por e-mail ao gestor a ata da semana: entregas, demandas atrasadas ou em risco com os códigos, combinados e próximos passos.',
  };

  let modelo = $state('');
  let pedido = $state('');
  let resumo = $state('');
  let cards = $state<AcaoCard[]>([]);
  let rascunhos = $state<Rascunho[]>([]);
  let carregando = $state(false);
  let erro = $state('');
  let aviso = $state('');

  const uid = $props.id();
  const marcadas = $derived(cards.filter((c) => c.marcada));

  function usarModelo(valor: string)
  {
    modelo = valor;
    if (modelos[valor]) pedido = modelos[valor];
  }

  async function montar()
  {
    if (!pedido.trim()) return;
    carregando = true;
    erro = '';
    aviso = '';
    cards = [];
    rascunhos = [];
    try
    {
      const dados = carregar() as DadosOrbis;
      const r = await fetch('/api/ia/comando', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pedido: anonimizarTexto(pedido.trim()), snapshot: snapshotCopiloto(dados, projeto), hoje: agoraLocal().slice(0, 10) }),
      });
      const json = await r.json().catch(() => ({ erro: 'Resposta inválida do servidor.' }));
      if (!r.ok) erro = json.erro ?? 'O assistente não respondeu.';
      else if (json.disponivel === false) erro = json.mensagem;
      else
      {
        resumo = json.resumo;
        ({ cards, rascunhos } = preparar(dados, json.acoes as Acao[], projeto));
        if (!cards.length && !rascunhos.length) erro = resumo || 'Não encontrei nada para fazer nesse pedido.';
      }
    }
    catch
    {
      erro = 'Sem conexão com o servidor.';
    }
    finally
    {
      carregando = false;
    }
  }

  function aprovar()
  {
    const dados = carregar() as DadosOrbis;
    const por = lerSessao()?.nome || dados.identificacao.elaboradoPor || 'Sem nome';
    const feitos = aplicar(dados, cards, por, agoraLocal(), projeto);
    salvar(dados);
    cards = [];
    aviso = `Salvo: ${feitos.join(', ')}.`;
    if (!rascunhos.length && page.url.pathname !== '/demandas') void goto('/demandas');
  }
</script>

<form
  class="bloco"
  onsubmit={(e) =>
  {
    e.preventDefault();
    void montar();
  }}
>
  <Select
    label="Começar de um modelo"
    value={modelo}
    aomudar={usarModelo}
    options={[{ id: '', label: 'Pedido livre' }, { id: 'diretoria', label: 'E-mail para a diretoria' }, { id: 'tradeoff', label: 'Memorando de trade-off' }, { id: 'ata', label: 'Ata da semana' }]}
  />
  <label for="{uid}-pedido">O que precisa ser feito</label>
  <textarea id="{uid}-pedido" rows="3" maxlength="2000" bind:value={pedido} placeholder="DEV-120 voltou do PR, avisa o Rodrigo e manda pro gestor que dezembro aperta"></textarea>
  <p class="nota">Nada é salvo nem enviado antes da sua aprovação.</p>
  <div class="rodape"><Button type="submit" loading={carregando} disabled={!pedido.trim()}>Preparar</Button></div>
</form>

{#if resumo && (cards.length || rascunhos.length)}<p class="nota">{resumo}</p>{/if}

{#if cards.length}
  <section class="grupo" aria-label="Mudanças nos cards">
    {#each cards as c, i (i)}
      <div class="item">
        <label class="marca"><input type="checkbox" bind:checked={c.marcada} /> <b>{c.titulo}</b></label>
        <table>
          <thead><tr><th>Campo</th><th>Antes</th><th>Depois</th></tr></thead>
          <tbody>
            {#each c.lista as m (m.campo)}
              <tr><td>{m.campo}</td><td class="antes">{m.antes || 'vazio'}</td><td>{m.depois || 'vazio'}</td></tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/each}
    <div class="rodape"><Button variant="primary" disabled={!marcadas.length} onclick={aprovar}>Aprovar {marcadas.length}</Button></div>
  </section>
{/if}

{#if rascunhos.length}<ListaRascunhos bind:rascunhos />{/if}

{#if erro}<p class="erro" role="alert">{erro}</p>{/if}
{#if aviso}<p class="ok" role="status">{aviso}</p>{/if}

<style>
  .bloco,
  .grupo
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-12);
  }

  label,
  .nota
  {
    margin: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
  }

  textarea
  {
    padding: var(--space-8);
    resize: vertical;
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    background: var(--color-field);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }

  textarea:focus-visible
  {
    outline: none;
    box-shadow: var(--shadow-focus);
  }

  .rodape
  {
    display: flex;
    justify-content: flex-end;
  }

  .item
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
    padding-top: var(--space-12);
    border-top: 1px solid var(--color-line);
  }

  .marca
  {
    display: flex;
    align-items: center;
    gap: var(--space-8);
    min-height: var(--size-control);
    color: var(--color-ink);
    font-size: var(--font-size-ui);
  }

  table
  {
    width: 100%;
    border-collapse: collapse;
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }

  th,
  td
  {
    padding: var(--space-4) var(--space-8);
    border-bottom: 1px solid var(--color-line);
    color: var(--color-ink);
    text-align: left;
    vertical-align: top;
  }

  th
  {
    color: var(--color-muted);
    font-size: var(--font-size-label);
    font-weight: 600;
  }

  .antes
  {
    color: var(--color-muted);
  }

  .erro,
  .ok
  {
    margin: 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }

  .erro
  {
    color: var(--color-danger);
  }

  .ok
  {
    color: var(--color-ok);
  }
</style>
