<script lang="ts">
  import { page } from '$app/state';
  import '#lib/styles/printDossie.css';
  import {
    ORDEM_ONDAS_DOSSIE,
    ROTULOS_ONDA_DOSSIE,
    ROTULOS_REGIME_CALENDARIO,
    compararPareceresDossie,
    exportarPdfDossieCliente,
    formatarDataBrDossie,
    gerarParecerAgente,
    mesmoResponsavelDossie,
    storeDossie,
    type ConflitoDossie,
    type ItemDossie,
    type OndaDossie,
    type ParecerAgente,
    type RecomendacaoAgente,
  } from '#lib/dossie/index.ts';
  import GanttOndas from '#lib/dossie/GanttOndas.svelte';
  import GraficosExecutivos from '#lib/dossie/GraficosExecutivos.svelte';
  import ParametrosDossie from '#lib/dossie/ParametrosDossie.svelte';
  import { Button, SegmentedControl, SideDrawer } from '#lib/ui/index.ts';

  interface PassoSimulacao
  {
    id: string;
    rotulo: string;
    backup: Record<string, ItemDossie>;
  }

  type FiltroQuadro =
    | 'todas'
    | 'conflitos'
    | 'dezembro'
    | 'janeiro'
    | 'espera_futuras'
    | 'sem_dono'
    | `pessoa:${string}`;

  const dossieId = $derived(page.params.id ?? '');

  let modoUso = $state<'apresentacao' | 'edicao'>('apresentacao');
  const modoEdicao = $derived(modoUso === 'edicao');

  let profundidade = $state<'diretoria' | 'completa'>('diretoria');
  let calibragemAberta = $state(false);
  let gavetaRevisoes = $state(false);
  let gavetaCongelar = $state(false);
  let rotuloRevisao = $state('');
  let congelando = $state(false);
  let exportandoPdf = $state(false);
  let avisoTopo = $state<string | undefined>(undefined);
  let filtroQuadro = $state<FiltroQuadro>('todas');
  let codigosDestaqueConflito = $state<string[] | undefined>(undefined);

  let pilhaSimulacoes = $state<PassoSimulacao[]>([]);
  let parecerBaseReuniao = $state<ParecerAgente | undefined>(undefined);
  let idBaseCapturada = $state<string | undefined>(undefined);

  let inputCsv = $state<HTMLInputElement | undefined>(undefined);
  let paginaEl = $state<HTMLElement | undefined>(undefined);

  const fmt = (n: number): string => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

  $effect(() =>
  {
    const id = dossieId;
    if (!id) return;
    pilhaSimulacoes = [];
    parecerBaseReuniao = undefined;
    idBaseCapturada = undefined;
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

  $effect(() =>
  {
    if (dossie && parecer && idBaseCapturada !== dossie.id)
    {
      parecerBaseReuniao = JSON.parse(JSON.stringify(parecer)) as ParecerAgente;
      idBaseCapturada = dossie.id;
    }
  });

  const resumoExibido = $derived(
    dossie?.narrativaExecutiva.resumoCenarioEditado?.trim() || parecer?.resumoCenario || '',
  );

  const deltaAcumulado = $derived(
    parecerBaseReuniao && parecer && pilhaSimulacoes.length > 0
      ? compararPareceresDossie(parecerBaseReuniao, parecer)
      : undefined,
  );

  const codigosEmConflitoSet = $derived.by(() =>
  {
    const conj = new Set<string>();
    for (const c of parecer?.conflitos ?? [])
    {
      for (const cod of c.codigos) conj.add(cod);
    }
    return conj;
  });

  const opcoesResponsaveis = $derived.by(() =>
  {
    const nomes = new Set((dossie?.equipe ?? []).map((p) => p.nome));
    for (const item of itensOrdenados)
    {
      if (item.responsavel) nomes.add(item.responsavel);
    }
    return [...nomes].sort((a, b) => a.localeCompare(b));
  });

  const itensFiltrados = $derived.by(() =>
  {
    if (codigosDestaqueConflito && codigosDestaqueConflito.length > 0)
    {
      const alvo = new Set(codigosDestaqueConflito);
      return itensOrdenados.filter((i) => alvo.has(i.codigo));
    }
    if (filtroQuadro === 'todas') return itensOrdenados;
    if (filtroQuadro === 'conflitos')
    {
      return itensOrdenados.filter((i) => codigosEmConflitoSet.has(i.codigo) || Boolean(i.anomaliaData) || Boolean(i.vazamentoP2));
    }
    if (filtroQuadro === 'dezembro')
    {
      return itensOrdenados.filter((i) => i.onda === 'dezembro' || i.onda === 'estabilizacao');
    }
    if (filtroQuadro === 'janeiro')
    {
      return itensOrdenados.filter((i) => i.onda === 'janeiro');
    }
    if (filtroQuadro === 'espera_futuras')
    {
      return itensOrdenados.filter((i) => i.onda === 'espera' || i.onda === 'pausado_p2');
    }
    if (filtroQuadro === 'sem_dono')
    {
      return itensOrdenados.filter((i) => Boolean(i.semResponsavel));
    }
    if (filtroQuadro.startsWith('pessoa:'))
    {
      const nomeAlvo = filtroQuadro.slice(7);
      return itensOrdenados.filter((i) => mesmoResponsavelDossie(i.responsavel, nomeAlvo));
    }
    return itensOrdenados;
  });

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
    modoUso = modoUso === 'edicao' ? 'apresentacao' : 'edicao';
  }

  function registrarPassoSimulacao(rotulo: string, backup: Record<string, ItemDossie>): void
  {
    if (Object.keys(backup).length === 0) return;
    pilhaSimulacoes = [
      { id: `${Date.now()}-${pilhaSimulacoes.length}`, rotulo, backup },
      ...pilhaSimulacoes,
    ];
  }

  function aplicarRecomendacao(rec: RecomendacaoAgente): void
  {
    if (!parecerBaseReuniao && parecer)
    {
      parecerBaseReuniao = JSON.parse(JSON.stringify(parecer)) as ParecerAgente;
    }
    const backup = storeDossie.aplicarLoteItensDossie(rec.mutacoes, rec.titulo);
    if (Object.keys(backup).length > 0)
    {
      registrarPassoSimulacao(rec.titulo, backup);
      avisoTopo = `Simulação aplicada: ${rec.titulo}`;
    }
  }

  function aplicarTodasRecomendacoes(): void
  {
    if (!parecer || parecer.recomendacoes.length === 0) return;
    if (!parecerBaseReuniao)
    {
      parecerBaseReuniao = JSON.parse(JSON.stringify(parecer)) as ParecerAgente;
    }
    const todasMutacoes = parecer.recomendacoes.flatMap((r) => r.mutacoes);
    const backup = storeDossie.aplicarLoteItensDossie(
      todasMutacoes,
      'Plano completo de equilíbrio aplicado',
    );
    if (Object.keys(backup).length > 0)
    {
      registrarPassoSimulacao(`Plano completo (${parecer.recomendacoes.length} decisões)`, backup);
      avisoTopo = `Plano completo aplicado (${todasMutacoes.length} demandas ajustadas).`;
    }
  }

  function simularMudancaIndividual(
    codigo: string,
    mudancas: Partial<Pick<ItemDossie, 'onda' | 'inicio' | 'vencimento' | 'responsavel' | 'horasNominais' | 'notaDecisao'>>,
    resumoAcao: string,
  ): void
  {
    if (!parecerBaseReuniao && parecer)
    {
      parecerBaseReuniao = JSON.parse(JSON.stringify(parecer)) as ParecerAgente;
    }
    const backup = storeDossie.aplicarLoteItensDossie([{ codigo, mudancas }], resumoAcao);
    if (Object.keys(backup).length > 0)
    {
      registrarPassoSimulacao(resumoAcao, backup);
    }
  }

  function desfazerUltimaSimulacao(): void
  {
    const topo = pilhaSimulacoes[0];
    if (!topo) return;
    storeDossie.restaurarBackupItensDossie(topo.backup, `Desfeita: ${topo.rotulo}`);
    pilhaSimulacoes = pilhaSimulacoes.slice(1);
    avisoTopo = `Desfeita: ${topo.rotulo}`;
  }

  function reverterTodasSimulacoes(): void
  {
    if (pilhaSimulacoes.length === 0) return;
    const consolidado: Record<string, ItemDossie> = {};
    // Da mais antiga para a mais recente, prevalecendo o estado inicial antes da primeira simulacao
    for (const passo of [...pilhaSimulacoes].reverse())
    {
      for (const [cod, item] of Object.entries(passo.backup))
      {
        if (!consolidado[cod]) consolidado[cod] = item;
      }
    }
    storeDossie.restaurarBackupItensDossie(consolidado, 'Revertidas todas as simulações da sessão');
    pilhaSimulacoes = [];
    avisoTopo = 'Todas as simulações da sessão foram revertidas.';
  }

  function inspecionarConflitoNoQuadro(conflito: ConflitoDossie): void
  {
    profundidade = 'completa';
    codigosDestaqueConflito = conflito.codigos;
    filtroQuadro = 'conflitos';
  }

  function selecionarFiltroQuadro(novo: FiltroQuadro): void
  {
    codigosDestaqueConflito = undefined;
    filtroQuadro = novo;
  }

  async function aoImportarCsv(evento: Event): Promise<void>
  {
    const input = evento.currentTarget as HTMLInputElement;
    const arquivo = input.files?.[0];
    if (!arquivo) return;
    const matchData = arquivo.name.match(/(\d{4}-\d{2}-\d{2})/);
    const texto = await arquivo.text();
    const resumo = storeDossie.importarCsvParaDossieAtivo(texto, {
      ...(matchData?.[1] ? { dataReferencia: matchData[1] } : {}),
    });
    if (resumo)
    {
      pilhaSimulacoes = [];
      if (storeDossie.estado.ativo)
      {
        parecerBaseReuniao = gerarParecerAgente(storeDossie.estado.ativo);
      }
      const ondas = resumo.contagemPorOnda;
      const dezTotal = (ondas?.dezembro ?? 0) + (ondas?.estabilizacao ?? 0);
      const janTotal = ondas?.janeiro ?? 0;
      avisoTopo = `CSV carregado (${arquivo.name}): ${resumo.abertosImportados} abertas (${fmt(resumo.horasTotaisAtivas ?? 0)}h nominais · Dez: ${dezTotal}, Jan: ${janTotal}), ${resumo.resolvidosIgnorados} concluídas calibradas no histórico.`;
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
        pilhaSimulacoes = [];
        if (parecer) parecerBaseReuniao = JSON.parse(JSON.stringify(parecer)) as ParecerAgente;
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
      pilhaSimulacoes = [];
      if (storeDossie.estado.ativo)
      {
        parecerBaseReuniao = gerarParecerAgente(storeDossie.estado.ativo);
      }
      gavetaRevisoes = false;
      avisoTopo = 'Revisão restaurada com sucesso.';
    }
  }

  async function exportarPdf(): Promise<void>
  {
    if (!dossie || !parecer || exportandoPdf) return;
    exportandoPdf = true;
    try
    {
      const arquivo = await exportarPdfDossieCliente({
        dossie,
        parecer,
        resumoExibido,
        itensOrdenados,
        itensPorOnda,
        profundidade,
        containerEl: paginaEl,
      });
      avisoTopo = `PDF vetorial baixado: ${arquivo}`;
    }
    catch (e)
    {
      avisoTopo = e instanceof Error ? `Falha ao gerar PDF: ${e.message}` : 'Não foi possível gerar o arquivo PDF.';
    }
    finally
    {
      exportandoPdf = false;
    }
  }
</script>

<svelte:window onkeydown={atalhoTeclado} />

<svelte:head>
  <title>{dossie ? `${dossie.titulo} | OrbisOS` : 'Dossiê Executivo | OrbisOS'}</title>
</svelte:head>

<main class="dossie-pagina" bind:this={paginaEl}>
  {#if storeDossie.estado.carregando && !dossie}
    <p class="estado-carregando">Carregando dossiê executivo...</p>
  {:else if !dossie || !parecer}
    <section class="bloco-nao-encontrado">
      <h1>Dossiê não encontrado</h1>
      <p>O identificador solicitado não está disponível neste espaço.</p>
      <a class="link-voltar" href="/dossie">Voltar para a lista de dossiês</a>
    </section>
  {:else}
    <!-- Barra de operacao enxuta -->
    <div class="barra-dossie sem-impressao">
      <div class="barra-esquerda">
        <a class="link-voltar" href="/dossie">Dossiês</a>
        <span class="separador">/</span>
        <span class="versao-texto">{dossie.versaoAtual}</span>
        <span class="separador">·</span>
        {#if storeDossie.estado.salvando}
          <span class="status-sync">Salvando...</span>
        {:else if storeDossie.estado.possuiMudancasPendentes}
          <span class="status-sync">Gravando alterações...</span>
        {:else if storeDossie.estado.sincronizadoNuvem}
          <span class="status-sync">Sincronizado</span>
        {:else}
          <span class="status-sync">Salvo neste navegador</span>
        {/if}
      </div>

      <div class="barra-controles">
        <SegmentedControl
          label="Modo de operação"
          bind:value={modoUso}
          options={[
            { id: 'apresentacao', label: 'Apresentação' },
            { id: 'edicao', label: 'Edição (E)' },
          ]}
        />

        <SegmentedControl
          label="Profundidade da visão"
          bind:value={profundidade}
          options={[
            { id: 'diretoria', label: 'Síntese' },
            { id: 'completa', label: 'Cronograma e Quadro' },
          ]}
        />

        <Button
          size="compact"
          variant="ghost"
          onclick={() => (calibragemAberta = !calibragemAberta)}
        >
          {calibragemAberta || modoEdicao ? 'Ocultar parâmetros' : 'Parâmetros'}
        </Button>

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
          Congelar
        </Button>
        <Button size="compact" variant="primary" loading={exportandoPdf} onclick={exportarPdf}>
          Exportar PDF
        </Button>
      </div>
    </div>

    <!-- Faixa viva de impacto acumulado das simulacoes na tela -->
    {#if pilhaSimulacoes.length > 0}
      <div class="faixa-simulacao sem-impressao" role="status">
        <div class="texto-simulacao">
          <strong>{pilhaSimulacoes.length} {pilhaSimulacoes.length === 1 ? 'simulação ativa' : 'simulações ativas'}:</strong>
          <span>{deltaAcumulado?.texto || pilhaSimulacoes[0]?.rotulo}</span>
        </div>
        <div class="acoes-aviso">
          <Button size="compact" variant="secondary" onclick={desfazerUltimaSimulacao}>
            Desfazer última
          </Button>
          {#if pilhaSimulacoes.length > 1}
            <Button size="compact" variant="ghost" onclick={reverterTodasSimulacoes}>
              Reverter todas
            </Button>
          {/if}
        </div>
      </div>
    {/if}

    {#if avisoTopo}
      <div class="faixa-aviso sem-impressao" role="status">
        <span>{avisoTopo}</span>
        <Button size="compact" variant="ghost" onclick={() => (avisoTopo = undefined)}>
          Fechar
        </Button>
      </div>
    {/if}

    {#if storeDossie.estado.erro}
      <p class="mensagem-erro sem-impressao" role="alert">{storeDossie.estado.erro}</p>
    {/if}

    <!-- Cabecalho editorial + faixa tabular de metricas-chave (sem cartoes bento) -->
    <header class="cabecalho-editorial">
      <div class="linha-titulo-status">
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

        <div
          class="leitura-risco"
          class:seguro={parecer.nivelSeguranca === 'seguro'}
          class:atencao={parecer.nivelSeguranca === 'atencao'}
          class:risco={parecer.nivelSeguranca === 'risco_alto'}
        >
          <span class="ponto-risco"></span>
          <span>{parecer.rotuloSeguranca} · {parecer.dezembro.chanceCumprimentoPct}% em dezembro</span>
        </div>
      </div>

      <p class="metadados-editorial">
        Projeto {dossie.projeto} · Período {dossie.periodo} · Referência {formatarDataBrDossie(dossie.dataReferencia)} · Calendário: {ROTULOS_REGIME_CALENDARIO[dossie.parametros.regime]} · Margem {fmt(dossie.parametros.fatorMargem)}x · Reserva suporte {dossie.parametros.reservaSuportePct}%
        {#if dossie.rotuloVersaoAtual}
          · {dossie.rotuloVersaoAtual}
        {/if}
      </p>

      <div class="regua-metricas" aria-label="Indicadores tabulares do cenário">
        <div class="celula-regua">
          <span class="rotulo-regua">Dezembro ({parecer.dezembro.diasUteis} dias úteis)</span>
          <strong class="valor-regua">
            {parecer.dezembro.entregasPlanejadas} entregas · {fmt(parecer.dezembro.horasProjetadasPlanejadas)}h / {fmt(parecer.dezembro.capacidadePlanejavelHoras)}h
          </strong>
          <span class="detalhe-regua">
            Teto seguro: {parecer.dezembro.limiteSeguroEntregas} entregas
            {#if parecer.dezembro.atrasadasCount > 0}
              · {parecer.dezembro.atrasadasCount} vencidas
            {/if}
          </span>
        </div>

        <div class="celula-regua">
          <span class="rotulo-regua">Janeiro ({parecer.janeiro.diasUteis} dias úteis)</span>
          <strong class="valor-regua">
            {parecer.janeiro.entregasPlanejadas} entregas · {fmt(parecer.janeiro.horasProjetadasPlanejadas)}h / {fmt(parecer.janeiro.capacidadePlanejavelHoras)}h
          </strong>
          <span class="detalhe-regua">
            Teto seguro: {parecer.janeiro.limiteSeguroEntregas} (folga de {parecer.janeiro.folgaEntregas})
          </span>
        </div>

        <div class="celula-regua">
          <span class="rotulo-regua">Frentes abertas e fila</span>
          <strong class="valor-regua">
            {parecer.fila.tarefasSimultaneasAtual} simultâneas · {fmt(parecer.fila.tempoMedioAtualDias)}d úteis
          </strong>
          <span class="detalhe-regua">
            Meta focada: {parecer.fila.tarefasSimultaneasRecomendado} frentes ({fmt(parecer.fila.tempoMedioFocadoDias)}d úteis)
          </span>
        </div>

        <div class="celula-regua">
          <span class="rotulo-regua">Desvios e bloqueios</span>
          <strong class="valor-regua">
            {parecer.itensFuturosEmAndamento.length} futuras ativas · {parecer.itensEmEspera.length} em espera
          </strong>
          <span class="detalhe-regua">
            {parecer.conflitos.length} {parecer.conflitos.length === 1 ? 'conflito detectado' : 'conflitos detectados'} · {parecer.itensSemResponsavel.length} sem dono
          </span>
        </div>
      </div>
    </header>

    {#if modoEdicao || calibragemAberta}
      <ParametrosDossie
        parametros={dossie.parametros}
        aoMudar={(parcial) => storeDossie.atualizarParametrosSimulacao(parcial)}
      />
    {/if}

    <!-- Cockpit executivo em 2 colunas acopladas por filete: Diagnostico Cruzado + Simulador de Decisoes -->
    <section class="painel-parecer-vivo" aria-label="Diagnóstico cruzado e simulador de decisões">
      <div class="coluna-diagnostico">
        <div class="secao-interna">
          <div class="topo-secao-interna">
            <h2 class="titulo-secao">Leitura cruzada dezembro x janeiro</h2>
            {#if modoEdicao && dossie.narrativaExecutiva.resumoCenarioEditado}
              <button
                type="button"
                class="link-acao sem-impressao"
                onclick={() => storeDossie.atualizarNarrativaDossie({ resumoCenarioEditado: '' })}
              >
                Restaurar leitura automática
              </button>
            {/if}
          </div>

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
          {:else}
            <p class="texto-editorial">{resumoExibido}</p>
          {/if}

          <p class="texto-cruzamento">{parecer.cruzamentoDezJan}</p>
        </div>

        <div class="secao-interna secao-dividida">
          <h3 class="subtitulo-bloco">
            Conflitos reais de prazo, carga e dependência ({parecer.conflitos.length})
          </h3>

          {#if parecer.conflitos.length === 0}
            <p class="texto-suave">Nenhum conflito crítico de prazo, sobrecarga ou feriado com os ajustes atuais.</p>
          {:else}
            <ul class="lista-conflitos">
              {#each parecer.conflitos as conflito (conflito.id)}
                <li
                  class="linha-conflito"
                  class:critico={conflito.severidade === 'critico'}
                  class:atencao={conflito.severidade === 'atencao'}
                >
                  <div class="corpo-conflito">
                    <div class="cabecalho-conflito">
                      <strong>{conflito.titulo}</strong>
                      <button
                        type="button"
                        class="link-acao sem-impressao"
                        onclick={() => inspecionarConflitoNoQuadro(conflito)}
                      >
                        Inspecionar ({conflito.codigos.length})
                      </button>
                    </div>
                    <p>{conflito.detalhe}</p>
                  </div>
                </li>
              {/each}
            </ul>
          {/if}
        </div>
      </div>

      <div class="coluna-decisoes">
        <div class="secao-interna">
          <div class="topo-secao-interna">
            <h2 class="titulo-secao">Decisões acionáveis (impacto antes e depois)</h2>
            {#if parecer.recomendacoes.length > 1}
              <Button size="compact" variant="secondary" onclick={aplicarTodasRecomendacoes}>
                Aplicar todas ({parecer.recomendacoes.length})
              </Button>
            {/if}
          </div>

          {#if parecer.recomendacoes.length === 0}
            <p class="texto-suave">
              O cenário atual já opera na faixa segura e equilibrada. Você ainda pode simular trocas manuais no cronograma ou no quadro abaixo.
            </p>
          {:else}
            <ol class="lista-recomendacoes">
              {#each parecer.recomendacoes as rec (rec.id)}
                <li class="item-recomendacao">
                  <div class="topo-rec">
                    <strong class="titulo-rec">{rec.ordem}. {rec.titulo}</strong>
                    {#if rec.mutacoes.length > 0}
                      <div class="acao-rec sem-impressao">
                        <Button size="compact" variant="secondary" onclick={() => aplicarRecomendacao(rec)}>
                          Aplicar
                        </Button>
                      </div>
                    {/if}
                  </div>
                  <p class="impacto-rec">{rec.impactoEsperado}</p>
                  <p class="delta-rec">{rec.impactoSimulado.resumoDelta}</p>
                </li>
              {/each}
            </ol>
          {/if}
        </div>

        <div class="secao-interna secao-dividida">
          <h3 class="subtitulo-bloco">Combinados da reunião com a gestão</h3>
          {#if modoEdicao}
            <textarea
              class="textarea-editorial"
              rows="2"
              placeholder="Registre os cortes, prazos e trocas aprovados antes de congelar a revisão..."
              value={dossie.narrativaExecutiva.observacoesGestao ?? ''}
              onfocus={() => storeDossie.marcarCampoEmFoco('narrativa.observacoesGestao')}
              onblur={() => storeDossie.liberarCampoEmFoco('narrativa.observacoesGestao')}
              oninput={(e) =>
                storeDossie.atualizarNarrativaDossie({
                  observacoesGestao: (e.currentTarget as HTMLTextAreaElement).value,
                })}
            ></textarea>
          {:else if dossie.narrativaExecutiva.observacoesGestao?.trim()}
            <p class="texto-editorial">{dossie.narrativaExecutiva.observacoesGestao}</p>
          {:else}
            <p class="texto-suave sem-impressao">
              Nenhum combinado registrado ainda. Ative Edição (E) para anotar acordos da reunião.
            </p>
          {/if}
        </div>
      </div>
    </section>

    <!-- Painel integrado de telemetria SVG (convertido em vetor no PDF via svg2pdf.js) -->
    <GraficosExecutivos {parecer} />

    {#if profundidade === 'diretoria'}
      <!-- Visao Sintese: Resumo enxuto por faixa com horas, donos e atalho para o quadro vivo -->
      <section class="painel-quadro" aria-label="Resumo por faixa de entrega">
        <header class="topo-quadro">
          <div>
            <h2 class="titulo-secao">Resumo por faixa de entrega</h2>
            <p class="subtitulo-secao">Distribuição atual de escopo, esforço projetado e responsáveis.</p>
          </div>
          <div class="sem-impressao">
            <Button size="compact" variant="secondary" onclick={() => (profundidade = 'completa')}>
              Abrir cronograma e troca rápida ({itensOrdenados.length})
            </Button>
          </div>
        </header>

        <div class="tabela-scroll">
          <table class="tabela-executiva">
            <thead>
              <tr>
                <th>Faixa</th>
                <th>Itens</th>
                <th>Esforço proj.</th>
                <th>Responsáveis envolvidos</th>
                <th>Demandas</th>
              </tr>
            </thead>
            <tbody>
              {#each ORDEM_ONDAS_DOSSIE as onda (onda)}
                {@const lista = itensPorOnda[onda]}
                {#if lista.length > 0}
                  {@const horasProj = lista.reduce((s, i) => s + (i.horasNominais ?? 0), 0) * dossie.parametros.fatorMargem}
                  {@const donos = [...new Set(lista.map((i) => (i.responsavel ? i.responsavel.split(' ')[0] : 'Sem dono')))].join(', ')}
                  <tr>
                    <td class="cel-destaque">{ROTULOS_ONDA_DOSSIE[onda]}</td>
                    <td class="cel-mono">{lista.length}</td>
                    <td class="cel-mono">{fmt(horasProj)}h</td>
                    <td class="cel-suave">{donos}</td>
                    <td>{lista.map((i) => `${i.codigo} (${i.titulo})`).join(', ')}</td>
                  </tr>
                {/if}
              {/each}
            </tbody>
          </table>
        </div>
      </section>
    {:else}
      <!-- Visao Completa: Gantt interativo + Mesa unica de demandas com troca em tempo real -->
      <GanttOndas
        itens={itensOrdenados}
        equipe={dossie.equipe}
        parametros={dossie.parametros}
        dataReferencia={dossie.dataReferencia}
        aoSimularMudancaItem={(codigo, mudancas, resumoAcao) => simularMudancaIndividual(codigo, mudancas, resumoAcao)}
      />

      <section class="painel-quadro" aria-label="Mesa técnica de demandas e simulação ao vivo">
        <header class="topo-quadro">
          <div>
            <h2 class="titulo-secao">
              Quadro de demandas e simulação direta ({itensFiltrados.length} de {itensOrdenados.length})
            </h2>
            <p class="subtitulo-secao">
              Troque faixa, responsável, horas ou vencimento diretamente na linha para recalcular o impacto na hora.
            </p>
          </div>

          <div class="barra-filtros sem-impressao" role="group" aria-label="Filtrar demandas">
            <button
              type="button"
              class="filtro-btn"
              class:ativo={filtroQuadro === 'todas' && !codigosDestaqueConflito}
              onclick={() => selecionarFiltroQuadro('todas')}
            >
              Todas ({itensOrdenados.length})
            </button>
            <button
              type="button"
              class="filtro-btn"
              class:ativo={filtroQuadro === 'conflitos' || Boolean(codigosDestaqueConflito)}
              onclick={() => selecionarFiltroQuadro('conflitos')}
            >
              Em conflito ({codigosEmConflitoSet.size})
            </button>
            <button
              type="button"
              class="filtro-btn"
              class:ativo={filtroQuadro === 'dezembro'}
              onclick={() => selecionarFiltroQuadro('dezembro')}
            >
              Dezembro ({parecer.dezembro.entregasPlanejadas})
            </button>
            <button
              type="button"
              class="filtro-btn"
              class:ativo={filtroQuadro === 'janeiro'}
              onclick={() => selecionarFiltroQuadro('janeiro')}
            >
              Janeiro ({parecer.janeiro.entregasPlanejadas})
            </button>
            {#each parecer.equipe as pessoa (pessoa.id)}
              <button
                type="button"
                class="filtro-btn"
                class:ativo={filtroQuadro === `pessoa:${pessoa.nome}`}
                onclick={() => selecionarFiltroQuadro(`pessoa:${pessoa.nome}`)}
              >
                {pessoa.nome.split(' ')[0]} ({fmt(pessoa.horasProjetadasAtivas)}h)
              </button>
            {/each}
            {#if parecer.itensSemResponsavel.length > 0}
              <button
                type="button"
                class="filtro-btn"
                class:ativo={filtroQuadro === 'sem_dono'}
                onclick={() => selecionarFiltroQuadro('sem_dono')}
              >
                Sem dono ({parecer.itensSemResponsavel.length})
              </button>
            {/if}
          </div>
        </header>

        <div class="tabela-scroll">
          <table class="tabela-executiva">
            <thead>
              <tr>
                <th>Código</th>
                <th>Demanda e contexto</th>
                <th>Faixa</th>
                <th>Responsável</th>
                <th>Esforço</th>
                <th>Prazo</th>
                <th>Alerta ou decisão</th>
              </tr>
            </thead>
            <tbody>
              {#each itensFiltrados as item (item.codigo)}
                {@const emConflito = codigosEmConflitoSet.has(item.codigo)}
                <tr class:linha-alerta={emConflito}>
                  <td class="cel-mono">
                    <div>{item.codigo}</div>
                    {#if item.referenciaSst}
                      <div class="meta-linha">{item.referenciaSst}</div>
                    {/if}
                  </td>
                  <td>
                    <div class="titulo-demanda">{item.titulo}</div>
                    <div class="meta-linha">
                      {item.modulo} · {item.statusOriginal} · {item.prioridadeOriginal}
                      {#if item.progressoEtapas}
                        · Etapas {item.progressoEtapas}
                      {/if}
                    </div>
                  </td>
                  <td>
                    <select
                      class="controle-tabela sem-impressao"
                      aria-label={`Faixa de ${item.codigo}`}
                      value={item.onda}
                      onfocus={() => storeDossie.marcarCampoEmFoco(`item.${item.codigo}.onda`)}
                      onblur={() => storeDossie.liberarCampoEmFoco(`item.${item.codigo}.onda`)}
                      onchange={(e) =>
                      {
                        const novaOnda = (e.currentTarget as HTMLSelectElement).value as OndaDossie;
                        simularMudancaIndividual(
                          item.codigo,
                          { onda: novaOnda },
                          `${item.codigo} movida para ${ROTULOS_ONDA_DOSSIE[novaOnda]}`,
                        );
                      }}
                    >
                      {#each ORDEM_ONDAS_DOSSIE as onda (onda)}
                        <option value={onda}>{ROTULOS_ONDA_DOSSIE[onda]}</option>
                      {/each}
                    </select>
                    <span class="somente-impressao">{ROTULOS_ONDA_DOSSIE[item.onda]}</span>
                  </td>
                  <td>
                    <select
                      class="controle-tabela sem-impressao"
                      aria-label={`Responsável de ${item.codigo}`}
                      value={item.responsavel}
                      onfocus={() => storeDossie.marcarCampoEmFoco(`item.${item.codigo}.responsavel`)}
                      onblur={() => storeDossie.liberarCampoEmFoco(`item.${item.codigo}.responsavel`)}
                      onchange={(e) =>
                      {
                        const novoResp = (e.currentTarget as HTMLSelectElement).value;
                        simularMudancaIndividual(
                          item.codigo,
                          { responsavel: novoResp },
                          `${item.codigo} atribuída para ${novoResp || 'Sem responsável'}`,
                        );
                      }}
                    >
                      <option value="">Sem responsável</option>
                      {#each opcoesResponsaveis as nome (nome)}
                        <option value={nome}>{nome}</option>
                      {/each}
                    </select>
                    <span class="somente-impressao">{item.responsavel || 'Sem responsável'}</span>
                  </td>
                  <td class="cel-mono">
                    {#if modoEdicao}
                      <input
                        class="controle-tabela controle-horas sem-impressao"
                        type="number"
                        min="0.5"
                        max="80"
                        step="0.5"
                        aria-label={`Horas nominais de ${item.codigo}`}
                        value={item.horasNominais ?? 3.5}
                        onfocus={() => storeDossie.marcarCampoEmFoco(`item.${item.codigo}.horasNominais`)}
                        onblur={() => storeDossie.liberarCampoEmFoco(`item.${item.codigo}.horasNominais`)}
                        onchange={(e) =>
                        {
                          const val = Number((e.currentTarget as HTMLInputElement).value);
                          if (Number.isFinite(val) && val > 0)
                          {
                            simularMudancaIndividual(
                              item.codigo,
                              { horasNominais: val },
                              `Horas de ${item.codigo} ajustadas para ${fmt(val)}h`,
                            );
                          }
                        }}
                      />
                    {:else}
                      <div>{fmt((item.horasNominais ?? 0) * dossie.parametros.fatorMargem)}h proj.</div>
                      <div class="meta-linha">
                        {fmt(item.horasNominais ?? 0)}h {item.origemHoras === 'estimada' ? 'est.' : 'nom.'}
                      </div>
                    {/if}
                  </td>
                  <td class="cel-mono">
                    {#if modoEdicao}
                      <input
                        class="controle-tabela sem-impressao"
                        type="date"
                        aria-label={`Vencimento de ${item.codigo}`}
                        value={item.vencimento ?? ''}
                        onfocus={() => storeDossie.marcarCampoEmFoco(`item.${item.codigo}.vencimento`)}
                        onblur={() => storeDossie.liberarCampoEmFoco(`item.${item.codigo}.vencimento`)}
                        onchange={(e) =>
                        {
                          const val = (e.currentTarget as HTMLInputElement).value;
                          simularMudancaIndividual(
                            item.codigo,
                            { vencimento: val },
                            `Prazo de ${item.codigo} ajustado para ${formatarDataBrDossie(val) || 'sem data'}`,
                          );
                        }}
                      />
                    {:else}
                      <div>{formatarDataBrDossie(item.vencimento) || 'Sem prazo'}</div>
                      {#if item.diasUteis !== undefined}
                        <div class="meta-linha">{item.diasUteis} d.u.</div>
                      {/if}
                    {/if}
                  </td>
                  <td>
                    {#if modoEdicao}
                      <input
                        class="controle-tabela controle-nota sem-impressao"
                        type="text"
                        aria-label={`Nota de decisão de ${item.codigo}`}
                        placeholder="Registrar decisão..."
                        value={item.notaDecisao ?? ''}
                        onfocus={() => storeDossie.marcarCampoEmFoco(`item.${item.codigo}.notaDecisao`)}
                        onblur={() => storeDossie.liberarCampoEmFoco(`item.${item.codigo}.notaDecisao`)}
                        onchange={(e) =>
                          storeDossie.atualizarItemDossie(item.codigo, {
                            notaDecisao: (e.currentTarget as HTMLInputElement).value,
                          })}
                      />
                    {:else if item.anomaliaData}
                      <span class="texto-alerta">{item.anomaliaData}</span>
                    {:else if item.bloqueioExterno}
                      <span class="texto-aviso">{item.bloqueioExterno}</span>
                    {:else if item.notaDecisao}
                      <span class="cel-suave">{item.notaDecisao}</span>
                    {:else}
                      <span class="meta-linha">Sem pendência</span>
                    {/if}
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
        placeholder="Ex.: Acordo fechado com a diretoria em 11/12"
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
      <p class="texto-drawer">Nenhuma revisão congelada ainda. Use "Congelar" ao fechar os combinados da reunião.</p>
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
    max-width: 1240px;
    margin: 0 auto;
    padding: var(--space-16) var(--space-24) var(--space-32);
    display: flex;
    flex-direction: column;
    gap: var(--space-16);
  }

  .somente-impressao
  {
    display: none;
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

  .versao-texto
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
    font-weight: 600;
    color: var(--color-ink);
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

  .input-oculto
  {
    display: none;
  }

  .faixa-simulacao,
  .faixa-aviso
  {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-12);
    padding: var(--space-8) var(--space-12);
    background: var(--color-surface);
    border: 1px solid var(--color-line-strong);
    border-left: 2px solid var(--color-accent);
    border-radius: var(--radius-control);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-ink);
  }

  .texto-simulacao
  {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-8);
    align-items: baseline;
    font-variant-numeric: tabular-nums;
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

  .linha-titulo-status
  {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--space-12);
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
    flex: 1 1 360px;
    font-family: var(--font-display);
    font-size: var(--font-size-lg);
    font-weight: 600;
    color: var(--color-ink);
    background: var(--color-field);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    padding: var(--space-4) var(--space-8);
  }

  .input-titulo-editorial:focus-visible
  {
    outline: none;
    box-shadow: var(--shadow-focus);
  }

  .leitura-risco
  {
    display: inline-flex;
    align-items: center;
    gap: var(--space-8);
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--color-ink);
  }

  .ponto-risco
  {
    width: 8px;
    height: 8px;
    border-radius: var(--radius-xs);
    background: var(--color-muted);
  }

  .leitura-risco.seguro { color: var(--color-ok); }
  .leitura-risco.seguro .ponto-risco { background: var(--color-ok); }
  .leitura-risco.atencao { color: var(--color-warn); }
  .leitura-risco.atencao .ponto-risco { background: var(--color-warn); }
  .leitura-risco.risco { color: var(--color-danger); }
  .leitura-risco.risco .ponto-risco { background: var(--color-danger); }

  .metadados-editorial
  {
    margin: 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
  }

  .regua-metricas
  {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-panel);
    margin-top: var(--space-4);
    overflow: hidden;
  }

  .celula-regua
  {
    padding: var(--space-12) var(--space-16);
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 0;
    font-variant-numeric: tabular-nums;
  }

  .celula-regua + .celula-regua
  {
    border-left: 1px solid var(--color-line);
  }

  .rotulo-regua
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    color: var(--color-muted);
  }

  .valor-regua
  {
    font-family: var(--font-display);
    font-size: var(--font-size-label);
    font-weight: 600;
    color: var(--color-ink);
  }

  .detalhe-regua
  {
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-muted);
  }

  .painel-parecer-vivo
  {
    display: grid;
    grid-template-columns: 1.05fr 1fr;
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-panel);
    overflow: hidden;
  }

  .coluna-diagnostico
  {
    border-right: 1px solid var(--color-line);
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .coluna-decisoes
  {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .secao-interna
  {
    padding: var(--space-16);
    display: flex;
    flex-direction: column;
    gap: var(--space-12);
  }

  .secao-dividida
  {
    border-top: 1px solid var(--color-line);
  }

  .topo-secao-interna
  {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-12);
    flex-wrap: wrap;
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

  .subtitulo-bloco
  {
    margin: 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    font-weight: 600;
    color: var(--color-muted);
  }

  .texto-editorial
  {
    margin: 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    line-height: 1.5;
    color: var(--color-ink);
    font-variant-numeric: tabular-nums;
  }

  .texto-cruzamento
  {
    margin: 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    line-height: 1.45;
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
  }

  .texto-suave
  {
    margin: 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    line-height: 1.45;
    color: var(--color-muted);
  }

  .textarea-editorial
  {
    width: 100%;
    padding: var(--space-8) var(--space-12);
    background: var(--color-field);
    color: var(--color-ink);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    line-height: 1.45;
    resize: vertical;
  }

  .textarea-editorial:focus-visible
  {
    outline: none;
    box-shadow: var(--shadow-focus);
  }

  .link-acao
  {
    border: 0;
    background: transparent;
    padding: 0;
    color: var(--color-accent);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    font-weight: 600;
    cursor: pointer;
    text-decoration: underline;
    white-space: nowrap;
  }

  .lista-conflitos
  {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
  }

  .linha-conflito
  {
    padding-left: var(--space-12);
    border-left: 2px solid var(--color-line-strong);
  }

  .linha-conflito.critico
  {
    border-left-color: var(--color-danger);
  }

  .linha-conflito.atencao
  {
    border-left-color: var(--color-warn);
  }

  .corpo-conflito
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .cabecalho-conflito
  {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--space-8);
  }

  .cabecalho-conflito strong
  {
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-ink);
  }

  .corpo-conflito p
  {
    margin: 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    line-height: 1.4;
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
  }

  .lista-recomendacoes
  {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--space-12);
  }

  .item-recomendacao
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    padding-bottom: var(--space-12);
    border-bottom: 1px solid var(--color-line);
  }

  .item-recomendacao:last-child
  {
    padding-bottom: 0;
    border-bottom: 0;
  }

  .topo-rec
  {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: var(--space-12);
  }

  .titulo-rec
  {
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    color: var(--color-ink);
  }

  .acao-rec
  {
    flex-shrink: 0;
  }

  .impacto-rec
  {
    margin: 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-muted);
    line-height: 1.4;
  }

  .delta-rec
  {
    margin: 0;
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    color: var(--color-accent);
    font-variant-numeric: tabular-nums;
  }

  .painel-quadro,
  .bloco-nao-encontrado
  {
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-panel);
    overflow: hidden;
  }

  .bloco-nao-encontrado
  {
    padding: var(--space-24);
    display: flex;
    flex-direction: column;
    gap: var(--space-12);
  }

  .topo-quadro
  {
    padding: var(--space-16);
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-12);
    border-bottom: 1px solid var(--color-line);
  }

  .barra-filtros
  {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
  }

  .filtro-btn
  {
    height: var(--space-32);
    padding: 0 var(--space-8);
    background: var(--color-field);
    color: var(--color-muted);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }

  .filtro-btn:hover
  {
    color: var(--color-ink);
    background: var(--color-hover);
  }

  .filtro-btn.ativo
  {
    color: var(--color-ink);
    border-color: var(--color-accent);
    background: var(--marca-suave);
    font-weight: 600;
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
    vertical-align: middle;
  }

  .tabela-executiva tbody tr:last-child td
  {
    border-bottom: 0;
  }

  .tabela-executiva th
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    font-weight: 600;
    color: var(--color-muted);
    background: var(--color-field);
    white-space: nowrap;
  }

  .linha-alerta
  {
    box-shadow: var(--shadow-warn-row);
  }

  .cel-destaque
  {
    font-weight: 600;
    color: var(--color-ink);
    white-space: nowrap;
  }

  .titulo-demanda
  {
    font-weight: 600;
    color: var(--color-ink);
  }

  .meta-linha
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
  }

  .cel-suave
  {
    color: var(--color-muted);
  }

  .texto-alerta
  {
    color: var(--color-danger);
    font-weight: 600;
  }

  .texto-aviso
  {
    color: var(--color-warn);
  }

  .cel-mono
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    color: var(--color-ink);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .controle-tabela
  {
    height: var(--space-32);
    padding: 0 var(--space-8);
    background: var(--color-field);
    color: var(--color-ink);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    max-width: 190px;
  }

  .controle-horas
  {
    width: 72px;
    font-family: var(--font-mono);
  }

  .controle-nota
  {
    width: 100%;
    max-width: 240px;
  }

  .controle-tabela:focus-visible
  {
    outline: none;
    box-shadow: var(--shadow-focus);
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
    line-height: 1.45;
  }

  .campo-drawer
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    font-family: var(--font-ui);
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

  .campo-drawer input:focus-visible
  {
    outline: none;
    box-shadow: var(--shadow-focus);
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

  .topo-revisao strong
  {
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-ink);
  }

  .autor-revisao
  {
    font-family: var(--font-ui);
    font-size: var(--font-size-2xs);
    color: var(--color-muted);
  }

  .secao-logs
  {
    border-top: 1px solid var(--color-line);
    padding-top: var(--space-12);
  }

  .secao-logs h3
  {
    margin: 0 0 var(--space-8);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-muted);
  }

  .lista-logs
  {
    margin: 0;
    padding-left: var(--space-16);
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    font-family: var(--font-ui);
    font-size: var(--font-size-2xs);
    color: var(--color-muted);
  }

  @media (width <= 980px)
  {
    .regua-metricas
    {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .celula-regua:nth-child(3)
    {
      border-left: 0;
    }

    .celula-regua:nth-child(3),
    .celula-regua:nth-child(4)
    {
      border-top: 1px solid var(--color-line);
    }

    .painel-parecer-vivo
    {
      grid-template-columns: 1fr;
    }

    .coluna-diagnostico
    {
      border-right: 0;
      border-bottom: 1px solid var(--color-line);
    }
  }

  @media print
  {
    .somente-impressao
    {
      display: inline;
    }
  }
</style>
