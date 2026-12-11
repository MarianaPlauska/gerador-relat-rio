<script lang="ts">
  import { page } from '$app/state';
  import '#lib/styles/printDossie.css';
  import {
    ORDEM_ONDAS_DOSSIE,
    ROTULOS_ONDA_DOSSIE,
    ROTULOS_REGIME_CALENDARIO,
    formatarDataBrDossie,
    gerarParecerAgente,
    storeDossie,
    type ItemDossie,
    type RecomendacaoAgente,
  } from '#lib/dossie/index.ts';
  import GanttOndas from '#lib/dossie/GanttOndas.svelte';
  import GraficosExecutivos from '#lib/dossie/GraficosExecutivos.svelte';
  import ParametrosDossie from '#lib/dossie/ParametrosDossie.svelte';
  import { Button, SideDrawer } from '#lib/ui/index.ts';

  const dossieId = $derived(page.params.id ?? '');

  let modoEdicao = $state(false);
  let profundidade = $state<'diretoria' | 'completa'>('diretoria');
  let gavetaRevisoes = $state(false);
  let gavetaCongelar = $state(false);
  let rotuloRevisao = $state('');
  let congelando = $state(false);
  let avisoTopo = $state<string | undefined>(undefined);
  let ultimoBackupLote = $state<Record<string, ItemDossie> | undefined>(undefined);
  let inputCsv = $state<HTMLInputElement | undefined>(undefined);

  $effect(() =>
  {
    const id = dossieId;
    if (!id) return;
    let cancelar: (() => void) | undefined;
    void storeDossie.conectarDossie(id).then((fn) =>
    {
      cancelar = fn;
    });
    return () =>
    {
      cancelar?.();
      storeDossie.desconectarDossie();
    };
  });

  const dossie = $derived(storeDossie.estado.ativo);
  const itensOrdenados = $derived(storeDossie.itensOrdenados);
  const itensPorOnda = $derived(storeDossie.itensPorOnda);
  const parecer = $derived(dossie ? gerarParecerAgente(dossie) : undefined);

  const resumoExibido = $derived(
    dossie?.narrativaExecutiva.resumoCenarioEditado?.trim() || parecer?.resumoCenario || '',
  );

  function atalhoTeclado(evento: KeyboardEvent): void
  {
    if (evento.ctrlKey || evento.metaKey || evento.altKey) return;
    if (evento.key.toLowerCase() !== 'e') return;
    const alvo = evento.target;
    if (alvo instanceof HTMLElement)
    {
      const tag = alvo.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || alvo.isContentEditable) return;
    }
    evento.preventDefault();
    modoEdicao = !modoEdicao;
  }

  function testarRecomendacao(rec: RecomendacaoAgente): void
  {
    const backup = storeDossie.aplicarLoteItensDossie(rec.mutacoes, rec.titulo);
    if (Object.keys(backup).length > 0)
    {
      ultimoBackupLote = backup;
      avisoTopo = `Simulação aplicada: ${rec.titulo}`;
    }
  }

  function desfazerSimulacao(): void
  {
    if (!ultimoBackupLote) return;
    storeDossie.restaurarBackupItensDossie(ultimoBackupLote);
    ultimoBackupLote = undefined;
    avisoTopo = 'Última simulação desfeita.';
  }

  async function aoImportarCsv(evento: Event): Promise<void>
  {
    const input = evento.currentTarget as HTMLInputElement;
    const arquivo = input.files?.[0];
    if (!arquivo) return;
    const texto = await arquivo.text();
    const resumo = storeDossie.importarCsvParaDossieAtivo(texto);
    if (resumo)
    {
      avisoTopo = `CSV importado: ${resumo.abertosImportados} demandas abertas, ${resumo.duplicados.length} duplicadas reconciliadas e ${resumo.anomaliasData} alertas de data.`;
    }
    input.value = '';
  }

  async function confirmarCongelar(): Promise<void>
  {
    congelando = true;
    try
    {
      const rev = await storeDossie.congelarRevisao(rotuloRevisao);
      if (rev)
      {
        avisoTopo = `Revisão ${rev.numeroVersao} congelada: ${rev.rotulo}`;
      }
      rotuloRevisao = '';
      gavetaCongelar = false;
    }
    finally
    {
      congelando = false;
    }
  }

  async function restaurar(revisaoId: string): Promise<void>
  {
    if (!confirm('Restaurar o dossiê para o estado desta revisão?')) return;
    const ok = await storeDossie.restaurarRevisao(revisaoId);
    if (ok)
    {
      gavetaRevisoes = false;
      avisoTopo = 'Revisão restaurada com sucesso.';
    }
  }

  function exportarPdf(): void
  {
    window.print();
  }
</script>

<svelte:window onkeydown={atalhoTeclado} />

<svelte:head>
  <title>{dossie ? `${dossie.titulo} | OrbisOS` : 'Dossiê Executivo | OrbisOS'}</title>
</svelte:head>

<main class="dossie-pagina">
  {#if storeDossie.estado.carregando && !dossie}
    <p class="estado-carregando">Carregando dossiê executivo...</p>
  {:else if !dossie || !parecer}
    <section class="bloco-nao-encontrado">
      <h1>Dossiê não encontrado</h1>
      <p>O identificador solicitado não está disponível neste espaço.</p>
      <a class="link-voltar" href="/dossie">Voltar para a lista de dossiês</a>
    </section>
  {:else}
    <!-- Barra de controle discreta (oculta na impressao) -->
    <div class="barra-dossie sem-impressao">
      <div class="barra-esquerda">
        <a class="link-voltar" href="/dossie">Dossiês</a>
        <span class="separador">/</span>
        <span class="versao-chip">{dossie.versaoAtual}</span>
        {#if storeDossie.estado.salvando}
          <span class="status-sync">Salvando...</span>
        {:else if storeDossie.estado.possuiMudancasPendentes}
          <span class="status-sync">Aguardando gravação...</span>
        {:else if storeDossie.estado.sincronizadoNuvem}
          <span class="status-sync">Sincronizado</span>
        {:else}
          <span class="status-sync">Salvo neste navegador</span>
        {/if}
      </div>

      <div class="barra-controles">
        <div class="grupo-alternador" role="group" aria-label="Modo de uso">
          <button
            type="button"
            class="tab-btn"
            class:ativa={!modoEdicao}
            onclick={() => (modoEdicao = false)}
          >
            Apresentação
          </button>
          <button
            type="button"
            class="tab-btn"
            class:ativa={modoEdicao}
            onclick={() => (modoEdicao = true)}
          >
            Edição (E)
          </button>
        </div>

        <div class="grupo-alternador" role="group" aria-label="Profundidade da visão">
          <button
            type="button"
            class="tab-btn"
            class:ativa={profundidade === 'diretoria'}
            onclick={() => (profundidade = 'diretoria')}
          >
            Visão Diretoria
          </button>
          <button
            type="button"
            class="tab-btn"
            class:ativa={profundidade === 'completa'}
            onclick={() => (profundidade = 'completa')}
          >
            Visão Completa
          </button>
        </div>

        <input
          bind:this={inputCsv}
          class="input-oculto"
          type="file"
          accept=".csv,.txt"
          onchange={aoImportarCsv}
        />

        <Button size="compact" variant="secondary" onclick={() => inputCsv?.click()}>
          Importar CSV
        </Button>
        <Button size="compact" variant="secondary" onclick={() => (gavetaRevisoes = true)}>
          Revisões ({storeDossie.estado.revisoes.length})
        </Button>
        <Button size="compact" variant="secondary" onclick={() => (gavetaCongelar = true)}>
          Congelar Revisão
        </Button>
        <Button size="compact" variant="primary" onclick={exportarPdf}>
          Exportar PDF
        </Button>
      </div>
    </div>

    {#if avisoTopo}
      <div class="faixa-aviso sem-impressao" role="status">
        <span>{avisoTopo}</span>
        <div class="acoes-aviso">
          {#if ultimoBackupLote}
            <Button size="compact" variant="secondary" onclick={desfazerSimulacao}>
              Desfazer simulação
            </Button>
          {/if}
          <Button size="compact" variant="ghost" onclick={() => (avisoTopo = undefined)}>
            Fechar
          </Button>
        </div>
      </div>
    {/if}

    {#if storeDossie.estado.erro}
      <p class="mensagem-erro sem-impressao" role="alert">{storeDossie.estado.erro}</p>
    {/if}

    <!-- Cabecalho editorial do documento (aparece na tela e no PDF) -->
    <header class="cabecalho-editorial">
      {#if modoEdicao}
        <input
          class="input-titulo-editorial"
          type="text"
          aria-label="Título do dossiê"
          value={dossie.titulo}
          onfocus={() => storeDossie.marcarCampoEmFoco('titulo')}
          onblur={() => storeDossie.liberarCampoEmFoco('titulo')}
          oninput={(e) => storeDossie.atualizarTituloDossie((e.currentTarget as HTMLInputElement).value)}
        />
      {:else}
        <h1 class="titulo-editorial">{dossie.titulo}</h1>
      {/if}

      <p class="metadados-editorial">
        Projeto {dossie.projeto} · Período {dossie.periodo} · Referência {formatarDataBrDossie(dossie.dataReferencia)} · Calendário: {ROTULOS_REGIME_CALENDARIO[dossie.parametros.regime]} · Versão {dossie.versaoAtual}
        {#if dossie.rotuloVersaoAtual}
          ({dossie.rotuloVersaoAtual})
        {/if}
      </p>
    </header>

    <!-- Parametrizacao ao vivo (visivel no Modo Edicao, oculta na impressao) -->
    {#if modoEdicao}
      <ParametrosDossie
        parametros={dossie.parametros}
        aoMudar={(parcial) => storeDossie.atualizarParametrosSimulacao(parcial)}
      />
    {/if}

    <!-- Bloco do Agente Consultor (editavel, sem jargao, sem travessoes) -->
    <section class="bloco-parecer" aria-label="Parecer executivo automático">
      <header class="topo-parecer">
        <div>
          <h2 class="titulo-secao">Parecer executivo do cenário</h2>
          <p class="subtitulo-secao">Leitura automática recalculada conforme o calendário e as escolhas de entrega.</p>
        </div>
        <span
          class="indicador-status"
          class:seguro={parecer.nivelSeguranca === 'seguro'}
          class:atencao={parecer.nivelSeguranca === 'atencao'}
          class:risco={parecer.nivelSeguranca === 'risco_alto'}
        >
          {parecer.rotuloSeguranca}
        </span>
      </header>

      <div class="bloco-resumo">
        <h3 class="subtitulo-bloco">Resumo do cenário</h3>
        {#if modoEdicao}
          <textarea
            class="textarea-editorial"
            rows="3"
            aria-label="Resumo do cenário"
            value={resumoExibido}
            onfocus={() => storeDossie.marcarCampoEmFoco('narrativa.resumoCenarioEditado')}
            onblur={() => storeDossie.liberarCampoEmFoco('narrativa.resumoCenarioEditado')}
            oninput={(e) =>
              storeDossie.atualizarNarrativaDossie({
                resumoCenarioEditado: (e.currentTarget as HTMLTextAreaElement).value,
              })}
          ></textarea>
          {#if dossie.narrativaExecutiva.resumoCenarioEditado}
            <button
              type="button"
              class="link-acao sem-impressao"
              onclick={() => storeDossie.atualizarNarrativaDossie({ resumoCenarioEditado: '' })}
            >
              Voltar para o texto automático
            </button>
          {/if}
        {:else}
          <p class="texto-editorial">{resumoExibido}</p>
        {/if}
      </div>

      <div class="grade-parecer">
        <div>
          <h3 class="subtitulo-bloco">Principais gargalos identificados</h3>
          <ul class="lista-gargalos">
            {#each parecer.gargalos as gargalo (gargalo)}
              <li>{gargalo}</li>
            {/each}
          </ul>
        </div>

        <div>
          <h3 class="subtitulo-bloco">Plano de ação recomendado</h3>
          {#if parecer.recomendacoes.length === 0}
            <p class="texto-editorial">O plano atual está equilibrado e não exige cortes imediatos.</p>
          {:else}
            <ol class="lista-recomendacoes">
              {#each parecer.recomendacoes as rec (rec.id)}
                <li class="item-recomendacao">
                  <div class="texto-rec">
                    <strong>{rec.titulo}</strong>
                    <p>{rec.impactoEsperado}</p>
                  </div>
                  {#if modoEdicao && rec.mutacoes.length > 0}
                    <Button size="compact" variant="secondary" onclick={() => testarRecomendacao(rec)}>
                      Testar esta recomendação
                    </Button>
                  {/if}
                </li>
              {/each}
            </ol>
          {/if}
        </div>
      </div>

      {#if modoEdicao || dossie.narrativaExecutiva.observacoesGestao}
        <div class="bloco-observacoes">
          <h3 class="subtitulo-bloco">Combinados e observações da reunião</h3>
          {#if modoEdicao}
            <textarea
              class="textarea-editorial"
              rows="2"
              placeholder="Registre aqui os acordos fechados com a diretoria antes de congelar a revisão..."
              value={dossie.narrativaExecutiva.observacoesGestao ?? ''}
              onfocus={() => storeDossie.marcarCampoEmFoco('narrativa.observacoesGestao')}
              onblur={() => storeDossie.liberarCampoEmFoco('narrativa.observacoesGestao')}
              oninput={(e) =>
                storeDossie.atualizarNarrativaDossie({
                  observacoesGestao: (e.currentTarget as HTMLTextAreaElement).value,
                })}
            ></textarea>
          {:else}
            <p class="texto-editorial">{dossie.narrativaExecutiva.observacoesGestao}</p>
          {/if}
        </div>
      {/if}
    </section>

    <!-- 3 Graficos Simples para Diretoria -->
    <GraficosExecutivos {parecer} />

    <!-- Resumo enxuto das ondas -->
    <section class="bloco-resumo-ondas" aria-label="Resumo por faixa de entrega">
      <h2 class="titulo-secao">Resumo por faixa de entrega</h2>
      <div class="tabela-scroll">
        <table class="tabela-executiva">
          <thead>
            <tr>
              <th>Faixa</th>
              <th>Quantidade</th>
              <th>Principais demandas</th>
            </tr>
          </thead>
          <tbody>
            {#each ORDEM_ONDAS_DOSSIE as onda (onda)}
              {@const lista = itensPorOnda[onda]}
              {#if lista.length > 0}
                <tr>
                  <td class="cel-destaque">{ROTULOS_ONDA_DOSSIE[onda]}</td>
                  <td class="cel-mono">{lista.length}</td>
                  <td>
                    {lista.map((i) => `${i.codigo} (${i.titulo})`).join(', ')}
                  </td>
                </tr>
              {/if}
            {/each}
          </tbody>
        </table>
      </div>
    </section>

    <!-- Visao Completa: Gantt em paisagem + tabela integral -->
    {#if profundidade === 'completa'}
      <GanttOndas
        itens={itensOrdenados}
        equipe={dossie.equipe}
        parametros={dossie.parametros}
        dataReferencia={dossie.dataReferencia}
        {modoEdicao}
        aoAtualizarItem={(codigo, mudancas) => storeDossie.atualizarItemDossie(codigo, mudancas)}
        aoFocarCampo={(chave) => storeDossie.marcarCampoEmFoco(chave)}
        aoLiberarCampo={(chave) => storeDossie.liberarCampoEmFoco(chave)}
      />

      <section class="bloco-tabela-completa" aria-label="Tabela completa de demandas do dossiê">
        <h2 class="titulo-secao">Detalhamento completo das demandas</h2>
        <div class="tabela-scroll">
          <table class="tabela-executiva">
            <thead>
              <tr>
                <th>Código</th>
                <th>Demanda</th>
                <th>Faixa</th>
                <th>Responsável</th>
                <th>Janela</th>
                <th>Observação ou alerta</th>
              </tr>
            </thead>
            <tbody>
              {#each itensOrdenados as item (item.codigo)}
                <tr>
                  <td class="cel-mono">{item.codigo}</td>
                  <td>{item.titulo}</td>
                  <td>{ROTULOS_ONDA_DOSSIE[item.onda]}</td>
                  <td>{item.responsavel || 'Sem responsável'}</td>
                  <td class="cel-mono">
                    {formatarDataBrDossie(item.inicio) || 'Sem início'} a {formatarDataBrDossie(item.vencimento) || 'Sem prazo'}
                  </td>
                  <td>
                    {item.anomaliaData || item.bloqueioExterno || item.notaDecisao || 'Sem observações'}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </section>
    {/if}
  {/if}
</main>

<!-- Gaveta de congelamento de revisao -->
<SideDrawer bind:open={gavetaCongelar} title="Congelar revisão oficial">
  <form
    class="form-drawer"
    onsubmit={(e) =>
    {
      e.preventDefault();
      void confirmarCongelar();
    }}
  >
    <p class="texto-drawer">
      Salva uma fotografia imutável do dossiê atual na linha do tempo de revisões para consulta futura ou restauração.
    </p>
    <label class="campo-drawer">
      <span>Rótulo da revisão</span>
      <input
        type="text"
        placeholder="Ex.: Aprovado com a diretoria em 11/12"
        bind:value={rotuloRevisao}
        required
      />
    </label>
    <div class="rodape-drawer">
      <Button variant="ghost" onclick={() => (gavetaCongelar = false)}>Cancelar</Button>
      <Button variant="secondary" type="submit" loading={congelando}>
        Salvar revisão
      </Button>
    </div>
  </form>
</SideDrawer>

<!-- Gaveta de historico de revisoes e auditoria -->
<SideDrawer bind:open={gavetaRevisoes} title="Histórico de revisões">
  <div class="lista-drawer">
    {#if storeDossie.estado.revisoes.length === 0}
      <p class="texto-drawer">Nenhuma revisão congelada ainda. Use "Congelar Revisão" ao finalizar a reunião.</p>
    {:else}
      {#each storeDossie.estado.revisoes as rev (rev.id)}
        <article class="item-revisao">
          <div class="topo-revisao">
            <strong>{rev.numeroVersao} · {rev.rotulo}</strong>
            <span class="cel-mono">{formatarDataBrDossie(rev.criadoEm.slice(0, 10))}</span>
          </div>
          <p class="texto-drawer">{rev.textoResumoMudancas}</p>
          <div class="rodape-revisao">
            <span class="autor-revisao">Por {rev.autor}</span>
            <Button size="compact" variant="secondary" onclick={() => restaurar(rev.id)}>
              Restaurar
            </Button>
          </div>
        </article>
      {/each}
    {/if}

    {#if storeDossie.estado.logs.length > 0}
      <div class="secao-logs">
        <h3>Últimas alterações registradas</h3>
        <ul class="lista-logs">
          {#each storeDossie.estado.logs.slice(0, 15) as log (log.id)}
            <li>
              <span class="cel-mono">{log.cardId || log.campo}</span>: {log.antes} para {log.depois}
            </li>
          {/each}
        </ul>
      </div>
    {/if}
  </div>
</SideDrawer>

<style>
  .dossie-pagina
  {
    max-width: 1120px;
    margin: 0 auto;
    padding: var(--space-24);
    display: flex;
    flex-direction: column;
    gap: var(--space-24);
  }

  .barra-dossie
  {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-12);
    padding-bottom: var(--space-12);
    border-bottom: 1px solid var(--color-line);
  }

  .barra-esquerda
  {
    display: flex;
    align-items: center;
    gap: var(--space-8);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
  }

  .link-voltar
  {
    color: var(--color-muted);
    text-decoration: none;
    font-weight: 600;
  }

  .link-voltar:hover
  {
    color: var(--color-ink);
    text-decoration: underline;
  }

  .separador
  {
    color: var(--color-faint);
  }

  .versao-chip
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    font-weight: 600;
    color: var(--color-ink);
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    padding: var(--space-4) var(--space-8);
  }

  .status-sync
  {
    color: var(--color-muted);
  }

  .barra-controles
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-8);
  }

  .grupo-alternador
  {
    display: inline-flex;
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    overflow: hidden;
    background: var(--color-surface);
  }

  .tab-btn
  {
    height: var(--space-32);
    padding: 0 var(--space-12);
    border: 0;
    background: transparent;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    font-weight: 600;
    cursor: pointer;
  }

  .tab-btn.ativa
  {
    background: var(--marca-suave);
    color: var(--color-ink);
  }

  .tab-btn:focus-visible
  {
    outline: none;
    box-shadow: var(--shadow-focus);
  }

  .input-oculto
  {
    display: none;
  }

  .faixa-aviso
  {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-12);
    padding: var(--space-12) var(--space-16);
    background: var(--info-fundo);
    border: 1px solid var(--color-info);
    border-radius: var(--radius-control);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-ink);
  }

  .acoes-aviso
  {
    display: inline-flex;
    gap: var(--space-8);
    align-items: center;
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

  .cabecalho-editorial
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
  }

  .titulo-editorial
  {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--font-size-lg);
    font-weight: 600;
    color: var(--color-ink);
  }

  .input-titulo-editorial
  {
    font-family: var(--font-display);
    font-size: var(--font-size-lg);
    font-weight: 600;
    color: var(--color-ink);
    background: var(--color-field);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    padding: var(--space-8) var(--space-12);
  }

  .input-titulo-editorial:focus-visible
  {
    outline: none;
    box-shadow: var(--shadow-focus);
  }

  .metadados-editorial
  {
    margin: 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
  }

  .bloco-parecer,
  .bloco-resumo-ondas,
  .bloco-tabela-completa,
  .bloco-nao-encontrado
  {
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-panel);
    padding: var(--space-24);
    display: flex;
    flex-direction: column;
    gap: var(--space-16);
  }

  .topo-parecer
  {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: var(--space-12);
  }

  .titulo-secao
  {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    font-weight: 600;
    color: var(--color-ink);
  }

  .subtitulo-secao
  {
    margin: var(--space-4) 0 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-muted);
  }

  .indicador-status
  {
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    font-weight: 700;
    padding: var(--space-4) var(--space-8);
    border-radius: var(--radius-control);
    white-space: nowrap;
  }

  .indicador-status.seguro
  {
    background: var(--ok-fundo);
    color: var(--color-ok);
  }

  .indicador-status.atencao
  {
    background: var(--alerta-fundo);
    color: var(--color-warn);
  }

  .indicador-status.risco
  {
    background: var(--erro-fundo);
    color: var(--color-danger);
  }

  .subtitulo-bloco
  {
    margin: 0 0 var(--space-8);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    font-weight: 700;
    color: var(--color-muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .texto-editorial
  {
    margin: 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    color: var(--color-ink);
    line-height: 1.55;
  }

  .textarea-editorial
  {
    width: 100%;
    box-sizing: border-box;
    padding: var(--space-12);
    background: var(--color-field);
    color: var(--color-ink);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    line-height: 1.5;
    resize: vertical;
  }

  .textarea-editorial:focus-visible
  {
    outline: none;
    box-shadow: var(--shadow-focus);
  }

  .link-acao
  {
    margin-top: var(--space-4);
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--color-accent);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    cursor: pointer;
    text-decoration: underline;
  }

  .grade-parecer
  {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: var(--space-24);
    padding-top: var(--space-12);
    border-top: 1px solid var(--color-line);
  }

  .lista-gargalos,
  .lista-recomendacoes
  {
    margin: 0;
    padding-left: var(--space-16);
    display: flex;
    flex-direction: column;
    gap: var(--space-12);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    color: var(--color-ink);
    line-height: 1.45;
  }

  .item-recomendacao
  {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-8);
  }

  .texto-rec p
  {
    margin: var(--space-4) 0 0;
    font-size: var(--font-size-xs);
    color: var(--color-muted);
  }

  .bloco-observacoes
  {
    padding-top: var(--space-12);
    border-top: 1px solid var(--color-line);
  }

  .tabela-scroll
  {
    overflow-x: auto;
  }

  .tabela-executiva
  {
    width: 100%;
    border-collapse: collapse;
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
  }

  .tabela-executiva th,
  .tabela-executiva td
  {
    text-align: left;
    padding: var(--space-8) var(--space-12);
    border-bottom: 1px solid var(--color-line);
    vertical-align: top;
    color: var(--color-ink);
  }

  .tabela-executiva th
  {
    color: var(--color-muted);
    font-weight: 600;
  }

  .cel-destaque
  {
    font-weight: 600;
    white-space: nowrap;
  }

  .cel-mono
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .estado-carregando
  {
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    color: var(--color-muted);
  }

  .form-drawer,
  .lista-drawer
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-16);
  }

  .texto-drawer
  {
    margin: 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-muted);
    line-height: 1.5;
  }

  .campo-drawer
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    font-size: var(--font-size-xs);
    color: var(--color-muted);
  }

  .campo-drawer input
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

  .rodape-drawer
  {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-8);
  }

  .item-revisao
  {
    padding: var(--space-12);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
  }

  .topo-revisao,
  .rodape-revisao
  {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-8);
  }

  .autor-revisao
  {
    font-size: var(--font-size-2xs);
    color: var(--color-muted);
  }

  .secao-logs
  {
    padding-top: var(--space-12);
    border-top: 1px solid var(--color-line);
  }

  .secao-logs h3
  {
    margin: 0 0 var(--space-8);
    font-family: var(--font-display);
    font-size: var(--font-size-sm);
    color: var(--color-ink);
  }

  .lista-logs
  {
    margin: 0;
    padding-left: var(--space-16);
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    font-size: var(--font-size-xs);
    color: var(--color-muted);
  }
</style>
