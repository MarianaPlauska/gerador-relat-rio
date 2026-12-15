<script lang="ts">
  import { goto } from '$app/navigation';
  import { carregar } from '#lib/armazenamento.ts';
  import {
    formatarDataBrDossie,
    storeDossie,
    type DossieVivo,
  } from '#lib/dossie/index.ts';
  import { Button, Icon, IconButton, SegmentedControl, SideDrawer } from '#lib/ui/index.ts';

  let dossies = $state<DossieVivo[]>([]);
  let carregando = $state(true);
  let criando = $state(false);
  let filtroSituacao = $state('todos');
  const visiveis = $derived(dossies.filter((d) => filtroSituacao === 'todos' || (d.situacao ?? 'aberto') === filtroSituacao));
  let gavetaNovo = $state(false);
  let erro = $state<string | undefined>(undefined);

  let tituloNovo = $state('Dossiê Executivo DEV/KITU');
  let periodoNovo = $state('Dez/26 e Jan/27');
  let projetoNovo = $state('DEV/KITU');
  let origemNovo = $state<'baseline' | 'leitura' | 'csv'>('baseline');
  let csvTexto = $state('');
  let nomeArquivoCsv = $state('');
  let dataRefCsv = $state<string | undefined>(undefined);

  const dadosLocais = $derived(carregar());
  const cardsUltimaFoto = $derived(dadosLocais.fotos.at(-1)?.cards ?? []);

  $effect(() =>
  {
    void carregarLista();
  });

  async function carregarLista(): Promise<void>
  {
    carregando = true;
    erro = undefined;
    try
    {
      dossies = await storeDossie.listarDossiesSalvos();
    }
    catch (e)
    {
      erro = e instanceof Error ? e.message : 'Não foi possível carregar os dossiês.';
    }
    finally
    {
      carregando = false;
    }
  }

  async function aoEscolherCsv(evento: Event): Promise<void>
  {
    const input = evento.currentTarget as HTMLInputElement;
    const arquivo = input.files?.[0];
    if (!arquivo) return;
    nomeArquivoCsv = arquivo.name;
    const matchData = arquivo.name.match(/(\d{4}-\d{2}-\d{2})/);
    dataRefCsv = matchData ? matchData[1] : undefined;
    csvTexto = await arquivo.text();
    origemNovo = 'csv';
  }

  async function criarDossie(): Promise<void>
  {
    criando = true;
    erro = undefined;
    try
    {
      const resultado = await storeDossie.criarNovoDossie({
        titulo: tituloNovo,
        periodo: periodoNovo,
        projeto: projetoNovo,
        ...(origemNovo === 'csv' && dataRefCsv ? { dataReferencia: dataRefCsv } : {}),
        ...(origemNovo === 'csv' && csvTexto.trim()
          ? { csvTexto, usarBaselineDevKitu: false }
          : origemNovo === 'leitura' && cardsUltimaFoto.length > 0
            ? {
                cardsSnapshot: cardsUltimaFoto,
                pessoasProjeto: dadosLocais.pessoas,
                usarBaselineDevKitu: false,
              }
            : { usarBaselineDevKitu: true }),
      });
      gavetaNovo = false;
      await goto(`/dossie/${resultado.dossie.id}`);
    }
    catch (e)
    {
      erro = e instanceof Error ? e.message : 'Não foi possível criar o dossiê.';
    }
    finally
    {
      criando = false;
    }
  }

  async function excluir(id: string, titulo: string): Promise<void>
  {
    if (!confirm(`Remover o dossiê "${titulo}"?`)) return;
    await storeDossie.excluirDossie(id);
    dossies = dossies.filter((d) => d.id !== id);
  }
</script>

<svelte:head>
  <title>Dossiê Executivo | OrbisOS</title>
</svelte:head>

<main class="pagina-lista">
  <header class="cabecalho-pagina">
    <div>
      <h1>Dossiê Executivo Vivo</h1>
    </div>
    <Button variant="primary" onclick={() => (gavetaNovo = true)}>
      Novo Dossiê Executivo
    </Button>
  </header>

  {#if erro}
    <p class="mensagem-erro" role="alert">{erro}</p>
  {/if}

  {#if carregando}
    <p class="estado-vazio">Carregando dossiês salvos...</p>
  {:else if dossies.length === 0}
    <section class="bloco-vazio">
      <h2>Nenhum dossiê</h2>
    </section>
  {:else}
    <div class="filtro-situacao">
      <SegmentedControl
        label="Filtrar por situação"
        bind:value={filtroSituacao}
        options={[{ id: 'todos', label: 'Todos' }, { id: 'aberto', label: 'Abertos' }, { id: 'fechado', label: 'Fechados' }]}
      />
    </div>
    <section class="tabela-container" aria-label="Lista de dossiês salvos">
      <table class="tabela-dossies">
        <thead>
          <tr>
            <th>Dossiê</th>
            <th>Projeto</th>
            <th>Período</th>
            <th>Versão</th>
            <th>Situação</th>
            <th>Demandas</th>
            <th>Atualizado</th>
            <th class="col-acoes">Ações</th>
          </tr>
        </thead>
        <tbody>
          {#each visiveis as dossie (dossie.id)}
            <tr>
              <td class="cel-titulo">
                <a class="link-dossie" href={`/dossie/${dossie.id}`}>{dossie.titulo}</a>
                {#if dossie.rotuloVersaoAtual}
                  <span class="sub-rotulo">{dossie.rotuloVersaoAtual}</span>
                {/if}
              </td>
              <td>{dossie.projeto}</td>
              <td>{dossie.periodo}</td>
              <td class="cel-mono">{dossie.versaoAtual}</td>
              <td class="cel-situacao" class:fechado={dossie.situacao === 'fechado'}>
                {dossie.situacao === 'fechado' && dossie.fechadoEm ? `Fechado em ${new Date(dossie.fechadoEm).toLocaleDateString('pt-BR')}` : 'Aberto'}
              </td>
              <td class="cel-mono">{Object.keys(dossie.itens).length}</td>
              <td class="cel-mono">{formatarDataBrDossie(dossie.updatedAt.slice(0, 10))}</td>
              <td class="col-acoes">
                <div class="acoes-linha">
                  <IconButton label={`Abrir ${dossie.titulo}`} size="compact" variant="ghost" onclick={() => goto(`/dossie/${dossie.id}`)}>
                    {#snippet icon()}<Icon name="external" />{/snippet}
                  </IconButton>
                  <IconButton label={`Excluir ${dossie.titulo}`} size="compact" variant="ghost" onclick={() => excluir(dossie.id, dossie.titulo)}>
                    {#snippet icon()}<Icon name="trash" />{/snippet}
                  </IconButton>
                </div>
              </td>
            </tr>
          {:else}
            <tr><td colspan="8">Nenhum dossiê nesta situação.</td></tr>
          {/each}
        </tbody>
      </table>
    </section>
  {/if}
</main>

<SideDrawer bind:open={gavetaNovo} title="Novo Dossiê Executivo">
  <form
    class="form-novo"
    onsubmit={(e) =>
    {
      e.preventDefault();
      void criarDossie();
    }}
  >
    <label class="campo-form">
      <span>Título do dossiê</span>
      <input type="text" bind:value={tituloNovo} required />
    </label>

    <label class="campo-form">
      <span>Projeto</span>
      <input type="text" bind:value={projetoNovo} required />
    </label>

    <label class="campo-form">
      <span>Período de referência</span>
      <input type="text" bind:value={periodoNovo} required />
    </label>

    <fieldset class="grupo-origem">
      <legend>Origem dos dados</legend>

      <label class="opcao-radio">
        <input type="radio" name="origem" value="baseline" bind:group={origemNovo} />
        <span>Base auditada DEV/KITU (Dez/26 e Jan/27, pronta para simulação)</span>
      </label>

      <label class="opcao-radio">
        <input
          type="radio"
          name="origem"
          value="leitura"
          bind:group={origemNovo}
          disabled={cardsUltimaFoto.length === 0}
        />
        <span>
          Leitura atual do projeto no OrbisOS ({cardsUltimaFoto.length} demandas na última foto)
        </span>
      </label>

      <label class="opcao-radio">
        <input type="radio" name="origem" value="csv" bind:group={origemNovo} />
        <span>Importar CSV expandido do AVANT</span>
      </label>
    </fieldset>

    {#if origemNovo === 'csv'}
      <label class="campo-form">
        <span>Arquivo CSV (.csv)</span>
        <input type="file" accept=".csv,.txt" onchange={aoEscolherCsv} />
        {#if nomeArquivoCsv}
          <small class="hint-arquivo">Arquivo carregado: {nomeArquivoCsv}</small>
        {/if}
      </label>
    {/if}

    <div class="rodape-form">
      <Button variant="ghost" onclick={() => (gavetaNovo = false)}>Cancelar</Button>
      <Button
        variant="primary"
        type="submit"
        loading={criando}
        disabled={origemNovo === 'csv' && !csvTexto.trim()}
      >
        Criar e abrir
      </Button>
    </div>
  </form>
</SideDrawer>

<style>
  .pagina-lista
  {
    max-width: 1120px;
    margin: 0 auto;
    padding: var(--space-24);
    display: flex;
    flex-direction: column;
    gap: var(--space-24);
  }

  .cabecalho-pagina
  {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-start;
    gap: var(--space-16);
  }

  h1
  {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--font-size-lg);
    font-weight: 600;
    color: var(--color-ink);
  }

  .mensagem-erro
  {
    margin: 0;
    padding: var(--space-12);
    background: var(--erro-fundo);
    color: var(--color-danger);
    border: 1px solid var(--color-danger);
    border-radius: var(--radius-control);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }

  .estado-vazio
  {
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    color: var(--color-muted);
  }

  .bloco-vazio
  {
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-panel);
    padding: var(--space-32);
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-12);
  }

  .bloco-vazio h2
  {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    color: var(--color-ink);
  }

  .filtro-situacao :global([role='group'])
  {
    box-sizing: content-box;
    height: var(--size-control);
  }

  .cel-situacao
  {
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .cel-situacao.fechado
  {
    color: var(--color-ok);
  }

  .tabela-container
  {
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-panel);
    overflow-x: auto;
  }

  .tabela-dossies
  {
    width: 100%;
    border-collapse: collapse;
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }

  .tabela-dossies th,
  .tabela-dossies td
  {
    text-align: left;
    padding: var(--space-12) var(--space-16);
    border-bottom: 1px solid var(--color-line);
    vertical-align: middle;
  }

  .tabela-dossies th
  {
    font-size: var(--font-size-xs);
    font-weight: 600;
    color: var(--color-muted);
  }

  .cel-titulo
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .link-dossie
  {
    color: var(--color-ink);
    font-weight: 600;
    text-decoration: none;
  }

  .link-dossie:hover
  {
    color: var(--color-accent);
    text-decoration: underline;
  }

  .sub-rotulo
  {
    font-size: var(--font-size-xs);
    color: var(--color-muted);
  }

  .cel-mono
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .col-acoes
  {
    text-align: right;
    white-space: nowrap;
  }

  .acoes-linha
  {
    display: inline-flex;
    gap: var(--space-8);
    align-items: center;
  }

  .form-novo
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-16);
  }

  .campo-form
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-muted);
  }

  .campo-form input[type='text']
  {
    height: var(--size-control);
    padding: 0 var(--space-8);
    background: var(--color-field);
    color: var(--color-ink);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }

  .campo-form input:focus-visible
  {
    outline: none;
    box-shadow: var(--shadow-focus);
  }

  .grupo-origem
  {
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    padding: var(--space-12);
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
  }

  .grupo-origem legend
  {
    padding: 0 var(--space-4);
    font-size: var(--font-size-xs);
    font-weight: 600;
    color: var(--color-muted);
  }

  .opcao-radio
  {
    display: flex;
    align-items: flex-start;
    gap: var(--space-8);
    font-size: var(--font-size-ui);
    color: var(--color-ink);
    cursor: pointer;
  }

  .hint-arquivo
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    color: var(--color-ok);
  }

  .rodape-form
  {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-8);
    margin-top: var(--space-8);
  }
</style>
