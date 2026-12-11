<script lang="ts">
  import { page } from '$app/state';
  import '#lib/styles/printDossie.css';
  import {
    OBJETIVOS_REORGANIZACAO,
    ORDEM_ONDAS_DOSSIE,
    ROTULOS_ONDA_DOSSIE,
    ROTULOS_COMPLEXIDADE,
    ROTULOS_NIVEL_ENTREGA,
    ROTULOS_PRIORIDADE,
    ROTULOS_REGIME_CALENDARIO,
    classificarComplexidade,
    classificarNivelEntrega,
    classificarPrioridade,
    criaCicloDependencia,
    descreverDiretriz,
    explicarMetodologia,
    exportarPdfDossieCliente,
    formatarDataBrDossie,
    gerarDiretrizesPorPessoa,
    gerarParecerAgente,
    interpretarDiretrizes,
    mesmoResponsavelDossie,
    planejarReorganizacao,
    storeDossie,
    type ItemDossie,
    type MudancasItemDossie,
    type NivelComplexidade,
    type NivelEntrega,
    type ObjetivoReorganizacao,
    type OndaDossie,
    type ResultadoDiretrizes,
  } from '#lib/dossie/index.ts';
  import GanttOndas from '#lib/dossie/GanttOndas.svelte';
  import GraficosExecutivos from '#lib/dossie/GraficosExecutivos.svelte';
  import ParametrosDossie from '#lib/dossie/ParametrosDossie.svelte';
  import ReguaCargaBlocos from '#lib/dossie/ReguaCargaBlocos.svelte';
  import AuditoriaMatematica from '#lib/dossie/AuditoriaMatematica.svelte';
  import CenaSvg from '#lib/dossie/CenaSvg.svelte';
  import PainelAnotacoesGestao from '#lib/dossie/PainelAnotacoesGestao.svelte';
  import { graficoGantt, graficoKanban, graficoLinhaTempo } from '#lib/dossie/pdfVetorial/graficos.ts';
  import type { ResultadoAnotacoes } from '#lib/inteligencia/parserAnotacoesGestao.ts';
  import { Button, Icon, SegmentedControl, SideDrawer } from '#lib/ui/index.ts';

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

  let calibragemAberta = $state(false);
  let editandoCabecalho = $state(false);
  let combinadosAberto = $state(false);
  let gavetaRevisoes = $state(false);
  let gavetaCongelar = $state(false);
  let rotuloRevisao = $state('');
  let congelando = $state(false);
  let exportandoPdf = $state(false);
  let avisoTopo = $state<string | undefined>(undefined);
  let filtroQuadro = $state<FiltroQuadro>('todas');
  let menuAcoesAberto = $state(false);
  let objetivo = $state<ObjetivoReorganizacao | undefined>(undefined);
  let passoReorgId = $state<string | undefined>(undefined);
  let resultadoDiretrizes = $state<ResultadoDiretrizes | undefined>(undefined);
  let diretrizesAplicadasNoPasso = $state(false);
  let objetivoInicializado = false;
  let modoAgente = $state<'objetivos' | 'anotacoes'>('objetivos');
  let visao = $state<'capacidade' | 'raias' | 'gantt' | 'kanban'>('capacidade');
  let gavetaAuditoria = $state(false);
  let passoAnotacoesId = $state<string | undefined>(undefined);

  const VISOES = [
    { id: 'capacidade', label: 'Capacidade' },
    { id: 'raias', label: 'Raias por pessoa' },
    { id: 'gantt', label: 'Cronograma' },
    { id: 'kanban', label: 'Kanban por onda' },
  ];
  const MODOS_AGENTE = [
    { id: 'objetivos', label: 'Reorganizar' },
    { id: 'anotacoes', label: 'Colar anotações da gestão' },
  ];

  let pilhaSimulacoes = $state<PassoSimulacao[]>([]);

  let inputCsv = $state<HTMLInputElement | undefined>(undefined);

  const NIVEIS_ENTREGA: NivelEntrega[] = ['compromisso_critica', 'evolucao_estrutural', 'ajuste_suporte'];
  const COMPLEXIDADES: NivelComplexidade[] = ['alta', 'media', 'baixa'];

  const fmt = (n: number): string => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

  $effect(() =>
  {
    const id = dossieId;
    if (!id) return;
    pilhaSimulacoes = [];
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

  const pessoasAcimaLimite = $derived(
    (parecer?.equipe ?? []).filter((p) => p.status === 'sobrecarregado').length,
  );

  const temPlanoSeguroPendente = $derived((parecer?.recomendacoes.length ?? 0) > 0);

  const cenasVisao = $derived.by(() =>
  {
    if (!dossie || visao === 'capacidade') return [];
    if (visao === 'raias') return [graficoLinhaTempo(dossie)];
    if (visao === 'gantt') return graficoGantt(dossie);
    return [graficoKanban(dossie)];
  });

  // Abre o agente já no objetivo mais urgente, sem coluna vazia.
  $effect(() =>
  {
    if (objetivoInicializado || !dossie || !parecer) return;
    objetivoInicializado = true;
    if (parecer.dezembro.excessoEntregas > 0) objetivo = 'fechar_dezembro';
    else if (pessoasAcimaLimite > 0) objetivo = 'equilibrar_carga';
    else if (Object.values(dossie.itens).some((i) => i.bloqueioExterno && i.onda !== 'espera')) objetivo = 'isolar_bloqueios';
    else objetivo = 'datas_uteis';
  });

  const planoObjetivo = $derived(dossie && objetivo ? planejarReorganizacao(dossie, objetivo) : undefined);
  const plano = $derived(resultadoDiretrizes?.plano ?? planoObjetivo);
  const diretrizesPessoa = $derived(dossie ? gerarDiretrizesPorPessoa(dossie) : []);
  const metodologia = $derived(dossie && parecer ? explicarMetodologia(parecer, dossie.parametros) : []);
  const temPlanoReorg = $derived((plano?.linhas.length ?? 0) > 0);
  const passoReorg = $derived(pilhaSimulacoes.find((p) => p.id === passoReorgId));

  const contagensPlano = $derived.by(() =>
  {
    if (!plano) return [];
    return [
      { rotulo: 'mudam de mês', n: plano.mudamDeMes },
      { rotulo: 'ganham data real', n: plano.ganhamData },
      { rotulo: 'trocam de dono', n: plano.trocamDono },
      { rotulo: 'vão para espera', n: plano.vaoParaEspera },
      { rotulo: 'pausadas', n: plano.pausadas },
    ].filter((c) => c.n > 0);
  });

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
    if (filtroQuadro === 'todas') return itensOrdenados;
    if (filtroQuadro === 'conflitos')
    {
      return itensOrdenados.filter(
        (i) => codigosEmConflitoSet.has(i.codigo) || Boolean(i.anomaliaData) || Boolean(i.vazamentoP2),
      );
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
    editandoCabecalho = !editandoCabecalho;
  }

  function registrarPasso(passo: Omit<PassoSimulacao, 'id'>): string | undefined
  {
    if (Object.keys(passo.backup).length === 0) return undefined;
    const id = `${Date.now()}-${pilhaSimulacoes.length}`;
    pilhaSimulacoes = [{ id, ...passo }, ...pilhaSimulacoes];
    return id;
  }

  function aplicarPlanoSeguro(): void
  {
    if (!parecer || parecer.recomendacoes.length === 0) return;
    const backup = storeDossie.aplicarLoteItensDossie(
      parecer.recomendacoes.flatMap((r) => r.mutacoes),
      'Plano seguro aplicado pelo agente',
    );
    if (registrarPasso({ rotulo: 'Plano seguro do agente aplicado', backup })) avisoTopo = undefined;
  }

  function aplicarReorganizacao(): void
  {
    if (!plano || plano.mutacoes.length === 0 || !dossie) return;
    const porDiretriz = Boolean(resultadoDiretrizes);
    const rotulo = porDiretriz
      ? 'diretrizes da supervisão'
      : (OBJETIVOS_REORGANIZACAO.find((o) => o.id === objetivo)?.rotulo ?? 'Reorganização');
    const backup = storeDossie.aplicarLoteItensDossie(plano.mutacoes, `Reorganização aplicada: ${rotulo}`);
    passoReorgId = registrarPasso({ rotulo: `Reorganização: ${rotulo}`, backup });
    diretrizesAplicadasNoPasso = porDiretriz && Boolean(passoReorgId);
    if (diretrizesAplicadasNoPasso)
    {
      const texto = dossie.narrativaExecutiva.diretrizesSupervisao?.trim() ?? '';
      const registro = `${formatarDataBrDossie(new Date().toISOString().slice(0, 10))}: ${texto}`;
      storeDossie.atualizarNarrativaDossie({
        diretrizesAplicadas: [...(dossie.narrativaExecutiva.diretrizesAplicadas ?? []), registro],
      });
    }
    resultadoDiretrizes = undefined;
  }

  function desfazerReorganizacao(): void
  {
    const alvo = passoReorg;
    if (!alvo || !dossie) return;
    storeDossie.restaurarBackupItensDossie(alvo.backup, `Desfeita: ${alvo.rotulo}`);
    pilhaSimulacoes = pilhaSimulacoes.filter((p) => p.id !== alvo.id);
    passoReorgId = undefined;
    if (diretrizesAplicadasNoPasso)
    {
      storeDossie.atualizarNarrativaDossie({
        diretrizesAplicadas: (dossie.narrativaExecutiva.diretrizesAplicadas ?? []).slice(0, -1),
      });
      diretrizesAplicadasNoPasso = false;
    }
  }

  function interpretarESimular(): void
  {
    const texto = dossie?.narrativaExecutiva.diretrizesSupervisao?.trim();
    if (!dossie || !texto) return;
    objetivo = undefined;
    resultadoDiretrizes = interpretarDiretrizes(texto, dossie);
  }

  function escolherObjetivo(id: ObjetivoReorganizacao): void
  {
    resultadoDiretrizes = undefined;
    objetivo = id;
  }

  function aplicarAnotacoes(resultado: ResultadoAnotacoes, texto: string): void
  {
    if (!dossie) return;
    const mutacoes = resultado.movimentos
      .filter((m) => dossie.itens[m.codigo] && Object.keys(m.mudancas).length)
      .map((m) => ({ codigo: m.codigo, mudancas: m.mudancas }));
    const backup = storeDossie.aplicarLoteItensDossie(mutacoes, 'Anotações da gestão aplicadas');
    passoAnotacoesId = registrarPasso({ rotulo: 'Anotações da gestão', backup });
    if (!passoAnotacoesId) return;
    storeDossie.atualizarNarrativaDossie({
      anotacoesAplicadas: {
        aplicadaEm: new Date().toISOString().slice(0, 10),
        texto,
        movidos: mutacoes.map((m) => m.codigo),
        alertas: resultado.alertas.map((a) => ({ tipo: a.tipo, codigos: [...a.codigos], texto: a.texto })),
      },
    });
  }

  function desfazerAnotacoes(): void
  {
    const alvo = pilhaSimulacoes.find((p) => p.id === passoAnotacoesId);
    if (alvo) storeDossie.restaurarBackupItensDossie(alvo.backup, 'Desfeitas: anotações da gestão');
    pilhaSimulacoes = pilhaSimulacoes.filter((p) => p.id !== passoAnotacoesId);
    passoAnotacoesId = undefined;
    storeDossie.atualizarNarrativaDossie({ anotacoesAplicadas: undefined });
  }

  function adicionarDependencia(item: ItemDossie, codigo: string): void
  {
    if (!dossie || !codigo) return;
    if (criaCicloDependencia(dossie.itens, item.codigo, codigo))
    {
      avisoTopo = `${codigo} já depende de ${item.codigo}: a ligação fecharia um ciclo.`;
      return;
    }
    simularMudancaIndividual(item.codigo, { dependeDe: [...(item.dependeDe ?? []), codigo] }, `${item.codigo} depende de ${codigo}`);
  }

  function removerDependencia(item: ItemDossie, codigo: string): void
  {
    simularMudancaIndividual(
      item.codigo,
      { dependeDe: (item.dependeDe ?? []).filter((c) => c !== codigo) },
      `${item.codigo} não depende mais de ${codigo}`,
    );
  }
  function desfazerUltimaAcao(): void
  {
    const topo = pilhaSimulacoes[0];
    if (!topo) return;
    if (topo.id === passoReorgId)
    {
      desfazerReorganizacao();
      return;
    }
    if (topo.id === passoAnotacoesId)
    {
      desfazerAnotacoes();
      return;
    }
    storeDossie.restaurarBackupItensDossie(topo.backup, `Desfeita: ${topo.rotulo}`);
    pilhaSimulacoes = pilhaSimulacoes.slice(1);
  }

  function simularMudancaIndividual(
    codigo: string,
    mudancas: MudancasItemDossie,
    resumoAcao: string,
  ): void
  {
    const backup = storeDossie.aplicarLoteItensDossie([{ codigo, mudancas }], resumoAcao);
    if (Object.keys(backup).length > 0)
    {
      registrarPasso({ rotulo: resumoAcao, backup });
    }
  }

  function moverBlocoParaJaneiro(item: ItemDossie): void
  {
    simularMudancaIndividual(
      item.codigo,
      {
        onda: 'janeiro',
        notaDecisao: 'Movida para janeiro na mesa de equilíbrio.',
      },
      `${item.codigo} movida para janeiro`,
    );
  }

  function pausarBloco(item: ItemDossie): void
  {
    simularMudancaIndividual(
      item.codigo,
      {
        onda: 'pausado_p2',
        notaDecisao: 'Pausada no plano até concluir as prioridades de dezembro.',
      },
      `${item.codigo} pausada até fechar dezembro`,
    );
  }

  function trocarResponsavelBloco(item: ItemDossie, novoResponsavel: string): void
  {
    simularMudancaIndividual(
      item.codigo,
      {
        responsavel: novoResponsavel,
        notaDecisao: `Transferida para ${novoResponsavel} na mesa de capacidade.`,
      },
      `${item.codigo} passada para ${novoResponsavel.split(' ')[0]}`,
    );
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
      const ondas = resumo.contagemPorOnda;
      const dezTotal = (ondas?.dezembro ?? 0) + (ondas?.estabilizacao ?? 0);
      const janTotal = ondas?.janeiro ?? 0;
      avisoTopo = `CSV importado (${arquivo.name}): ${resumo.abertosImportados} demandas abertas (${fmt(resumo.horasTotaisAtivas ?? 0)}h · Dez: ${dezTotal}, Jan: ${janTotal}).`;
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
        profundidade: 'completa',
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
    <!-- Topo discreto de navegacao e utilitarios (no maximo 1 botao primary em toda a tela) -->
    <header class="topo-documento">
      <div class="identificacao-doc">
        <div class="trilha-doc sem-impressao">
          <a class="link-voltar" href="/dossie">Dossiês</a>
          <span class="separador">/</span>
          <span class="mono-versao">{dossie.versaoAtual}</span>
          <span class="separador">·</span>
          <span class="texto-meta">
            {dossie.projeto} · {dossie.periodo} · Ref. {formatarDataBrDossie(dossie.dataReferencia)} · {ROTULOS_REGIME_CALENDARIO[dossie.parametros.regime]}
          </span>
        </div>

        {#if editandoCabecalho}
          <input
            class="input-titulo"
            type="text"
            aria-label="Título do dossiê"
            value={dossie.titulo}
            onfocus={() => storeDossie.marcarCampoEmFoco('titulo')}
            onblur={() =>
            {
              storeDossie.liberarCampoEmFoco('titulo');
              editandoCabecalho = false;
            }}
            oninput={(e) => storeDossie.atualizarTituloDossie((e.currentTarget as HTMLInputElement).value)}
          />
        {:else}
          <h1 class="titulo-doc">{dossie.titulo}</h1>
        {/if}
      </div>

      <div class="acoes-utilitarias sem-impressao">
        <input
          bind:this={inputCsv}
          class="input-oculto"
          type="file"
          accept=".csv,.txt"
          onchange={aoImportarCsv}
        />

        <Button size="compact" variant="ghost" onclick={() => (gavetaAuditoria = true)}>
          Auditoria matemática
        </Button>
        <div class="menu-acoes">
          <button
            type="button"
            class="btn-mais"
            aria-haspopup="menu"
            aria-expanded={menuAcoesAberto}
            onclick={() => (menuAcoesAberto = !menuAcoesAberto)}
          >
            Mais ações
          </button>
          {#if menuAcoesAberto}
            <div class="painel-acoes" role="menu">
              <button type="button" role="menuitem" class="item-menu" onclick={() => { calibragemAberta = !calibragemAberta; menuAcoesAberto = false; }}>
                {calibragemAberta ? 'Fechar parâmetros' : 'Parâmetros'}
              </button>
              <button type="button" role="menuitem" class="item-menu" onclick={() => { inputCsv?.click(); menuAcoesAberto = false; }}>
                Importar CSV
              </button>
              <button type="button" role="menuitem" class="item-menu" onclick={() => { gavetaRevisoes = true; menuAcoesAberto = false; }}>
                Revisões ({storeDossie.estado.revisoes.length})
              </button>
              <button type="button" role="menuitem" class="item-menu" onclick={() => { gavetaCongelar = true; menuAcoesAberto = false; }}>
                Congelar revisão
              </button>
            </div>
          {/if}
        </div>
        <Button size="compact" variant="secondary" loading={exportandoPdf} onclick={exportarPdf}>
          Exportar PDF
        </Button>
      </div>
    </header>

    {#if storeDossie.estado.erro}
      <p class="mensagem-erro sem-impressao" role="alert">{storeDossie.estado.erro}</p>
    {/if}

    <!-- 1. Faixa de Realidade no topo (1 linha limpa + botao unico Aplicar plano seguro + Desfazer) -->
    <section class="faixa-realidade" aria-label="Estado atual da janela de entregas">
      <div class="metricas-realidade">
        <span
          class="sinal-chance"
          class:seguro={parecer.nivelSeguranca === 'seguro'}
          class:atencao={parecer.nivelSeguranca === 'atencao'}
          class:risco={parecer.nivelSeguranca === 'risco_alto'}
        >
          <span class="ponto-sinal"></span>
          <strong>{parecer.dezembro.chanceCumprimentoPct}% de chance</strong>
        </span>

        <span class="divisor-vertical" aria-hidden="true"></span>

        <span class="item-realidade">
          <strong>{parecer.dezembro.entregasPlanejadas} de {parecer.dezembro.limiteSeguroEntregas}</strong> entregas seguras em dezembro ({parecer.dezembro.diasUteis} dias úteis)
        </span>

        <span class="divisor-vertical" aria-hidden="true"></span>

        <span class="item-realidade">
          {#if pessoasAcimaLimite > 0}
            <strong class="texto-risco">
              {pessoasAcimaLimite} {pessoasAcimaLimite === 1 ? 'pessoa acima do limite' : 'pessoas acima do limite'}
            </strong>
          {:else}
            <strong class="texto-ok">Equipe dentro do limite</strong>
          {/if}
        </span>
      </div>

      <div class="acoes-realidade sem-impressao">
        {#if pilhaSimulacoes.length > 0}
          <Button size="compact" variant="secondary" onclick={desfazerUltimaAcao}>
            Desfazer ({pilhaSimulacoes.length})
          </Button>
        {/if}

        {#if temPlanoSeguroPendente}
          <Button size="compact" variant="secondary" onclick={aplicarPlanoSeguro}>
            Aplicar plano seguro
          </Button>
        {/if}
      </div>

      {#if avisoTopo}
        <p class="linha-aviso sem-impressao" role="status">
          <span>{avisoTopo}</span>
          <button type="button" class="link-discreto" onclick={() => (avisoTopo = undefined)}>Fechar</button>
        </p>
      {/if}
    </section>

    {#if calibragemAberta}
      <ParametrosDossie
        parametros={dossie.parametros}
        aoMudar={(parcial) => storeDossie.atualizarParametrosSimulacao(parcial)}
      />
    {/if}

    <!-- 2 e 3. Mesa Central em 2 colunas acopladas por filete: Regua de Blocos por Pessoa + Agente Consultor -->
    <section class="mesa-decisao" class:ampla={visao !== 'capacidade'} aria-label="Mesa de carga da equipe e decisões do agente">
      <div class="coluna-blocos">
        <div class="seletor-visao sem-impressao">
          <SegmentedControl label="Visão do cronograma" options={VISOES} bind:value={visao} />
        </div>
        {#if visao === 'capacidade'}
          <ReguaCargaBlocos
            itens={itensOrdenados}
            equipe={parecer.equipe}
            parametros={dossie.parametros}
            aoMoverJaneiro={moverBlocoParaJaneiro}
            aoPausar={pausarBloco}
            aoTrocarResponsavel={trocarResponsavelBloco}
          />
        {:else}
          <div class="visao-cena">
            {#each cenasVisao as cena (cena.id)}
              <CenaSvg {cena} />
            {/each}
          </div>
        {/if}
      </div>

      <aside class="coluna-agente" aria-label="Agente reorganizador do cronograma">
        <header class="topo-agente">
          <h2 class="titulo-agente">Reorganizar cronograma</h2>
          <span class="sub-agente">
            Janeiro: {parecer.janeiro.entregasPlanejadas} de {parecer.janeiro.limiteSeguroEntregas} vagas seguras
          </span>
        </header>

        <div class="sem-impressao">
          <SegmentedControl label="Modo do agente" options={MODOS_AGENTE} bind:value={modoAgente} />
        </div>

        {#if modoAgente === 'anotacoes'}
          <PainelAnotacoesGestao
            {dossie}
            aplicada={Boolean(passoAnotacoesId)}
            aoAplicar={aplicarAnotacoes}
            aoDesfazer={desfazerAnotacoes}
          />
        {:else}
        <div class="chips-objetivo sem-impressao" role="group" aria-label="Objetivo da reorganização">
          {#each OBJETIVOS_REORGANIZACAO as obj (obj.id)}
            <button
              type="button"
              class="chip-objetivo"
              aria-pressed={objetivo === obj.id}
              onclick={() => escolherObjetivo(obj.id)}
            >
              {obj.rotulo}
            </button>
          {/each}
        </div>

        <div class="campo-diretrizes sem-impressao">
          <label class="rotulo-diretrizes" for="diretrizes-supervisao">Diretrizes da supervisão (reorganizar por comentário)</label>
          <textarea
            id="diretrizes-supervisao"
            class="textarea-combinados"
            rows="3"
            placeholder="Ex.: manter DEV-343 e DEV-045 em dezembro, tirar faturamento do Rodrigo, passar tarefas simples pro Douglas e jogar o resto pra janeiro"
            value={dossie.narrativaExecutiva.diretrizesSupervisao ?? ''}
            onfocus={() => storeDossie.marcarCampoEmFoco('narrativa.diretrizesSupervisao')}
            onblur={() => storeDossie.liberarCampoEmFoco('narrativa.diretrizesSupervisao')}
            oninput={(e) =>
              storeDossie.atualizarNarrativaDossie({
                diretrizesSupervisao: (e.currentTarget as HTMLTextAreaElement).value,
              })}
          ></textarea>
          <div>
            <Button
              size="compact"
              variant="secondary"
              disabled={!dossie.narrativaExecutiva.diretrizesSupervisao?.trim()}
              onclick={interpretarESimular}
            >
              Interpretar e simular
            </Button>
          </div>
        </div>

        {#if resultadoDiretrizes}
          <div class="leitura-diretrizes">
            <ul class="lista-leitura">
              {#each resultadoDiretrizes.diretrizes as d, idx (idx)}
                <li class:nao-entendida={d.acao === 'nao_entendida'}>{descreverDiretriz(d)}</li>
              {/each}
            </ul>
            {#if resultadoDiretrizes.avisos.length}
              <ul class="lista-avisos">
                {#each resultadoDiretrizes.avisos as aviso (aviso)}
                  <li>{aviso}</li>
                {/each}
              </ul>
            {/if}
          </div>
        {/if}

        {#if passoReorg}
          <div class="linha-aplicada sem-impressao" role="status">
            <span>{passoReorg.rotulo} aplicada.</span>
            <button type="button" class="btn-desfazer-item" onclick={desfazerReorganizacao}>Desfazer</button>
          </div>
        {/if}

        {#if !plano}
          <p class="dica-agente">Escolha um objetivo ou escreva diretrizes para ver o plano completo antes de aplicar.</p>
        {:else if !temPlanoReorg}
          <p class="estado-equilibrado">Nada a mudar com o cronograma atual.</p>
        {:else}
          <div class="previa-plano">
            <p class="linha-numeros">
              <span>Chance de dezembro <strong>{plano.chanceDezembroAntesPct}% -> {plano.chanceDezembroDepoisPct}%</strong></span>
              <span>Entregas em dezembro <strong>{plano.entregasDezembroAntes} -> {plano.entregasDezembroDepois}</strong></span>
              <span>Espera média <strong>{fmt(plano.esperaAntesDias)}d -> {fmt(plano.esperaDepoisDias)}d</strong></span>
            </p>
            {#if contagensPlano.length}
              <p class="linha-contagens">
                {contagensPlano.map((c) => `${c.n} ${c.rotulo}`).join(' · ')}
              </p>
            {/if}

            <ul class="lista-carga">
              {#each plano.carga as p (p.nome)}
                <li class:muda={p.horasAntes !== p.horasDepois}>
                  <span>{p.nome.split(' ')[0]}</span>
                  <span class="mono">
                    {fmt(p.horasAntes)}h -> {fmt(p.horasDepois)}h de {fmt(p.capacidadeHoras)}h
                  </span>
                  <span
                    class="mono"
                    class:texto-risco={p.usoDepoisPct > 105}
                    class:texto-ok={p.usoDepoisPct <= 100}
                  >{p.usoDepoisPct}%</span>
                </li>
              {/each}
            </ul>

            <ul class="lista-mudancas">
              {#each plano.linhas as linha (linha.codigo)}
                <li>
                  <span class="mono">{linha.codigo}</span>
                  <span class="titulo-mudanca">{linha.titulo}</span>
                  <span class="mono antes-depois">{linha.antes} -> <strong>{linha.depois}</strong></span>
                  {#if linha.motivo}
                    <span class="motivo-mudanca">Por: {linha.motivo}</span>
                  {/if}
                </li>
              {/each}
            </ul>

            <div class="sem-impressao">
              <Button variant="primary" size="compact" onclick={aplicarReorganizacao}>
                Aplicar reorganização
              </Button>
            </div>
          </div>
        {/if}
        {/if}

        <div class="rodape-combinados">
          {#if combinadosAberto || dossie.narrativaExecutiva.observacoesGestao?.trim()}
            <label class="campo-combinados">
              <span>Combinado da reunião</span>
              <textarea
                class="textarea-combinados"
                rows="2"
                placeholder="Anote acordos fechados com a diretoria antes de congelar..."
                value={dossie.narrativaExecutiva.observacoesGestao ?? ''}
                onfocus={() => storeDossie.marcarCampoEmFoco('narrativa.observacoesGestao')}
                onblur={() => storeDossie.liberarCampoEmFoco('narrativa.observacoesGestao')}
                oninput={(e) =>
                  storeDossie.atualizarNarrativaDossie({
                    observacoesGestao: (e.currentTarget as HTMLTextAreaElement).value,
                  })}
              ></textarea>
            </label>
          {:else}
            <button
              type="button"
              class="link-discreto sem-impressao"
              onclick={() => (combinadosAberto = true)}
            >
              + Anotar combinado da reunião
            </button>
          {/if}
        </div>
      </aside>
    </section>

    <!-- 4. Detalhes sob demanda fechados por padrao (Gantt + Graficos + Tabela filtravel) -->
    <div class="rodape-detalhes sem-impressao">
      <details class="gaveta-detalhe">
        <summary class="resumo-gaveta">
          <span>Cronograma por data e gráficos comparativos</span>
          <span class="meta-gaveta">
            {itensOrdenados.length} demandas · Dez: {parecer.dezembro.entregasPlanejadas} · Jan: {parecer.janeiro.entregasPlanejadas} · Espera: {parecer.itensEmEspera.length}
          </span>
        </summary>
        <div class="corpo-gaveta">
          <GraficosExecutivos {parecer} />
          <GanttOndas
            itens={itensOrdenados}
            equipe={dossie.equipe}
            parametros={dossie.parametros}
            dataReferencia={dossie.dataReferencia}
            aoSimularMudancaItem={(codigo, mudancas, resumoAcao) =>
              simularMudancaIndividual(codigo, mudancas, resumoAcao)}
          />
        </div>
      </details>

      <details class="gaveta-detalhe">
        <summary class="resumo-gaveta">
          <span>Diretrizes de direcionamento por pessoa</span>
          <span class="meta-gaveta">Nível da entrega, complexidade e condução</span>
        </summary>
        <div class="corpo-gaveta">
          {#each diretrizesPessoa as d (d.nome)}
            <article class="bloco-pessoa">
              <header class="topo-pessoa">
                <strong>{d.nome}</strong>
                <span class="mono" class:texto-risco={d.percentualUso > 105}>
                  {fmt(d.horasProjetadas)}h de {fmt(d.capacidadeHoras)}h ({d.percentualUso}%) · {d.rotuloStatus}
                </span>
              </header>
              <p class="meta-linha">
                {d.totalEntregas} entregas · {NIVEIS_ENTREGA.map((n) => `${ROTULOS_NIVEL_ENTREGA[n]}: ${d.porNivel[n]}`).join(' · ')}
                · Complexidade {COMPLEXIDADES.map((c) => `${ROTULOS_COMPLEXIDADE[c].toLowerCase()} ${d.porComplexidade[c]}`).join(', ')}
              </p>
              <p class="texto-diretriz">{d.diretriz}</p>
            </article>
          {/each}
          {#if dossie.narrativaExecutiva.diretrizesAplicadas?.length}
            <div class="bloco-pessoa">
              <strong>Diretrizes da supervisão aplicadas</strong>
              <ul class="lista-leitura">
                {#each dossie.narrativaExecutiva.diretrizesAplicadas as registro, idx (idx)}
                  <li>{registro}</li>
                {/each}
              </ul>
            </div>
          {/if}
        </div>
      </details>

      <details class="gaveta-detalhe">
        <summary class="resumo-gaveta">
          <span>Por que essas contas funcionam</span>
          <span class="meta-gaveta">Lei de Little e probabilidade de entrega</span>
        </summary>
        <div class="corpo-gaveta">
          {#each metodologia as m (m.titulo)}
            <article class="bloco-pessoa">
              <strong>{m.titulo}</strong>
              <p class="formula mono">{m.formula}</p>
              <p class="texto-diretriz">{m.conta}</p>
              <p class="meta-explica">{m.porque}</p>
            </article>
          {/each}
        </div>
      </details>

      <details class="gaveta-detalhe">
        <summary class="resumo-gaveta">
          <span>Tabela completa e filtros de demandas</span>
          <span class="meta-gaveta">
            {codigosEmConflitoSet.size} com alerta · {parecer.itensSemResponsavel.length} sem responsável
          </span>
        </summary>
        <div class="corpo-gaveta">
          <div class="barra-filtros" role="group" aria-label="Filtrar demandas">
            <button
              type="button"
              class="filtro-btn"
              class:ativo={filtroQuadro === 'todas'}
              onclick={() => (filtroQuadro = 'todas')}
            >
              Todas ({itensOrdenados.length})
            </button>
            <button
              type="button"
              class="filtro-btn"
              class:ativo={filtroQuadro === 'conflitos'}
              onclick={() => (filtroQuadro = 'conflitos')}
            >
              Com alerta ({codigosEmConflitoSet.size})
            </button>
            <button
              type="button"
              class="filtro-btn"
              class:ativo={filtroQuadro === 'dezembro'}
              onclick={() => (filtroQuadro = 'dezembro')}
            >
              Dezembro ({parecer.dezembro.entregasPlanejadas})
            </button>
            <button
              type="button"
              class="filtro-btn"
              class:ativo={filtroQuadro === 'janeiro'}
              onclick={() => (filtroQuadro = 'janeiro')}
            >
              Janeiro ({parecer.janeiro.entregasPlanejadas})
            </button>
            <button
              type="button"
              class="filtro-btn"
              class:ativo={filtroQuadro === 'espera_futuras'}
              onclick={() => (filtroQuadro = 'espera_futuras')}
            >
              Espera e pausadas ({itensPorOnda.espera.length + itensPorOnda.pausado_p2.length})
            </button>
            {#each parecer.equipe as pessoa (pessoa.id)}
              <button
                type="button"
                class="filtro-btn"
                class:ativo={filtroQuadro === `pessoa:${pessoa.nome}`}
                onclick={() => (filtroQuadro = `pessoa:${pessoa.nome}`)}
              >
                {pessoa.nome.split(' ')[0]} ({fmt(pessoa.horasProjetadasAtivas)}h)
              </button>
            {/each}
            {#if parecer.itensSemResponsavel.length > 0}
              <button
                type="button"
                class="filtro-btn"
                class:ativo={filtroQuadro === 'sem_dono'}
                onclick={() => (filtroQuadro = 'sem_dono')}
              >
                Sem dono ({parecer.itensSemResponsavel.length})
              </button>
            {/if}
          </div>

          <div class="tabela-scroll">
            <table class="tabela-executiva">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Demanda</th>
                  <th>Faixa</th>
                  <th>Prioridade</th>
                  <th>Nível e complexidade</th>
                  <th>Responsável</th>
                  <th>Horas nom.</th>
                  <th>Prazo</th>
                  <th>Depende de</th>
                  <th>Observação</th>
                </tr>
              </thead>
              <tbody>
                {#each itensFiltrados as item (item.codigo)}
                  <tr class:linha-alerta={codigosEmConflitoSet.has(item.codigo)}>
                    <td class="cel-mono">
                      <div>{item.codigo}</div>
                      {#if item.referenciaSst}
                        <div class="meta-linha">{item.referenciaSst}</div>
                      {/if}
                    </td>
                    <td>
                      <div class="titulo-demanda">{item.titulo}</div>
                      <div class="meta-linha">{item.modulo} · {item.statusOriginal}</div>
                    </td>
                    <td>
                      <select
                        class="controle-tabela"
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
                    </td>
                    <td class="cel-mono">{ROTULOS_PRIORIDADE[classificarPrioridade(item)]}</td>
                    <td>
                      <div class="pilha-controles">
                        <select
                          class="controle-tabela"
                          aria-label={`Nível da entrega de ${item.codigo}`}
                          value={item.nivelEntregaManual ?? ''}
                          onchange={(e) =>
                          {
                            const valor = (e.currentTarget as HTMLSelectElement).value as NivelEntrega | '';
                            simularMudancaIndividual(
                              item.codigo,
                              { nivelEntregaManual: valor || undefined },
                              `Nível de ${item.codigo}: ${valor ? ROTULOS_NIVEL_ENTREGA[valor] : 'automático'}`,
                            );
                          }}
                        >
                          <option value="">Auto: {ROTULOS_NIVEL_ENTREGA[classificarNivelEntrega({ ...item, nivelEntregaManual: undefined })]}</option>
                          {#each NIVEIS_ENTREGA as nivel (nivel)}
                            <option value={nivel}>{ROTULOS_NIVEL_ENTREGA[nivel]}</option>
                          {/each}
                        </select>
                        <select
                          class="controle-tabela"
                          aria-label={`Complexidade de ${item.codigo}`}
                          value={item.complexidadeManual ?? ''}
                          onchange={(e) =>
                          {
                            const valor = (e.currentTarget as HTMLSelectElement).value as NivelComplexidade | '';
                            simularMudancaIndividual(
                              item.codigo,
                              { complexidadeManual: valor || undefined },
                              `Complexidade de ${item.codigo}: ${valor ? ROTULOS_COMPLEXIDADE[valor] : 'automática'}`,
                            );
                          }}
                        >
                          <option value="">Auto: {ROTULOS_COMPLEXIDADE[classificarComplexidade({ ...item, complexidadeManual: undefined })]}</option>
                          {#each COMPLEXIDADES as nivel (nivel)}
                            <option value={nivel}>{ROTULOS_COMPLEXIDADE[nivel]}</option>
                          {/each}
                        </select>
                      </div>
                    </td>
                    <td>
                      <select
                        class="controle-tabela"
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
                    </td>
                    <td class="cel-mono">
                      <input
                        class="controle-tabela controle-horas"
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
                    </td>
                    <td class="cel-mono">
                      <input
                        class="controle-tabela"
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
                    </td>
                    <td>
                      <div class="pilha-controles">
                        {#each item.dependeDe ?? [] as dep (dep)}
                          <button
                            type="button"
                            class="chip-dependencia"
                            aria-label={`Remover dependência de ${dep}`}
                            onclick={() => removerDependencia(item, dep)}
                          >
                            <span class="cel-mono">{dep}</span>
                            <Icon name="close" />
                          </button>
                        {/each}
                        <select
                          class="controle-tabela"
                          aria-label={`Adicionar dependência a ${item.codigo}`}
                          value=""
                          onchange={(e) =>
                          {
                            const alvo = e.currentTarget as HTMLSelectElement;
                            adicionarDependencia(item, alvo.value);
                            alvo.value = '';
                          }}
                        >
                          <option value="">+ depende de</option>
                          {#each itensOrdenados.filter((o) => o.codigo !== item.codigo && !(item.dependeDe ?? []).includes(o.codigo)) as outro (outro.codigo)}
                            {@const ciclo = criaCicloDependencia(dossie.itens, item.codigo, outro.codigo)}
                            <option value={outro.codigo} disabled={ciclo}>{outro.codigo}{ciclo ? ' (fecharia ciclo)' : ''}</option>
                          {/each}
                        </select>
                      </div>
                    </td>
                    <td>
                      {#if item.anomaliaData}
                        <span class="texto-risco">{item.anomaliaData}</span>
                      {:else if item.bloqueioExterno}
                        <span class="texto-aviso">{item.bloqueioExterno}</span>
                      {:else}
                        <span class="meta-linha">{item.notaDecisao || 'Sem pendência'}</span>
                      {/if}
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        </div>
      </details>
    </div>
  {/if}
</main>

<SideDrawer bind:open={gavetaAuditoria} title="Auditoria matemática">
  {#if dossie}
    <AuditoriaMatematica {dossie} />
  {/if}
</SideDrawer>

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

<!-- Gaveta de historico de revisoes -->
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
    gap: var(--space-12);
  }

  .topo-documento
  {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-end;
    gap: var(--space-12);
    padding-bottom: var(--space-8);
    border-bottom: 1px solid var(--color-line);
  }

  .identificacao-doc
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 0;
  }

  .trilha-doc
  {
    display: flex;
    flex-wrap: wrap;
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

  .mono-versao
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    font-weight: 600;
    color: var(--color-ink);
  }

  .texto-meta
  {
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
  }

  .titulo-doc
  {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--font-size-lg);
    font-weight: 600;
    color: var(--color-ink);
  }

  .input-titulo
  {
    font-family: var(--font-display);
    font-size: var(--font-size-lg);
    font-weight: 600;
    color: var(--color-ink);
    background: var(--color-field);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    padding: var(--space-4) var(--space-8);
  }

  .input-titulo:focus-visible
  {
    outline: none;
    box-shadow: var(--shadow-focus);
  }

  .acoes-utilitarias
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-4);
  }

  .input-oculto
  {
    display: none;
  }

  .linha-aviso
  {
    flex-basis: 100%;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-12);
    margin: 0;
    padding-top: var(--space-8);
    border-top: 1px solid var(--color-line);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-muted);
  }

  .seletor-visao
  {
    margin-bottom: var(--space-12);
  }

  .visao-cena
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-16);
    overflow-x: auto;
  }

  .mesa-decisao.ampla
  {
    grid-template-columns: 1fr;
  }

  .mesa-decisao.ampla .coluna-blocos
  {
    border-right: 0;
    border-bottom: 1px solid var(--color-line);
  }

  .chip-dependencia
  {
    display: inline-flex;
    align-items: center;
    gap: var(--space-4);
    width: fit-content;
    padding: 0 var(--space-4);
    background: none;
    color: var(--color-ink);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    cursor: pointer;
  }

  .chip-dependencia:hover
  {
    background: var(--color-hover);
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

  /* 1. Faixa de Realidade: 1 linha compacta */
  .faixa-realidade
  {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-12);
    padding: var(--space-8) var(--space-16);
    background: var(--color-surface);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-panel);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    font-variant-numeric: tabular-nums;
  }

  .metricas-realidade
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-12);
  }

  .sinal-chance
  {
    display: inline-flex;
    align-items: center;
    gap: var(--space-8);
    font-family: var(--font-mono);
    font-size: var(--font-size-sm);
    color: var(--color-ink);
  }

  .ponto-sinal
  {
    width: 8px;
    height: 8px;
    border-radius: var(--radius-xs);
    background: var(--color-muted);
  }

  .sinal-chance.seguro { color: var(--color-ok); }
  .sinal-chance.seguro .ponto-sinal { background: var(--color-ok); }
  .sinal-chance.atencao { color: var(--color-warn); }
  .sinal-chance.atencao .ponto-sinal { background: var(--color-warn); }
  .sinal-chance.risco { color: var(--color-danger); }
  .sinal-chance.risco .ponto-sinal { background: var(--color-danger); }

  .divisor-vertical
  {
    width: 1px;
    height: 14px;
    background: var(--color-line-strong);
  }

  .item-realidade
  {
    color: var(--color-muted);
  }

  .item-realidade strong
  {
    color: var(--color-ink);
  }

  .item-realidade strong.texto-risco,
  .texto-risco
  {
    color: var(--color-danger);
    font-weight: 600;
  }

  .item-realidade strong.texto-ok
  {
    color: var(--color-ok);
  }

  .texto-aviso
  {
    color: var(--color-warn);
  }

  .acoes-realidade
  {
    display: inline-flex;
    align-items: center;
    gap: var(--space-8);
  }

  /* 2 e 3. Mesa central em 2 colunas sem cartoes empilhados */
  .mesa-decisao
  {
    display: grid;
    grid-template-columns: 1.25fr 0.95fr;
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-panel);
    overflow: hidden;
  }

  .coluna-blocos
  {
    padding: var(--space-16);
    border-right: 1px solid var(--color-line);
    min-width: 0;
  }

  .coluna-agente
  {
    padding: var(--space-16);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: var(--space-16);
    min-width: 0;
  }

  .topo-agente
  {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--space-8);
    flex-wrap: wrap;
    padding-bottom: var(--space-8);
    border-bottom: 1px solid var(--color-line);
  }

  .titulo-agente
  {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    font-weight: 600;
    color: var(--color-ink);
  }

  .sub-agente
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
  }

  .estado-equilibrado
  {
    margin: 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    line-height: 1.45;
    color: var(--color-ok);
  }

  .chips-objetivo
  {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
  }

  .chip-objetivo
  {
    min-height: var(--space-32);
    padding: var(--space-4) var(--space-8);
    background: var(--color-field);
    color: var(--color-muted);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    text-align: left;
    cursor: pointer;
  }

  .chip-objetivo:hover
  {
    color: var(--color-ink);
    background: var(--color-hover);
  }

  .chip-objetivo[aria-pressed='true']
  {
    color: var(--color-ink);
    border-color: var(--color-accent);
    background: var(--marca-suave);
    font-weight: 600;
  }

  .chip-objetivo:focus-visible,
  .item-menu:focus-visible,
  .btn-mais:focus-visible
  {
    outline: none;
    box-shadow: var(--shadow-focus);
  }

  .dica-agente
  {
    margin: 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-muted);
  }

  .linha-aplicada
  {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-8);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-ok);
  }

  .previa-plano
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-12);
    flex: 1 1 auto;
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-ink);
  }

  .linha-numeros
  {
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4) var(--space-16);
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
  }

  .linha-numeros strong
  {
    color: var(--color-ink);
    font-family: var(--font-mono);
  }

  .linha-contagens
  {
    margin: 0;
    color: var(--color-ink);
    font-weight: 600;
  }

  .lista-carga,
  .lista-mudancas
  {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
  }

  .lista-carga li
  {
    display: grid;
    grid-template-columns: 72px 1fr auto;
    gap: var(--space-8);
    padding: var(--space-4) 0;
    color: var(--color-muted);
  }

  .lista-carga li.muda
  {
    color: var(--color-ink);
  }

  .lista-mudancas
  {
    max-height: 260px;
    overflow-y: auto;
    border-top: 1px solid var(--color-line);
  }

  .lista-mudancas li
  {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0 var(--space-8);
    padding: var(--space-8) 0;
    border-bottom: 1px solid var(--color-line);
  }

  .titulo-mudanca
  {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .antes-depois
  {
    grid-column: 1 / -1;
    color: var(--color-muted);
  }

  .antes-depois strong
  {
    color: var(--color-ink);
  }

  .mono
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    font-variant-numeric: tabular-nums;
  }

  .texto-ok
  {
    color: var(--color-ok);
  }

  .campo-diretrizes
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .rotulo-diretrizes
  {
    font-family: var(--font-ui);
    font-size: var(--font-size-2xs);
    font-weight: 600;
    color: var(--color-muted);
  }

  .leitura-diretrizes
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
  }

  .lista-leitura,
  .lista-avisos
  {
    margin: 0;
    padding-left: var(--space-16);
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    color: var(--color-ink);
  }

  .lista-leitura .nao-entendida,
  .lista-avisos
  {
    color: var(--color-warn);
  }

  .motivo-mudanca
  {
    grid-column: 1 / -1;
    font-size: var(--font-size-2xs);
    color: var(--color-muted);
  }

  .bloco-pessoa
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    padding-bottom: var(--space-12);
    border-bottom: 1px solid var(--color-line);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-ink);
  }

  .bloco-pessoa:last-child
  {
    padding-bottom: 0;
    border-bottom: 0;
  }

  .topo-pessoa
  {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--space-8);
  }

  .texto-diretriz,
  .meta-explica,
  .formula
  {
    margin: 0;
    line-height: 1.45;
  }

  .meta-explica
  {
    color: var(--color-muted);
  }

  .formula
  {
    color: var(--color-accent);
  }

  .pilha-controles
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .menu-acoes
  {
    position: relative;
  }

  .btn-mais
  {
    height: var(--space-32);
    padding: 0 var(--space-8);
    background: transparent;
    color: var(--color-muted);
    border: 1px solid transparent;
    border-radius: var(--radius-control);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    font-weight: 600;
    cursor: pointer;
  }

  .btn-mais:hover,
  .btn-mais[aria-expanded='true']
  {
    color: var(--color-ink);
    background: var(--color-hover);
  }

  .painel-acoes
  {
    position: absolute;
    right: 0;
    top: calc(100% + var(--space-4));
    z-index: var(--z-overlay);
    min-width: 200px;
    display: flex;
    flex-direction: column;
    padding: var(--space-4);
    background: var(--color-surface);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
  }

  .item-menu
  {
    height: var(--space-32);
    padding: 0 var(--space-8);
    background: transparent;
    color: var(--color-ink);
    border: 0;
    border-radius: var(--radius-control);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    text-align: left;
    cursor: pointer;
  }

  .item-menu:hover
  {
    background: var(--color-hover);
  }

  .btn-desfazer-item
  {
    height: var(--space-32);
    padding: 0 var(--space-8);
    background: transparent;
    color: var(--color-muted);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }

  .btn-desfazer-item:hover
  {
    color: var(--color-ink);
    border-color: var(--color-line-strong);
    background: var(--color-hover);
  }

  .rodape-combinados
  {
    padding-top: var(--space-8);
    border-top: 1px solid var(--color-line);
  }

  .link-discreto
  {
    border: 0;
    background: transparent;
    padding: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    cursor: pointer;
  }

  .link-discreto:hover
  {
    color: var(--color-ink);
    text-decoration: underline;
  }

  .campo-combinados
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    font-family: var(--font-ui);
    font-size: var(--font-size-2xs);
    color: var(--color-muted);
  }

  .textarea-combinados
  {
    width: 100%;
    padding: var(--space-8);
    background: var(--color-field);
    color: var(--color-ink);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    resize: vertical;
  }

  .textarea-combinados:focus-visible
  {
    outline: none;
    box-shadow: var(--shadow-focus);
  }

  /* 4. Rodape sob demanda recolhido por padrao */
  .rodape-detalhes
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
  }

  .gaveta-detalhe
  {
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-panel);
    overflow: hidden;
  }

  .resumo-gaveta
  {
    padding: var(--space-12) var(--space-16);
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-8);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    font-weight: 600;
    color: var(--color-ink);
    cursor: pointer;
    user-select: none;
  }

  .resumo-gaveta:hover
  {
    background: var(--color-hover);
  }

  .meta-gaveta
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    font-weight: 400;
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
  }

  .corpo-gaveta
  {
    padding: var(--space-16);
    border-top: 1px solid var(--color-line);
    display: flex;
    flex-direction: column;
    gap: var(--space-16);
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

  .controle-tabela:focus-visible
  {
    outline: none;
    box-shadow: var(--shadow-focus);
  }

  .bloco-nao-encontrado
  {
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-panel);
    padding: var(--space-24);
    display: flex;
    flex-direction: column;
    gap: var(--space-12);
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

  @media (width <= 960px)
  {
    .mesa-decisao
    {
      grid-template-columns: 1fr;
    }

    .coluna-blocos
    {
      border-right: 0;
      border-bottom: 1px solid var(--color-line);
    }
  }
</style>
