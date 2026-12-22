<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { agoraLocal } from '@supervisao/core';
  import { carregar, salvar } from '#lib/armazenamento.ts';
  import { anonimizarTexto } from '#lib/correlacao/dossie.ts';
  import { copiar } from '#lib/saidas.ts';
  import { lerSessao } from '#lib/sessao.ts';
  import Button from '#lib/ui/Button.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import { snapshotCopiloto } from './assistente.ts';
  import { aplicar, linkOutlook, linkTeams, preparar, type Acao, type AcaoCard, type Rascunho } from './comando.ts';
  import type { DadosOrbis } from './crudDemandas.ts';

  let { projeto }: { projeto: string } = $props();

  let pedido = $state('');
  let resumo = $state('');
  let cards = $state<AcaoCard[]>([]);
  let rascunhos = $state<Rascunho[]>([]);
  let contatos = $state<Record<string, string>>({});
  let carregando = $state(false);
  let erro = $state('');
  let aviso = $state('');

  const uid = $props.id();
  const marcadas = $derived(cards.filter((c) => c.marcada));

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
        contatos = { ...dados.contatos };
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

  function guardarContato(chave: string, email: string)
  {
    const limpo = email.trim().toLowerCase();
    contatos = { ...contatos, [chave]: limpo };
    const dados = carregar() as DadosOrbis;
    dados.contatos = { ...dados.contatos, [chave]: limpo };
    salvar(dados);
  }

  async function copiarRascunho(r: Rascunho)
  {
    await copiar(r.assunto ? `${r.assunto}\n\n${r.texto}` : r.texto);
    aviso = 'Copiado.';
  }

  const abrir = (r: Rascunho) =>
  {
    const email = contatos[r.chave] ?? '';
    window.open(r.canal === 'teams' ? linkTeams(email, r.texto) : linkOutlook(email, r.assunto ?? '', r.texto), '_blank', 'noopener');
  };
</script>

<form
  class="bloco"
  onsubmit={(e) =>
  {
    e.preventDefault();
    void montar();
  }}
>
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

{#if rascunhos.length}
  <section class="grupo" aria-label="Rascunhos de mensagem">
    {#each rascunhos as r, i (i)}
      <div class="item">
        <div class="cabeca">
          <b>{r.titulo}</b>
          <span class="acoes">
            <IconButton label={`Copiar ${r.titulo}`} size="compact" variant="ghost" onclick={() => copiarRascunho(r)}>
              {#snippet icon()}<Icon name="copy" />{/snippet}
            </IconButton>
            <IconButton label={r.canal === 'teams' ? `Abrir no Teams: ${r.titulo}` : `Abrir no Outlook: ${r.titulo}`} size="compact" variant="ghost" onclick={() => abrir(r)}>
              {#snippet icon()}<Icon name="external" />{/snippet}
            </IconButton>
          </span>
        </div>
        {#if !contatos[r.chave]}
          <label class="contato">
            E-mail de {r.nome}
            <input type="email" placeholder="nome@empresa.com.br" onchange={(e) => guardarContato(r.chave, e.currentTarget.value)} />
          </label>
        {/if}
        {#if r.assunto}<p class="assunto">Assunto: {r.assunto}</p>{/if}
        <textarea rows={Math.min(12, r.texto.split('\n').length + 1)} bind:value={r.texto} aria-label={`Texto de ${r.titulo}`}></textarea>
      </div>
    {/each}
  </section>
{/if}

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
  .nota,
  .assunto
  {
    margin: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
  }

  .assunto
  {
    color: var(--color-ink);
  }

  textarea,
  input
  {
    padding: var(--space-8);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    background: var(--color-field);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }

  textarea
  {
    resize: vertical;
  }

  input
  {
    height: var(--size-control);
  }

  textarea:focus-visible,
  input:focus-visible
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

  .cabeca
  {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-8);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }

  .acoes
  {
    display: inline-flex;
    gap: var(--space-4);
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

  .contato
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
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
