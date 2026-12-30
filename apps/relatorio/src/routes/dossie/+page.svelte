<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { agoraLocal } from '@supervisao/core';
  import { carregar } from '#lib/armazenamento.ts';
  import {
    calendarioDe,
    dataDePartida,
    descreverDiaNaoUtilBrRj,
    formatarDataBrDossie,
    lerPeriodoEscrito,
    PARAMETROS_SIMULACAO_PADRAO,
    periodosSugeridos,
    rotuloDoPeriodo,
    somarDiasIsoDossie,
    storeDossie,
    ultimoDiaDoMes,
    type DossieVivo,
  } from '#lib/dossie/index.ts';
  import { printsParaConferir } from '#lib/dossie/printAvant.ts';
  import { projetoAtivo } from '#lib/minhasDemandas.ts';
  import { listarProjetos } from '#lib/shell/contexto.ts';
  import { Button, Icon, IconButton, Input, SegmentedControl, Select, SideDrawer } from '#lib/ui/index.ts';
  import { fotosDoProjeto, juntarLeituras } from '#lib/visao.ts';

  let dossies = $state<DossieVivo[]>([]);
  let carregando = $state(true);
  let criando = $state(false);
  let filtroSituacao = $state('todos');
  const visiveis = $derived(dossies.filter((d) => filtroSituacao === 'todos' || (d.situacao ?? 'aberto') === filtroSituacao));
  let gavetaNovo = $state(page.url.searchParams.get('novo') === '1');
  let erro = $state<string | undefined>(undefined);

  const dadosLocais = carregar();
  const hoje = agoraLocal().slice(0, 10);
  const sugestoes = periodosSugeridos(hoje);
  const datasMarcadas = (page.url.searchParams.get('leituras') ?? '').split(',').filter(Boolean);

  let projetoNovo = $state(page.url.searchParams.get('projeto') || projetoAtivo(dadosLocais));
  const periodoInicial = rotuloDoPeriodo(sugestoes[0]!.de, sugestoes[0]!.ate);
  let textoPeriodo = $state(periodoInicial);
  let origemEscolhida = $state('');
  let partidaEscolhida = $state<string | undefined>();
  let tituloEscrito = $state('');
  let csvTexto = $state('');
  let nomeArquivoCsv = $state('');
  let prints = $state.raw<File[]>([]);

  const projetos = listarProjetos(dadosLocais, projetoAtivo(dadosLocais)).map((nome) => ({ id: nome, label: nome }));
  const lido = $derived(lerPeriodoEscrito(textoPeriodo, hoje));
  const periodo = $derived(lido ?? lerPeriodoEscrito(periodoInicial, hoje)!);
  const mesesCheios = $derived(periodo.inicio.endsWith('-01') && periodo.fim === ultimoDiaDoMes(periodo.ate));
  const rotuloPeriodo = $derived(mesesCheios ? rotuloDoPeriodo(periodo.de, periodo.ate) : `${formatarDataBrDossie(periodo.inicio)} a ${formatarDataBrDossie(periodo.fim)}`);
  const sugestaoIgual = $derived(lido && mesesCheios ? sugestoes.find((s) => s.de === periodo.de && s.ate === periodo.ate)?.id ?? '' : '');
  const leituras = $derived(fotosDoProjeto(dadosLocais, projetoNovo, true).toSorted((a, b) => b.data.localeCompare(a.data)));
  const marcadas = $derived(leituras.filter((f) => datasMarcadas.includes(f.data)));
  const conta = (n: number) => `${n} ${n === 1 ? 'demanda' : 'demandas'}`;
  const origens = $derived([
    ...(marcadas.length > 1 ? [{ id: 'marcadas', label: `Registros marcados no Diário (${conta(juntarLeituras(marcadas).length)})` }] : []),
    ...leituras.slice(0, 12).map((f) => ({ id: f.data, label: `Leitura de ${formatarDataBrDossie(f.data)} (${conta(f.cards?.length ?? 0)})` })),
    ...(leituras.length > 1 ? [{ id: 'todas', label: `Todas as leituras, a mais recente de cada demanda (${conta(juntarLeituras(leituras).length)})` }] : []),
    { id: 'csv', label: 'CSV e prints do AVANT' },
    { id: 'baseline', label: 'Base auditada DEV/KITU (Dez/26 e Jan/27)' },
  ]);
  const origem = $derived(origens.some((o) => o.id === origemEscolhida)
    ? origemEscolhida
    : origens.find((o) => o.id === 'marcadas' || datasMarcadas.includes(o.id))?.id ?? origens[0]!.id);
  const cardsDaOrigem = $derived(origem === 'marcadas'
    ? juntarLeituras(marcadas)
    : origem === 'todas'
      ? juntarLeituras(leituras)
      : leituras.find((f) => f.data === origem)?.cards ?? []);
  const partida = $derived(partidaEscolhida ?? dataDePartida(periodo.de, periodo.ate, hoje, periodo.inicio, periodo.fim));
  const partidaValida = $derived(partida >= periodo.inicio && partida <= periodo.fim);
  const avisoPartida = $derived.by(() =>
  {
    const folga = partidaValida ? descreverDiaNaoUtilBrRj(partida, calendarioDe(PARAMETROS_SIMULACAO_PADRAO)) : undefined;
    if (!folga) return 'Os dias livres contam deste dia até o fim do período.';
    let dia = partida;
    while (descreverDiaNaoUtilBrRj(dia, calendarioDe(PARAMETROS_SIMULACAO_PADRAO))) dia = somarDiasIsoDossie(dia, 1);
    return `${folga}. O primeiro dia de trabalho é ${formatarDataBrDossie(dia)}.`;
  });
  const tituloSugerido = $derived(`Dossiê ${projetoNovo}, ${rotuloPeriodo}`);
  const pronto = $derived(origem === 'baseline' || Boolean(lido && partidaValida && (origem !== 'csv' || csvTexto.trim() || prints.length)));

  function escreverPeriodo(texto: string): void
  {
    textoPeriodo = texto;
    partidaEscolhida = undefined;
  }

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

  async function aoEscolherArquivos(evento: Event): Promise<void>
  {
    const arquivos = [...((evento.currentTarget as HTMLInputElement).files ?? [])];
    const imagens = arquivos.filter((a) => a.type.startsWith('image/'));
    const csv = arquivos.find((a) => !a.type.startsWith('image/'));
    if (imagens.length) prints = imagens;
    if (!csv) return;
    nomeArquivoCsv = csv.name;
    csvTexto = await csv.text();
  }

  async function criarDossie(): Promise<void>
  {
    criando = true;
    erro = undefined;
    try
    {
      const base = {
        titulo: tituloEscrito.trim() || tituloSugerido,
        periodo: rotuloPeriodo,
        projeto: projetoNovo,
        dataReferencia: partida,
        parametros: { ...PARAMETROS_SIMULACAO_PADRAO, periodoFim: periodo.fim },
        usarBaselineDevKitu: false,
      };
      const alvo = projetoNovo.toUpperCase();
      const resultado = await storeDossie.criarNovoDossie(origem === 'baseline'
        ? { titulo: tituloEscrito.trim() || 'Dossiê Executivo DEV/KITU', periodo: 'Dez/26 e Jan/27', projeto: 'DEV/KITU', usarBaselineDevKitu: true }
        : origem === 'csv'
          ? { ...base, csvTexto }
          : {
              ...base,
              cardsSnapshot: cardsDaOrigem,
              pessoasProjeto: dadosLocais.pessoas.filter((p) => !p.pastas?.length || p.pastas.some((pasta) => pasta.toUpperCase() === alvo)),
            });
      gavetaNovo = false;
      printsParaConferir.arquivos = origem === 'csv' ? prints : [];
      await goto(`/dossie/${resultado.dossie.id}?visao=relatorio`);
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
      <h1>Dossiês</h1>
    </div>
    <Button variant="primary" onclick={() => (gavetaNovo = true)}>
      Novo dossiê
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
            <tr class:em-off={dossie.situacao === 'fechado'}>
              <td class="cel-titulo">
                <a class="link-dossie" href={`/dossie/${dossie.id}`}>{dossie.titulo}</a>
                {#if dossie.rotuloVersaoAtual}
                  <span class="sub-rotulo">{dossie.rotuloVersaoAtual}</span>
                {/if}
              </td>
              <td>{dossie.projeto}</td>
              <td>{dossie.periodo}</td>
              <td class="cel-mono">{dossie.versaoAtual}</td>
              <td class="cel-situacao">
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

<SideDrawer bind:open={gavetaNovo} title="Relatório de um período">
  <form
    class="form-novo"
    onsubmit={(e) =>
    {
      e.preventDefault();
      void criarDossie();
    }}
  >
    <Select label="Projeto" bind:value={projetoNovo} options={projetos} disabled={origem === 'baseline'} />

    {#if origem !== 'baseline'}
      <Input
        label="Escreva o período"
        value={textoPeriodo}
        placeholder="Exemplo: dezembro a março"
        hint={lido ? `De ${formatarDataBrDossie(periodo.inicio)} a ${formatarDataBrDossie(periodo.fim)}.` : ''}
        error={lido ? '' : 'Não entendi. Escreva como "dez a mar", "1º trimestre de 2027" ou "15/01 a 28/02".'}
        aodigitar={escreverPeriodo}
      />
      <Select
        label="Ou escolha um pronto"
        value={sugestaoIgual}
        options={[...(sugestaoIgual ? [] : [{ id: '', label: 'Usando o que você escreveu' }]), ...sugestoes.map((s) => ({ id: s.id, label: s.rotulo }))]}
        aomudar={(id) =>
        {
          const escolha = sugestoes.find((s) => s.id === id);
          if (escolha) escreverPeriodo(rotuloDoPeriodo(escolha.de, escolha.ate));
        }}
      />
    {/if}

    <Select label="De onde vêm as demandas" value={origem} options={origens} aomudar={(id) => (origemEscolhida = id)} />

    {#if origem === 'csv'}
      <label class="campo-form">
        <span>Arquivo CSV e prints da tela</span>
        <input type="file" accept=".csv,.txt,image/*" multiple onchange={aoEscolherArquivos} />
        {#if nomeArquivoCsv || prints.length}
          <small class="hint-arquivo">{[nomeArquivoCsv, prints.length ? `${prints.length} ${prints.length === 1 ? 'print' : 'prints'} para conferir depois de gerar` : ''].filter(Boolean).join(', ')}</small>
        {/if}
      </label>
    {/if}

    <details class="opcionais">
      <summary>Título e primeiro dia da conta (opcional)</summary>
      <div>
        <Input label="Título" bind:value={tituloEscrito} placeholder={origem === 'baseline' ? 'Dossiê Executivo DEV/KITU' : tituloSugerido} />
        {#if origem !== 'baseline'}
          <Input
            label="Calcular a partir de"
            type="date"
            value={partida}
            min={periodo.inicio}
            max={periodo.fim}
            hint={avisoPartida}
            error={partidaValida ? '' : 'Escolha um dia dentro do período.'}
            aodigitar={(data) => (partidaEscolhida = data)}
          />
        {/if}
      </div>
    </details>

    {#if erro}
      <p class="mensagem-erro" role="alert">{erro}</p>
    {/if}

    <div class="rodape-form">
      <Button variant="ghost" onclick={() => (gavetaNovo = false)}>Cancelar</Button>
      <Button variant="primary" type="submit" loading={criando} disabled={!pronto}>
        Gerar relatório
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

  .em-off
  {
    opacity: 0.55;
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
    font-size: var(--font-size-label);
    font-weight: 600;
    letter-spacing: normal;
    text-transform: none;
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

  .opcionais
  {
    border-top: 1px solid var(--color-line);
  }

  .opcionais summary
  {
    min-height: var(--space-40);
    align-content: center;
    color: var(--color-muted);
    font-size: var(--font-size-label);
    cursor: pointer;
  }

  .opcionais > div
  {
    display: grid;
    gap: var(--space-16);
    padding: var(--space-8) 0;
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
    position: sticky;
    bottom: calc(-1 * var(--space-48));
    padding: var(--space-12) 0;
    border-top: 1px solid var(--color-line);
    background: var(--color-surface);
  }
</style>
