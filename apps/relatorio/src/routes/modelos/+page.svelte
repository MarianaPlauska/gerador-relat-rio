<script lang="ts">
  import { modelosProntos, validarModelo, type Modelo } from '@supervisao/core';
  import { carregar, salvar, type Dados } from '#lib/armazenamento.ts';
  import CriarComIa from '#lib/modelos/CriarComIa.svelte';
  import EditorModelo from '#lib/modelos/EditorModelo.svelte';
  import { baixarModelo, ehPronto, novoId } from '#lib/modelos.ts';
  import { Button, EmptyState, Icon, SideDrawer, StatusLozenge } from '#lib/ui/index.ts';

  let dados = $state<Dados>(carregar());
  $effect(() => salvar($state.snapshot(dados)));

  let editando = $state<string | undefined>();
  let gavetaEditor = $state(false);
  let gavetaImportar = $state(false);
  let gavetaIa = $state(false);
  let aviso = $state('');
  let errosImportacao = $state<string[]>([]);

  const atual = $derived(dados.modelos.find((m) => m.id === editando));

  $effect(() =>
  {
    if (!gavetaEditor) editando = undefined;
  });

  function avisar(texto: string)
  {
    aviso = texto;
    setTimeout(() => (aviso = ''), 3000);
  }

  function guardar(m: Modelo)
  {
    const novo = ehPronto(m.id) || dados.modelos.some((x) => x.id === m.id) ? { ...m, id: novoId() } : m;
    dados.modelos = [...dados.modelos, novo];
    editando = novo.id;
    gavetaEditor = true;
  }

  function abrirEditor(id: string)
  {
    editando = id;
    gavetaEditor = true;
  }

  const duplicar = (m: Modelo) => guardar({ ...($state.snapshot(m) as Modelo), id: novoId(), nome: `${m.nome} (cópia)` });

  function excluir(m: Modelo)
  {
    if (!confirm(`Excluir o modelo "${m.nome}"? Os relatórios já baixados não mudam.`)) return;
    dados.modelos = dados.modelos.filter((x) => x.id !== m.id);
    if (dados.ultimoModelo === m.id) dados.ultimoModelo = 'semanal';
    if (editando === m.id)
    {
      editando = undefined;
      gavetaEditor = false;
    }
    avisar(`Modelo "${m.nome}" excluído.`);
  }

  function mudar<K extends keyof Modelo>(campo: K, valor: Modelo[K])
  {
    const i = dados.modelos.findIndex((m) => m.id === editando);
    if (i >= 0) dados.modelos[i] = { ...dados.modelos[i]!, [campo]: valor };
  }

  function importar(texto: string): string[]
  {
    const r = validarModelo(texto);
    if (!r.modelo)
    {
      errosImportacao = r.erros;
      return r.erros;
    }
    errosImportacao = [];
    guardar(r.modelo);
    gavetaImportar = false;
    gavetaIa = false;
    avisar(r.erros.length ? 'Modelo importado; o que não foi reconhecido ficou de fora.' : 'Modelo importado.');
    return r.erros;
  }

  async function lerArquivo(e: Event & { currentTarget: HTMLInputElement })
  {
    const alvo = e.currentTarget;
    const arquivo = alvo.files?.[0];
    alvo.value = '';
    if (arquivo) importar(await arquivo.text());
  }
</script>

<svelte:head><title>Modelos · OrbisOS</title></svelte:head>

<main class="modelos">
  <header class="topo">
    <div>
      <h1>Modelos de relatório</h1>
      <p class="nota">Um modelo define a ordem dos blocos do PDF. Qualquer modelo pode ser publicado com o Link Vivo em <a href="/relatorio">Relatório</a> ou <a href="/semana">Semana</a>.</p>
    </div>
    <div class="acoes-topo">
      <Button variant="secondary" size="compact" onclick={() => { errosImportacao = []; gavetaImportar = true; }}>
        <Icon name="upload" />
        Importar JSON
      </Button>
      <Button variant="secondary" size="compact" onclick={() => (gavetaIa = true)}>
        <Icon name="sliders" />
        Criar com IA
      </Button>
    </div>
  </header>

  {#if aviso}<p class="aviso">{aviso}</p>{/if}

  <section class="secao" aria-label="Meus modelos">
    <header class="cabeca-secao">
      <h2>Meus modelos</h2>
      <StatusLozenge tone="neutral">{dados.modelos.length}</StatusLozenge>
    </header>
    {#if dados.modelos.length}
      <ul class="lista">
        {#each dados.modelos as m (m.id)}
          <li class="linha" class:ativa={editando === m.id}>
            <div class="info">
              <div class="titulo-linha">
                <strong>{m.nome}</strong>
                <StatusLozenge tone="neutral">{m.periodo === 'livre' ? 'Período livre' : 'Semanal'}</StatusLozenge>
                <StatusLozenge tone="neutral">{m.blocos.length} {m.blocos.length === 1 ? 'bloco' : 'blocos'}</StatusLozenge>
              </div>
              {#if m.descricao}<p class="nota">{m.descricao}</p>{/if}
            </div>
            <div class="acoes-linha">
              <Button variant="secondary" size="compact" onclick={() => abrirEditor(m.id)}>Editar</Button>
              <Button variant="ghost" size="compact" onclick={() => duplicar(m)}>Duplicar</Button>
              <Button variant="ghost" size="compact" onclick={() => baixarModelo(m)}>Exportar</Button>
              <Button variant="danger" size="compact" onclick={() => excluir(m)}>Excluir</Button>
            </div>
          </li>
        {/each}
      </ul>
    {:else}
      <EmptyState title="Nenhum modelo personalizado" text="Use um modelo pronto como base, importe um JSON ou crie um novo com IA nos botões acima." />
    {/if}
  </section>

  <section class="secao" aria-label="Modelos prontos">
    <header class="cabeca-secao">
      <h2>Modelos prontos</h2>
      <StatusLozenge tone="neutral">{modelosProntos.length}</StatusLozenge>
    </header>
    <ul class="lista">
      {#each modelosProntos as m (m.id)}
        <li class="linha">
          <div class="info">
            <div class="titulo-linha">
              <strong>{m.nome}</strong>
              <StatusLozenge tone="neutral">{m.periodo === 'livre' ? 'Período livre' : 'Semanal'}</StatusLozenge>
              <StatusLozenge tone="neutral">{m.blocos.length} {m.blocos.length === 1 ? 'bloco' : 'blocos'}</StatusLozenge>
              {#if m.id === 'interativo'}
                <StatusLozenge tone="info">Legado · Link Vivo funciona em todos os modelos</StatusLozenge>
              {/if}
            </div>
            {#if m.descricao}<p class="nota">{m.descricao}</p>{/if}
          </div>
          <div class="acoes-linha">
            <Button variant="secondary" size="compact" onclick={() => duplicar(m)}>Usar como base</Button>
            <Button variant="ghost" size="compact" onclick={() => baixarModelo(m)}>Exportar</Button>
          </div>
        </li>
      {/each}
    </ul>
  </section>

  <SideDrawer bind:open={gavetaEditor} title={atual ? `Editar · ${atual.nome}` : 'Editar modelo'}>
    {#if atual}
      <EditorModelo
        modelo={atual}
        listas={dados.listas}
        fluxos={dados.fluxos}
        pessoas={dados.pessoas}
        {mudar}
        fechar={() => (gavetaEditor = false)}
      />
    {/if}
  </SideDrawer>

  <SideDrawer bind:open={gavetaImportar} title="Importar modelo (.json)">
    <div class="miolo-gaveta">
      <p class="nota">Selecione um arquivo `.json` exportado do OrbisOS para adicionar aos seus modelos.</p>
      <label class="zona-arquivo">
        <Icon name="upload" />
        <strong>Escolher arquivo JSON</strong>
        <span>Arquivo de modelo (.json)</span>
        <input type="file" accept=".json,application/json" hidden onchange={lerArquivo} />
      </label>
      {#if errosImportacao.length}
        <ul class="erros">
          {#each errosImportacao as falha, i (i)}
            <li>{falha}</li>
          {/each}
        </ul>
      {/if}
    </div>
  </SideDrawer>

  <SideDrawer bind:open={gavetaIa} title="Criar modelo com IA">
    <div class="miolo-gaveta">
      <CriarComIa {importar} {avisar} />
    </div>
  </SideDrawer>
</main>

<style>
  .modelos
  {
    display: grid;
    gap: var(--space-24);
    max-width: 1180px;
    margin: 0 auto;
    padding: var(--space-24) var(--space-16) var(--space-48);
  }
  .topo,
  .acoes-topo,
  .cabeca-secao,
  .titulo-linha,
  .acoes-linha
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-8);
  }
  .topo
  {
    align-items: end;
    justify-content: space-between;
    gap: var(--space-16);
  }
  h1,
  h2
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    font-weight: 600;
  }
  .nota
  {
    margin: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .nota a { color: var(--color-accent); }
  .aviso
  {
    margin: 0;
    padding: var(--space-8) var(--space-12);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    background: var(--color-surface);
    color: var(--color-accent);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .secao
  {
    display: grid;
    gap: var(--space-12);
  }
  .lista
  {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
    border-top: 1px solid var(--color-line);
  }
  .linha
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-12);
    padding: var(--space-12) var(--space-8);
    border-bottom: 1px solid var(--color-line);
  }
  .linha.ativa
  {
    background: var(--color-surface);
  }
  .info
  {
    display: grid;
    gap: var(--space-4);
    flex: 1 1 20rem;
    min-width: 0;
  }
  .titulo-linha strong
  {
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    font-weight: 600;
  }
  .miolo-gaveta
  {
    display: grid;
    gap: var(--space-12);
  }
  .zona-arquivo
  {
    display: grid;
    justify-items: center;
    gap: var(--space-4);
    padding: var(--space-24) var(--space-16);
    border: 1px dashed var(--color-line-strong);
    border-radius: var(--radius-control);
    background: var(--color-field);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    text-align: center;
    cursor: pointer;
  }
  .zona-arquivo:hover { border-color: var(--color-accent); }
  .zona-arquivo span
  {
    color: var(--color-muted);
    font-size: var(--font-size-sm);
  }
  .erros
  {
    display: grid;
    gap: var(--space-4);
    margin: 0;
    padding-left: var(--space-16);
    color: var(--color-danger);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
</style>
