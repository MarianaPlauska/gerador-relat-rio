<script lang="ts">
  import { carregar, salvar } from '#lib/armazenamento.ts';
  import { copiar } from '#lib/saidas.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import { linkOutlook, linkTeams, type Rascunho } from './comando.ts';
  import type { DadosOrbis } from './crudDemandas.ts';

  let { rascunhos = $bindable() }: { rascunhos: Rascunho[] } = $props();

  let contatos = $state<Record<string, string>>({ ...(carregar() as DadosOrbis).contatos });
  let aviso = $state('');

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
    aviso = `Copiado: ${r.titulo}.`;
    setTimeout(() => (aviso = ''), 2500);
  }

  function abrir(r: Rascunho)
  {
    const email = contatos[r.chave] ?? '';
    window.open(r.canal === 'teams' ? linkTeams(email, r.texto) : linkOutlook(email, r.assunto ?? '', r.texto), '_blank', 'noopener');
  }
</script>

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
  {#if aviso}<p class="ok" role="status">{aviso}</p>{/if}
</section>

<style>
  .grupo
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-12);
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

  .contato,
  .assunto
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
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

  .ok
  {
    margin: 0;
    color: var(--color-ok);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }
</style>
