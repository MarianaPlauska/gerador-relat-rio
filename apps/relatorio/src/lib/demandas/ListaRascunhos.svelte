<script lang="ts">
  import { carregar, salvar } from '#lib/armazenamento.ts';
  import { copiar } from '#lib/saidas.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import { linkOutlook, linkTeams, type Rascunho } from './comando.ts';
  import type { DadosOrbis } from './crudDemandas.ts';

  let { rascunhos = $bindable(), compacta = false }: { rascunhos: Rascunho[]; compacta?: boolean } = $props();

  let abertos = $state<Record<string, boolean>>({});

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
    // sem o e-mail a conversa não abre: mostra o campo antes
    if (compacta && !contatos[r.chave] && !abertos[r.chave])
    {
      abertos[r.chave] = true;
      return;
    }
    const email = contatos[r.chave] ?? '';
    window.open(r.canal === 'teams' ? linkTeams(email, r.texto) : linkOutlook(email, r.assunto ?? '', r.texto), '_blank', 'noopener');
  }
</script>

<section class="grupo" aria-label="Rascunhos de mensagem">
  {#each rascunhos as r, i (i)}
    {@const aberto = !compacta || !!abertos[r.chave]}
    <div class="item" class:compacta>
      <div class="cabeca">
        {#if compacta}
          <button type="button" class="quem" aria-expanded={aberto} onclick={() => (abertos[r.chave] = !aberto)}>
            <Icon name="chevron" />
            <span><b>{r.resumo ? r.nome : r.titulo}</b>{#if r.resumo}<span class="resumo">{r.resumo}</span>{/if}</span>
          </button>
        {:else}
          <b>{r.titulo}</b>
        {/if}
        <span class="acoes">
          <IconButton label={`Copiar ${r.titulo}`} size={compacta ? 'default' : 'compact'} variant="ghost" onclick={() => copiarRascunho(r)}>
            {#snippet icon()}<Icon name="copy" />{/snippet}
          </IconButton>
          <IconButton label={r.canal === 'teams' ? `Abrir no Teams: ${r.titulo}` : `Abrir no Outlook: ${r.titulo}`} size={compacta ? 'default' : 'compact'} variant="ghost" onclick={() => abrir(r)}>
            {#snippet icon()}<Icon name="external" />{/snippet}
          </IconButton>
        </span>
      </div>
      {#if aberto}
        {#if !contatos[r.chave]}
          <label class="contato">
            E-mail de {r.nome}
            <input type="email" placeholder="nome@empresa.com.br" onchange={(e) => guardarContato(r.chave, e.currentTarget.value)} />
          </label>
        {/if}
        {#if r.assunto}<p class="assunto">Assunto: {r.assunto}</p>{/if}
        <textarea rows={Math.min(12, r.texto.split('\n').length + 1)} bind:value={r.texto} aria-label={`Texto de ${r.titulo}`}></textarea>
      {/if}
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

  .grupo:has(.compacta)
  {
    gap: 0;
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

  .item.compacta
  {
    padding: var(--space-4) 0;
    border-top: 0;
    border-bottom: 1px solid var(--color-line);
  }

  .compacta textarea
  {
    field-sizing: content;
  }

  @media (width <= 640px)
  {
    .compacta .acoes :global(button)
    {
      width: var(--space-40);
      height: var(--space-40);
    }
  }

  .quem
  {
    display: flex;
    flex: 1;
    align-items: center;
    gap: var(--space-8);
    min-width: 0;
    min-height: var(--space-40);
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    text-align: left;
    cursor: pointer;
  }

  .quem > span
  {
    display: grid;
    min-width: 0;
  }

  .quem :global(svg)
  {
    flex: none;
    transform: rotate(-90deg);
  }

  .quem[aria-expanded='true'] :global(svg)
  {
    transform: none;
  }

  .quem:focus-visible
  {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }

  .resumo
  {
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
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
    width: 100%;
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
