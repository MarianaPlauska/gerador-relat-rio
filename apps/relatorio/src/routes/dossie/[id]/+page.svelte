<script lang="ts">
  import { page } from '$app/state';
  import '#lib/styles/printDossie.css';
  import {
    cabeAoResponsavel,
    ehParaTodos,
    OBJETIVOS_REORGANIZACAO,
    opcoesAcaoFechamento,
    ORDEM_ONDAS_DOSSIE,
    ORDEM_SITUACOES_ITEM,
    ROTULOS_ONDA_DOSSIE,
    ROTULOS_COMPLEXIDADE,
    ROTULOS_NIVEL_ENTREGA,
    ROTULOS_PRIORIDADE,
    ROTULOS_SITUACAO_ITEM,
    classificarComplexidade,
    classificarNivelEntrega,
    classificarPrioridade,
    criaCicloDependencia,
    explicarMetodologia,
    exportarPdfDossieCliente,
    formatarDataBrDossie,
    gerarDiretrizesPorPessoa,
    gerarParecerAgente,
    agruparConfirmacoes,
    gerarResumoExecutivoPadrao,
    itemCanceladoOuProrrogado,
    montarDadosResumoExecutivo,
    RESPONSAVEL_TODOS,
    periodoDoDossie,
    planejarReorganizacao,
    rotuloMesCurto,
    situacaoDoItem,
    somarDiasIsoDossie,
    storeDossie,
    type ItemDossie,
    type MudancasItemDossie,
    type NarrativaExecutivaDossie,
    type NivelComplexidade,
    type NivelEntrega,
    type NivelPrioridade,
    type ObjetivoReorganizacao,
    type OndaDossie,
    type OpcoesPdfDossie,
    type ResumoExecutivoDossie,
    type SituacaoItemDossie,
  } from '#lib/dossie/index.ts';
  import ReguaCargaBlocos from '#lib/dossie/ReguaCargaBlocos.svelte';
  import AuditoriaMatematica from '#lib/dossie/AuditoriaMatematica.svelte';
  import RadarInteligencia from '#lib/inteligencia/RadarInteligencia.svelte';
  import { segundaDaSemana } from '@supervisao/core';
  import { carregar } from '#lib/armazenamento.ts';
  import CenaSvg from '#lib/dossie/CenaSvg.svelte';
  import PainelAnotacoesGestao from '#lib/dossie/PainelAnotacoesGestao.svelte';
  import { analisarAnotacoesGestao } from '#lib/inteligencia/parserAnotacoesGestao.ts';
  import { janelasDasOndas, rotulosDasOndas, type OndaExecutiva } from '#lib/dossie/pdfVetorial/ondas.ts';
  import { graficoGantt, graficoLinhaTempo } from '#lib/dossie/pdfVetorial/graficos.ts';
  import type { ResultadoAnotacoes } from '#lib/inteligencia/parserAnotacoesGestao.ts';
  import ParametrosDossie from '#lib/dossie/ParametrosDossie.svelte';
  import { filtrarDemandas, textoGuia, tituloLimpoDemanda } from '#lib/dossie/guiaDossie.ts';
  import AjustesPdf from '#lib/dossie/AjustesPdf.svelte';
  import ImportarPrints from '#lib/dossie/ImportarPrints.svelte';
  import { mutacoesDoPrint, printsParaConferir, type MudancaDoPrint } from '#lib/dossie/printAvant.ts';
  import { lerColagem } from '#lib/colagem.ts';
  import AnotacoesDossie from '#lib/dossie/AnotacoesDossie.svelte';
  import PreviaPdfDossie from '#lib/dossie/PreviaPdfDossie.svelte';
  import { somenteLeitura } from '#lib/nuvem.svelte.ts';
  import ToastSalvo from '#lib/dossie/ToastSalvo.svelte';
  import CardOnda from '#lib/dossie/CardOnda.svelte';
  import KanbanOndas from '#lib/dossie/KanbanOndas.svelte';
  import { Button, Icon, IconButton, Select, SideDrawer, Tabs } from '#lib/ui/index.ts';
  import RelatorioExecutivo from '#lib/dossie/RelatorioExecutivo.svelte';

  interface PassoSimulacao
  {
    id: string;
    rotulo: string;
    backup: Record<string, ItemDossie>;
    incluidos?: string[];
  }

  type FiltroQuadro =
    | 'todas'
    | 'conflitos'
    | 'dezembro'
    | 'janeiro'
    | 'espera_futuras'
    | 'inativos'
    | 'sem_dono'
    | `pessoa:${string}`;

  const dossieId = $derived(page.params.id ?? '');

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
  let gavetaPdf = $state(false);
  let abaPdf = $state('ajustar');
  let secoesPdf = $state({
    capacidade: true,
    raias: true,
    gantt: true,
    kanban: true,
    inativos: true,
    diretrizes: false,
    tabela: false,
  });
  let objetivo = $state<ObjetivoReorganizacao | undefined>(undefined);
  let inicioPeriodo = $state('');
  let fimPeriodo = $state('');
  let inicioMes = $state('');
  let fimMes = $state('');
  let busca = $state('');
  let avisoSalvo = $state('');
  let timerToast: ReturnType<typeof setTimeout> | undefined;
  let passoReorgId = $state<string | undefined>(undefined);
  let objetivoInicializado = false;
  let visao = $state<'capacidade' | 'raias' | 'gantt' | 'kanban' | 'relatorio' | 'anotacoes'>(page.url.searchParams.get('visao') === 'relatorio' ? 'relatorio' : 'kanban');
  let gavetaAuditoria = $state(false);
  let gavetaDiretrizes = $state(false);
  let passoAnotacoesId = $state<string | undefined>(undefined);
  let editandoItemCodigo = $state<string | undefined>(undefined);

  const VISOES = [
    { id: 'relatorio', label: 'Relatório' },
    { id: 'kanban', label: 'Quadro' },
    { id: 'capacidade', label: 'Capacidade' },
    { id: 'raias', label: 'Por pessoa' },
    { id: 'gantt', label: 'Cronograma' },
    { id: 'anotacoes', label: 'Anotações' },
  ];
  let pilhaSimulacoes = $state<PassoSimulacao[]>([]);

  let inputArquivo = $state<HTMLInputElement | undefined>(undefined);
  let importandoArquivo = $state(false);
  let importarPrints = $state<ReturnType<typeof ImportarPrints> | undefined>(undefined);
  let voltarAoPdf = false;

  const NIVEIS_ENTREGA: NivelEntrega[] = ['compromisso_critica', 'evolucao_estrutural', 'ajuste_suporte'];
  const COMPLEXIDADES: NivelComplexidade[] = ['alta', 'media', 'baixa'];
  const PRIORIDADES: NivelPrioridade[] = ['critica', 'alta', 'normal', 'baixa'];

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
  const fechado = $derived(dossie?.situacao === 'fechado');
  const itensOrdenados = $derived(storeDossie.itensOrdenados);
  const itensPorOnda = $derived(storeDossie.itensPorOnda);
  const itensInativos = $derived(itensOrdenados.filter((item) => itemCanceladoOuProrrogado(item)));
  // Cópia simples para os cálculos: ler o estado reativo campo a campo travava a tela a cada movimento
  const dossieCalculo = $derived(dossie ? $state.snapshot(dossie) as typeof dossie : undefined);
  const parecer = $derived(dossieCalculo ? gerarParecerAgente(dossieCalculo) : undefined);
  const resumoPadrao = $derived(dossieCalculo ? gerarResumoExecutivoPadrao(dossieCalculo) : undefined);
  const resumoDiretoria = $derived.by((): ResumoExecutivoDossie | undefined =>
  {
    if (!dossie) return undefined;
    const salvo = dossie.resumoExecutivo;
    const resumo = salvo?.atualizadoManualmente ? { ...salvo, confirmacoesGestao: agruparConfirmacoes(salvo.confirmacoesGestao) } : resumoPadrao!;
    return { ...resumo, ocultarConfirmacoesPdf: Boolean(salvo?.ocultarConfirmacoesPdf) };
  });
  let refinandoResumo = $state(false);

  const resumoExibido = $derived(
    dossie?.narrativaExecutiva.resumoCenarioEditado?.trim() || parecer?.resumoCenario || '',
  );

  const opcoesPdf = $derived<OpcoesPdfDossie | undefined>(dossie && parecer
    ? {
        dossie,
        parecer,
        resumoExibido: resumoDiretoria?.resumoDireto || resumoExibido,
        ...(resumoDiretoria ? { resumoExecutivo: resumoDiretoria } : {}),
        itensOrdenados,
        profundidade: 'diretoria',
        secoes: $state.snapshot(secoesPdf),
      }
    : undefined);

  const pessoasAcimaLimite = $derived(
    (parecer?.equipe ?? []).filter((p) => p.status === 'sobrecarregado').length,
  );

  const cenasVisao = $derived.by(() =>
  {
    if (!dossie || visao === 'capacidade' || visao === 'kanban' || visao === 'anotacoes') return [];
    if (visao === 'raias') return [graficoLinhaTempo(dossie)];
    if (visao === 'gantt') return graficoGantt(dossie);
    return [];
  });

  // Abre o agente já no objetivo mais urgente, sem coluna vazia.
  $effect(() =>
  {
    if (objetivoInicializado || !dossie || !parecer) return;
    objetivoInicializado = true;
    if (parecer.dezembro.excessoEntregas > 0) objetivo = 'fechar_dezembro';
    else if (pessoasAcimaLimite > 0) objetivo = 'equilibrar_carga';
    else if (Object.values(dossie.itens).some((i) => !itemCanceladoOuProrrogado(i) && i.bloqueioExterno && i.onda !== 'espera')) objetivo = 'isolar_bloqueios';
    else objetivo = 'datas_uteis';
  });

  const opcoesAcao = $derived(opcoesAcaoFechamento(dossie?.dataReferencia ?? '2026-12-14'));
  const faixaAcao = $derived.by(() =>
  {
    if (!dossie || !objetivo) return '';
    if (objetivo === 'fechar_janela')
    {
      const ini = inicioPeriodo || dossie.dataReferencia;
      const fim = fimPeriodo || somarDiasIsoDossie(ini, 15);
      return ini === fim ? formatarDataBrDossie(ini) : `${formatarDataBrDossie(ini)} a ${formatarDataBrDossie(fim)}`;
    }
    if (objetivo === 'fechar_meses')
    {
      const ini = inicioMes || dossie.dataReferencia.slice(0, 7);
      const fim = fimMes || ini;
      return ini === fim ? rotuloMesCurto(ini) : `${rotuloMesCurto(ini)} a ${rotuloMesCurto(fim)}`;
    }
    return opcoesAcao.find((opcao) => opcao.id === objetivo)?.faixa ?? '';
  });
  const planoObjetivo = $derived(dossie && dossieCalculo && objetivo
    ? planejarReorganizacao(
        dossieCalculo,
        objetivo,
        objetivo === 'fechar_janela'
          ? {
              inicioData: inicioPeriodo || dossie.dataReferencia,
              fimData: fimPeriodo || somarDiasIsoDossie(inicioPeriodo || dossie.dataReferencia, 15),
            }
          : objetivo === 'fechar_meses'
            ? {
                inicioMes: inicioMes || dossie.dataReferencia.slice(0, 7),
                fimMes: fimMes || dossie.dataReferencia.slice(0, 7),
              }
            : undefined,
      )
    : undefined);
  const plano = $derived(planoObjetivo);
  const diretrizesPessoa = $derived(dossieCalculo ? gerarDiretrizesPorPessoa(dossieCalculo) : []);
  const metodologia = $derived(dossie && parecer ? explicarMetodologia(parecer, dossie.parametros) : []);
  const passoReorg = $derived(pilhaSimulacoes.find((p) => p.id === passoReorgId));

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
      if (item.responsavel && !ehParaTodos(item.responsavel)) nomes.add(item.responsavel);
    }
    return [...nomes].sort((a, b) => a.localeCompare(b));
  });

  const itensFiltrados = $derived.by(() =>
  {
    if (filtroQuadro === 'todas') return itensOrdenados;
    if (filtroQuadro === 'inativos')
    {
      return itensOrdenados.filter((i) => itemCanceladoOuProrrogado(i));
    }
    if (filtroQuadro === 'conflitos')
    {
      return itensOrdenados.filter(
        (i) => !itemCanceladoOuProrrogado(i) && (codigosEmConflitoSet.has(i.codigo) || Boolean(i.anomaliaData) || Boolean(i.vazamentoP2)),
      );
    }
    if (filtroQuadro === 'dezembro')
    {
      return itensOrdenados.filter((i) => !itemCanceladoOuProrrogado(i) && (i.onda === 'dezembro' || i.onda === 'estabilizacao'));
    }
    if (filtroQuadro === 'janeiro')
    {
      return itensOrdenados.filter((i) => !itemCanceladoOuProrrogado(i) && i.onda === 'janeiro');
    }
    if (filtroQuadro === 'espera_futuras')
    {
      return itensOrdenados.filter((i) => !itemCanceladoOuProrrogado(i) && (i.onda === 'espera' || i.onda === 'pausado_p2'));
    }
    if (filtroQuadro === 'sem_dono')
    {
      return itensOrdenados.filter((i) => !itemCanceladoOuProrrogado(i) && Boolean(i.semResponsavel));
    }
    if (filtroQuadro.startsWith('pessoa:'))
    {
      const nomeAlvo = filtroQuadro.slice(7);
      return itensOrdenados.filter((i) => cabeAoResponsavel(i.responsavel, nomeAlvo));
    }
    return itensOrdenados;
  });

  const rotulosFaixa = $derived.by(() =>
  {
    const mes = dossie ? periodoDoDossie(dossie).atual : 'dezembro';
    return { ...ROTULOS_ONDA_DOSSIE, dezembro: `Entregas de ${mes}`, janeiro: `Planejado para depois de ${mes}` };
  });
  const opcoesFiltro = $derived([
    { id: 'todas', label: `Todas (${itensOrdenados.length})` },
    { id: 'conflitos', label: `Com alerta (${codigosEmConflitoSet.size})` },
    { id: 'dezembro', label: `Janela atual (${parecer?.dezembro.entregasPlanejadas ?? 0})` },
    { id: 'janeiro', label: `Próxima janela (${parecer?.janeiro.entregasPlanejadas ?? 0})` },
    { id: 'espera_futuras', label: `Espera e pausadas (${itensPorOnda.espera.length + itensPorOnda.pausado_p2.length})` },
    ...(itensInativos.length ? [{ id: 'inativos', label: `Cancelados e prorrogados (${itensInativos.length})` }] : []),
    ...(parecer?.itensSemResponsavel.length ? [{ id: 'sem_dono', label: `Sem responsável (${parecer.itensSemResponsavel.length})` }] : []),
    ...(parecer?.equipe ?? []).map((pessoa) => ({ id: `pessoa:${pessoa.nome}`, label: `${pessoa.nome} (${fmt(pessoa.horasProjetadasAtivas)}h)` })),
  ]);

  function atalhoTeclado(evento: KeyboardEvent): void
  {
    if (fechado || evento.ctrlKey || evento.metaKey || evento.altKey) return;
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
    if (Object.keys(passo.backup).length === 0 && !passo.incluidos?.length) return undefined;
    const id = `${Date.now()}-${pilhaSimulacoes.length}`;
    pilhaSimulacoes = [{ id, ...passo }, ...pilhaSimulacoes];
    return id;
  }

  function aplicarReorganizacao(): void
  {
    if (!plano || plano.mutacoes.length === 0 || !dossie) return;
    const rotulo = OBJETIVOS_REORGANIZACAO.find((o) => o.id === objetivo)?.rotulo ?? 'Reorganização';
    const backup = storeDossie.aplicarLoteItensDossie(plano.mutacoes, `Reorganização aplicada: ${rotulo}`);
    passoReorgId = registrarPasso({ rotulo: `Reorganização: ${rotulo}`, backup });
  }

  function desfazerReorganizacao(): void
  {
    const alvo = passoReorg;
    if (!alvo || !dossie) return;
    storeDossie.restaurarBackupItensDossie(alvo.backup, `Desfeita: ${alvo.rotulo}`);
    pilhaSimulacoes = pilhaSimulacoes.filter((p) => p.id !== alvo.id);
    passoReorgId = undefined;
  }

  function aplicarAnotacoes(resultado: ResultadoAnotacoes, texto: string): void
  {
    if (!dossie) return;
    const mutacoes = resultado.movimentos
      .filter((m) => dossie.itens[m.codigo] && Object.keys(m.mudancas).length)
      .map((m) => ({
        codigo: m.codigo,
        mudancas: {
          ...m.mudancas,
          ...(m.depois === 'DEZ_IMEDIATO' ? { ondaPlanejada: 'DEZ' as const }
            : m.depois === 'VIRADA_DEZ_JAN' ? { ondaPlanejada: 'VIRADA' as const }
              : m.depois === 'MEIO_JAN_27' ? { ondaPlanejada: 'MEIO_JAN' as const }
                : m.depois === 'Q1_2027' ? { ondaPlanejada: 'Q1' as const } : {}),
          motivoAlocacao: m.motivo.slice(0, 80),
        },
      }));
    if (resultado.ajusteParametros) storeDossie.atualizarParametrosSimulacao(resultado.ajusteParametros);
    const backup = storeDossie.aplicarLoteItensDossie(mutacoes, 'Anotações da gestão aplicadas');
    passoAnotacoesId = registrarPasso({ rotulo: 'Anotações da gestão', backup });
    if (!passoAnotacoesId) return;
    gavetaDiretrizes = false;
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
    storeDossie.restaurarBackupItensDossie(topo.backup, `Desfeita: ${topo.rotulo}`, topo.incluidos);
    pilhaSimulacoes = pilhaSimulacoes.slice(1);
  }

  function conferirPrints(imagens: Blob[], texto?: string): void
  {
    if (!importarPrints || fechado || somenteLeitura() || !(imagens.length || texto)) return;
    voltarAoPdf ||= gavetaPdf;
    gavetaPdf = false;
    void importarPrints.receber(imagens, texto);
  }

  function aoFecharPrints(): void
  {
    if (voltarAoPdf) gavetaPdf = true;
    voltarAoPdf = false;
  }

  function aplicarPrints(mudancas: MudancaDoPrint[]): void
  {
    const rotulo = mudancas.length === 1 ? '1 mudança do print' : `${mudancas.length} mudanças do print`;
    const backup = storeDossie.aplicarLoteItensDossie(mutacoesDoPrint(mudancas), `Print do AVANT: ${rotulo}`);
    const incluidos = storeDossie.incluirItensDossie(mudancas.flatMap((m) => m.nova ?? []), 'Tarefa nova lida do print do AVANT');
    registrarPasso({ rotulo, backup, incluidos });
    mostrarSalvo(`Salvo · ${rotulo}`);
  }

  function colarPrint(evento: ClipboardEvent): void
  {
    if (!dossie) return;
    const colado = lerColagem(evento);
    const alvo = evento.target instanceof HTMLElement ? evento.target.closest('input, textarea, select, [contenteditable="true"]') : null;
    const prefixo = dossie.projeto.split('/')[0] || 'DEV';
    if (!colado || (colado.tipo === 'texto' && (alvo || !new RegExp(`\\b${prefixo} ?- ?\\d{2,4}\\b`, 'i').test(colado.texto)))) return;
    evento.preventDefault();
    if (colado.tipo === 'imagem') conferirPrints([colado.imagem]);
    else conferirPrints([], colado.texto);
  }

  // prints escolhidos na tela de criar o dossiê
  $effect(() =>
  {
    if (dossie?.id === dossieId && importarPrints && printsParaConferir.arquivos.length) conferirPrints(printsParaConferir.arquivos.splice(0));
  });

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
      mostrarSalvo(`Salvo · ${resumoAcao}`);
    }
  }

  // texto não muda conta nem quadro: salva sem criar passo de desfazer a cada pausa na digitação
  function mudarTextos(codigo: string, mudancas: MudancasItemDossie): void
  {
    storeDossie.atualizarItemDossie(codigo, mudancas);
    mostrarSalvo(`Salvo · Texto de ${codigo}`);
  }

  function anotar(mudanca: Partial<NarrativaExecutivaDossie>, rotulo: string): void
  {
    storeDossie.atualizarNarrativaDossie(mudanca);
    mostrarSalvo(`Salvo · ${rotulo}`);
  }

  function usarDiretrizesNoQuadro(): void
  {
    storeDossie.atualizarNarrativaDossie({ anotacoesGestao: dossie?.narrativaExecutiva.diretrizesSupervisao ?? '' });
    gavetaPdf = false;
    gavetaDiretrizes = true;
  }

  function alterarHorasItem(item: ItemDossie, horas: number): void
  {
    simularMudancaIndividual(
      item.codigo,
      { horasNominais: horas },
      `Horas de ${item.codigo} ajustadas para ${fmt(horas)}h`,
    );
  }

  function alterarPrioridadeItem(item: ItemDossie, prioridade: NivelPrioridade): void
  {
    simularMudancaIndividual(
      item.codigo,
      { prioridadeManual: prioridade },
      `Prioridade de ${item.codigo}: ${ROTULOS_PRIORIDADE[prioridade]}`,
    );
  }

  function alterarComplexidadeItem(item: ItemDossie, complexidade: NivelComplexidade): void
  {
    simularMudancaIndividual(
      item.codigo,
      { complexidadeManual: complexidade },
      `Complexidade de ${item.codigo}: ${ROTULOS_COMPLEXIDADE[complexidade]}`,
    );
  }

  function alterarSituacaoItem(item: ItemDossie, situacao: SituacaoItemDossie): void
  {
    const rotulo = situacao === 'ativa'
      ? `${item.codigo} reativada`
      : situacao === 'concluida'
        ? `${item.codigo} concluída`
        : situacao === 'prorrogada'
          ? `${item.codigo} prorrogada`
          : `${item.codigo} cancelada`;
    simularMudancaIndividual(
      item.codigo,
      { situacao, concluida: situacao === 'concluida' },
      rotulo,
    );
  }

  function moverBlocoParaJaneiro(item: ItemDossie): void
  {
    simularMudancaIndividual(
      item.codigo,
      {
        onda: 'janeiro',
        ondaPlanejada: 'VIRADA',
        motivoAlocacao: 'Movido por teto P85',
        notaDecisao: 'Movida para a próxima janela na mesa de equilíbrio.',
      },
      `${item.codigo} movida para a próxima janela`,
    );
  }

  function pausarBloco(item: ItemDossie): void
  {
    simularMudancaIndividual(
      item.codigo,
      {
        onda: 'pausado_p2',
        notaDecisao: `Pausada no plano até concluir as prioridades de ${periodoDoDossie(dossie!).atual}.`,
      },
      `${item.codigo} pausada até fechar ${periodoDoDossie(dossie!).atual}`,
    );
  }

  function trocarResponsavelBloco(item: ItemDossie, novoResponsavel: string): void
  {
    simularMudancaIndividual(
      item.codigo,
      {
        responsavel: novoResponsavel,
        motivoAlocacao: 'Capacidade livre',
        notaDecisao: `Transferida para ${novoResponsavel} na mesa de capacidade.`,
      },
      `${item.codigo} passada para ${novoResponsavel.split(' ')[0]}`,
    );
  }

  function moverItemParaOnda(item: ItemDossie, onda: OndaExecutiva): void
  {
    const inicio = janelasDasOndas(dossie!)[onda].inicio;
    const mudancas: MudancasItemDossie = {
      onda: onda === 'DEZ' ? 'dezembro' : 'janeiro',
      ondaPlanejada: onda,
      inicio,
      vencimento: item.vencimento && item.vencimento > inicio ? item.vencimento : inicio,
      motivoAlocacao: item.compromissoDezembro && onda === 'DEZ' ? `Compromisso ${periodoDoDossie(dossie!).selo}` : 'Realocação manual',
    };
    simularMudancaIndividual(item.codigo, mudancas, `${item.codigo} movido para ${rotulosDasOndas(dossie!)[onda]}`);
  }

  function importarMudancasDeTexto(texto: string): void
  {
    if (!dossie || !texto.trim()) return;
    storeDossie.atualizarNarrativaDossie({ anotacoesGestao: texto });
    const resultado = analisarAnotacoesGestao(texto, dossie);
    aplicarAnotacoes(resultado, texto);
    avisoTopo = `Diretrizes interpretadas: ${resultado.movimentos.filter((m) => Object.keys(m.mudancas).length).length} demanda(s) alterada(s).`;
  }

  async function extrairTextoPdf(arquivo: File): Promise<string>
  {
    const [{ getDocument, GlobalWorkerOptions }, worker] = await Promise.all([
      import('pdfjs-dist/legacy/build/pdf.mjs'),
      import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
    ]);
    GlobalWorkerOptions.workerSrc = worker.default;
    const documento = await getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) }).promise;
    const paginas: string[] = [];
    for (let numero = 1; numero <= documento.numPages; numero++)
    {
      const pagina = await documento.getPage(numero);
      const conteudo = await pagina.getTextContent();
      paginas.push(conteudo.items.map((item) => 'str' in item ? item.str : '').join(' '));
    }
    return paginas.join('\n');
  }

  async function aoImportarArquivo(evento: Event): Promise<void>
  {
    const input = evento.currentTarget as HTMLInputElement;
    const arquivos = [...(input.files ?? [])];
    const imagens = arquivos.filter((a) => a.type.startsWith('image/'));
    const arquivo = arquivos.find((a) => !a.type.startsWith('image/'));
    if (!dossie) return;
    if (!arquivo)
    {
      input.value = '';
      conferirPrints(imagens);
      return;
    }
    importandoArquivo = true;
    try
    {
      if (arquivo.name.toLowerCase().endsWith('.csv'))
      {
        const matchData = arquivo.name.match(/(\d{4}-\d{2}-\d{2})/);
        const resumo = storeDossie.importarCsvParaDossieAtivo(await arquivo.text(), {
          ...(matchData?.[1] ? { dataReferencia: matchData[1] } : {}),
        });
        if (resumo) avisoTopo = `CSV importado: ${resumo.abertosImportados} demandas abertas.`;
      }
      else
      {
        const texto = arquivo.name.toLowerCase().endsWith('.pdf') ? await extrairTextoPdf(arquivo) : await arquivo.text();
        importarMudancasDeTexto(texto);
      }
      input.value = '';
      conferirPrints(imagens);
    }
    catch (e)
    {
      avisoTopo = e instanceof Error ? `Falha ao importar: ${e.message}` : 'Não foi possível ler o arquivo.';
    }
    finally
    {
      importandoArquivo = false;
    }
  }

  async function confirmarCongelar(): Promise<void>
  {
    congelando = true;
    try
    {
      if (resumoDiretoria) storeDossie.atualizarResumoExecutivoDossie(resumoDiretoria);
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

  function mostrarSalvo(texto: string): void
  {
    avisoSalvo = texto;
    if (timerToast) clearTimeout(timerToast);
    timerToast = setTimeout(() => { avisoSalvo = ''; }, 2500);
  }

  async function alternarFechamento(): Promise<void>
  {
    menuAcoesAberto = false;
    editandoCabecalho = false;
    busca = '';
    avisoTopo = undefined;
    const retomar = fechado;
    const ok = retomar ? await storeDossie.reabrirDirecionamento() : await storeDossie.fecharDirecionamento();
    if (ok) mostrarSalvo(retomar ? 'Diretrizes retomadas' : 'Direcionamento fechado e registrado');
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
    if (!opcoesPdf || exportandoPdf) return;
    exportandoPdf = true;
    try
    {
      const arquivo = await exportarPdfDossieCliente(opcoesPdf);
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

  function presetPdf(modo: 'resumo' | 'completo'): void
  {
    const completo = modo === 'completo';
    secoesPdf = {
      capacidade: true,
      raias: completo,
      gantt: completo,
      kanban: completo,
      inativos: completo,
      diretrizes: completo,
      tabela: completo,
    };
  }

  function alterarResumoExecutivo(resumo: NonNullable<typeof resumoDiretoria>): void
  {
    storeDossie.atualizarResumoExecutivoDossie(resumo);
  }

  function regerarResumoExecutivo(): void
  {
    if (resumoPadrao) storeDossie.atualizarResumoExecutivoDossie({ ...resumoPadrao, ocultarConfirmacoesPdf: Boolean(resumoDiretoria?.ocultarConfirmacoesPdf) });
  }

  async function refinarResumoExecutivo(): Promise<void>
  {
    if (!dossie || !resumoDiretoria || refinandoResumo) return;
    refinandoResumo = true;
    try
    {
      const resposta = await fetch('/api/redigir-executivo', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(montarDadosResumoExecutivo(dossie, resumoDiretoria)),
      });
      if (!resposta.ok) return;
      const texto = await resposta.json() as Partial<typeof resumoDiretoria>;
      if (typeof texto.resumoDireto !== 'string' || !Array.isArray(texto.confirmacoesGestao) || !texto.regrasOperacao) return;
      alterarResumoExecutivo({ ...resumoDiretoria, ...texto, atualizadoManualmente: true });
    }
    catch { /* mantém a redação determinística atual */ }
    finally { refinandoResumo = false; }
  }

</script>

<svelte:window onkeydown={atalhoTeclado} onpaste={colarPrint} />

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
      <div class="identificacao-doc" class:em-off={fechado}>
        <div class="trilha-doc sem-impressao">
          <a class="link-voltar" href="/dossie">Dossiês</a>
          <span class="separador">/</span>
          <span class="texto-meta">{dossie.projeto} · {dossie.versaoAtual}</span>
          {#if dossie.situacao === 'fechado' && dossie.fechadoEm}
            <span class="texto-fechado" title={`Por ${dossie.fechadoPor}`}><Icon name="check" /> Fechado em {new Date(dossie.fechadoEm).toLocaleDateString('pt-BR')}</span>
          {/if}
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
        {#if fechado}
          <Button onclick={alternarFechamento}>Retomar diretrizes</Button>
        {:else}
        <input
          bind:this={inputArquivo}
          class="input-oculto"
          type="file"
          accept=".csv,.pdf,.txt,.md,image/*"
          multiple
          onchange={aoImportarArquivo}
        />
        <div class="menu-acoes">
          <Button variant="ghost" onclick={() => (menuAcoesAberto = !menuAcoesAberto)}>Mais ações <Icon name="chevron" /></Button>
          {#if menuAcoesAberto}
            <div class="painel-acoes" role="menu">
              <button type="button" role="menuitem" class="item-menu" disabled={importandoArquivo} onclick={() => { inputArquivo?.click(); menuAcoesAberto = false; }}>
                Importar CSV ou print
              </button>
              <button type="button" role="menuitem" class="item-menu" onclick={() => { gavetaDiretrizes = true; menuAcoesAberto = false; }}>
                Colar diretrizes
              </button>
              <button type="button" role="menuitem" class="item-menu" onclick={() => { gavetaAuditoria = true; menuAcoesAberto = false; }}>
                Conferir os cálculos
              </button>
              <button type="button" role="menuitem" class="item-menu" onclick={() => { gavetaRevisoes = true; menuAcoesAberto = false; }}>
                Revisões ({storeDossie.estado.revisoes.length})
              </button>
              <button type="button" role="menuitem" class="item-menu" onclick={() => { gavetaCongelar = true; menuAcoesAberto = false; }}>
                Congelar revisão
              </button>
              <button type="button" role="menuitem" class="item-menu" onclick={alternarFechamento}>
                Fechar direcionamento
              </button>
            </div>
          {/if}
        </div>
        {/if}
        <Button variant="primary" onclick={() => (gavetaPdf = true)}><Icon name="pdf" /> Gerar PDF</Button>
      </div>
    </header>

    {#if storeDossie.estado.erro}
      <p class="mensagem-erro sem-impressao" role="alert">{storeDossie.estado.erro}</p>
    {/if}

    <div class="corpo-dossie" class:em-off={fechado} inert={fechado}>
    <div class="abas-visao sem-impressao" role="group" aria-label="Visão">
      {#each VISOES as opcao (opcao.id)}
        <button type="button" aria-pressed={visao === opcao.id} onclick={() => (visao = opcao.id as typeof visao)}>{opcao.label}</button>
      {/each}
    </div>

    {#if visao !== 'relatorio' && visao !== 'anotacoes'}
      <ParametrosDossie
        parametros={dossie.parametros}
        dataReferencia={dossie.dataReferencia}
        metricas={[
          `${parecer.dezembro.chanceCumprimentoPct}% de chance de cumprir a janela atual`,
          `${parecer.dezembro.entregasPlanejadas} entregas marcadas, cabem ${parecer.dezembro.limiteSeguroEntregas}`,
          pessoasAcimaLimite ? `${pessoasAcimaLimite} ${pessoasAcimaLimite === 1 ? 'pessoa' : 'pessoas'} acima do limite` : 'Ninguém acima do limite',
        ]}
        aoMudar={(parcial) => storeDossie.atualizarParametrosSimulacao(parcial)}
        aoMudarData={(data) => storeDossie.atualizarDataReferencia(data)}
      />

      <div class="acoes-planejamento sem-impressao">
        <Select
          label="O que ajustar no plano"
          value={objetivo ?? 'fechar_dezembro'}
          options={opcoesAcao.map((obj) => ({ id: obj.id, label: obj.rotulo }))}
          aomudar={(valor) =>
          {
            objetivo = valor as ObjetivoReorganizacao;
            if (valor === 'fechar_janela')
            {
              const ini = inicioPeriodo || dossie.dataReferencia;
              inicioPeriodo = ini;
              if (!fimPeriodo || fimPeriodo < ini) fimPeriodo = somarDiasIsoDossie(ini, 15);
            }
            if (valor === 'fechar_meses')
            {
              const ini = inicioMes || dossie.dataReferencia.slice(0, 7);
              inicioMes = ini;
              const [ano, mes] = ini.split('-').map(Number);
              const destino = new Date(Date.UTC(ano!, (mes ?? 1) - 1 + 2, 1));
              const sugerido = `${destino.getUTCFullYear()}-${String(destino.getUTCMonth() + 1).padStart(2, '0')}`;
              if (!fimMes || fimMes <= ini) fimMes = sugerido;
            }
          }}
        />
        {#if objetivo === 'fechar_janela'}
          <label class="mes-janela">Início <input type="date" value={inicioPeriodo || dossie.dataReferencia} onchange={(e) => (inicioPeriodo = (e.currentTarget as HTMLInputElement).value)} /></label>
          <label class="mes-janela">Fim <input type="date" value={fimPeriodo || somarDiasIsoDossie(inicioPeriodo || dossie.dataReferencia, 15)} onchange={(e) => (fimPeriodo = (e.currentTarget as HTMLInputElement).value)} /></label>
        {:else if objetivo === 'fechar_meses'}
          <label class="mes-janela">Do mês <input type="month" value={inicioMes || dossie.dataReferencia.slice(0, 7)} onchange={(e) => (inicioMes = (e.currentTarget as HTMLInputElement).value)} /></label>
          <label class="mes-janela">Até o mês <input type="month" value={fimMes || dossie.dataReferencia.slice(0, 7)} onchange={(e) => (fimMes = (e.currentTarget as HTMLInputElement).value)} /></label>
        {/if}
        <Button disabled={!plano?.mutacoes.length} onclick={aplicarReorganizacao}>Equilibrar plano</Button>
        {#if passoReorg}
          <Button variant="ghost" onclick={desfazerReorganizacao}>Desfazer</Button>
        {/if}
        <p class="resumo-plano" role="status">
          {#if plano?.mutacoes.length}
            {plano.mutacoes.length} {plano.mutacoes.length === 1 ? 'mudança' : 'mudanças'}: a chance vai de {plano.chanceDezembroAntesPct}% para {plano.chanceDezembroDepoisPct}%.
          {:else}
            Nada a mudar{faixaAcao ? ` em ${faixaAcao}` : ''}.
          {/if}
        </p>
        {#if visao === 'kanban'}
          <label class="busca-guia">
            <span>Buscar no quadro</span>
            <input
              type="search"
              placeholder="Código ou palavra do título"
              value={busca}
              oninput={(e) => (busca = (e.currentTarget as HTMLInputElement).value)}
            />
          </label>
        {/if}
      </div>
      {#if visao === 'kanban' && busca.trim()}
        <p class="guia-busca" role="status">{textoGuia(busca, filtrarDemandas(Object.values(dossie.itens), busca).length)}</p>
      {/if}
    {/if}

    {#if avisoTopo}
      <p class="linha-aviso sem-impressao" role="status">
        <span>{avisoTopo}</span>
        <IconButton label="Fechar aviso" size="compact" variant="ghost" onclick={() => (avisoTopo = undefined)}>
          {#snippet icon()}<Icon name="close" />{/snippet}
        </IconButton>
      </p>
    {/if}

    <section class="area-mesa" aria-label="Quadro de simulação do dossiê">
      {#if visao === 'relatorio' && resumoDiretoria}
        <RelatorioExecutivo dossie={dossieCalculo!} chancePct={parecer.dezembro.chanceCumprimentoPct} resumo={resumoDiretoria} aoAlterar={alterarResumoExecutivo} aoRegerar={regerarResumoExecutivo} aoRefinar={refinarResumoExecutivo} refinando={refinandoResumo} />
      {:else if visao === 'kanban'}
        <KanbanOndas
          {dossie}
          consulta={busca}
          responsaveis={opcoesResponsaveis}
          aoMover={moverItemParaOnda}
          aoTrocarResponsavel={trocarResponsavelBloco}
          aoMudarHoras={alterarHorasItem}
          aoMudarPrioridade={alterarPrioridadeItem}
          aoMudarComplexidade={alterarComplexidadeItem}
          aoMudarSituacao={alterarSituacaoItem}
          aoMudarTextos={mudarTextos}
        />
      {:else if visao === 'anotacoes'}
        <AnotacoesDossie narrativa={dossie.narrativaExecutiva} aoAnotar={anotar} aoMudarQuadro={usarDiretrizesNoQuadro} />
      {:else if visao === 'capacidade'}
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
    </section>

    <div class="rodape-detalhes sem-impressao">
      {#if itensInativos.length > 0}
        <details class="area-inativos">
          <summary class="resumo-gaveta">
            <span>Cancelados e prorrogados</span>
            <span class="meta-gaveta">{itensInativos.length}, fora da conta</span>
          </summary>
          <ul class="lista-inativos">
            {#each itensInativos as item (item.codigo)}
              <CardOnda
                {item}
                periodo={periodoDoDossie(dossie)}
                rotulosOnda={rotulosDasOndas(dossie)}
                fatorMargem={dossie.parametros.fatorMargem}
                responsaveis={opcoesResponsaveis}
                aoTrocarResponsavel={trocarResponsavelBloco}
                aoMudarHoras={alterarHorasItem}
                aoMudarPrioridade={alterarPrioridadeItem}
                aoMudarComplexidade={alterarComplexidadeItem}
                aoMudarSituacao={alterarSituacaoItem}
                aoMudarTextos={mudarTextos}
              />
            {/each}
          </ul>
        </details>
      {/if}
      <details class="gaveta-detalhe">
        <summary class="resumo-gaveta">
          <span>Direcionamento por pessoa e contas</span>
          <span class="meta-gaveta">{diretrizesPessoa.length} {diretrizesPessoa.length === 1 ? 'pessoa' : 'pessoas'}</span>
        </summary>
        <div class="corpo-gaveta">
          <h3 class="titulo-secao-detalhe">Direcionamento por pessoa</h3>
          {#each diretrizesPessoa as d (d.nome)}
            <article class="bloco-pessoa">
              <header class="topo-pessoa">
                <strong>{d.nome}</strong>
                <span class="mono" class:texto-risco={d.percentualUso > 105}>
                  {fmt(d.horasProjetadas)}h/{fmt(d.capacidadeHoras)}h ({d.percentualUso}%) · {d.totalEntregas} entregas · {d.rotuloStatus}
                </span>
              </header>
            </article>
          {/each}
          {#if dossie.narrativaExecutiva.diretrizesAplicadas?.length}
            <div class="bloco-pessoa">
              <strong>Diretrizes da supervisão aplicadas</strong>
              <ul class="lista-leitura">
                {#each dossie.narrativaExecutiva.diretrizesAplicadas as registro, idx (idx)}
                  <li>Diretriz registrada para auditoria ({registro.slice(0, 24)}…)</li>
                {/each}
              </ul>
            </div>
          {/if}
          <h3 class="titulo-secao-detalhe">Contas</h3>
          {#each metodologia as m (m.titulo)}
            <article class="bloco-pessoa">
              <p class="formula mono">{m.formula}</p>
              <p class="texto-diretriz resumo-formula">{m.conta}</p>
            </article>
          {/each}
        </div>
      </details>

      <details class="demandas-integradas">
        <summary class="resumo-gaveta">
          <span>Tabela completa para editar</span>
          <span class="meta-gaveta">{itensOrdenados.length} demandas, {codigosEmConflitoSet.size} com alerta, {parecer.itensSemResponsavel.length} sem responsável</span>
        </summary>
        <div class="conteudo-demandas">
          <div class="filtro-tabela">
            <Select label="Mostrar" value={filtroQuadro} options={opcoesFiltro} aomudar={(id) => (filtroQuadro = id as FiltroQuadro)} />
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
                  <th>Horas</th>
                  <th>Prazo</th>
                  <th>Depende de</th>
                  <th>Situação</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {#each itensFiltrados as item (item.codigo)}
                  {@const situacaoAtual = situacaoDoItem(item)}
                  {#if editandoItemCodigo !== item.codigo}
                    <tr class:linha-alerta={codigosEmConflitoSet.has(item.codigo)} class:linha-inativa={itemCanceladoOuProrrogado(item)}>
                      <td class="cel-mono">{item.codigo}</td>
                      <td><div class="titulo-demanda" title={item.titulo}>{item.titulo}</div></td>
                      <td>{rotulosFaixa[item.onda]}</td>
                      <td>{ROTULOS_PRIORIDADE[classificarPrioridade(item)]}</td>
                      <td>{ROTULOS_NIVEL_ENTREGA[item.nivelEntregaManual ?? classificarNivelEntrega(item)]} · {ROTULOS_COMPLEXIDADE[item.complexidadeManual ?? classificarComplexidade(item)]}</td>
                      <td>{item.responsavel || 'Sem responsável'}</td>
                      <td class="cel-mono">{fmt(item.horasNominais ?? 0)}h</td>
                      <td class="cel-mono">{formatarDataBrDossie(item.vencimento) || 'Sem prazo'}</td>
                      <td>{(item.dependeDe ?? []).join(', ') || '-'}</td>
                      <td>{ROTULOS_SITUACAO_ITEM[situacaoAtual]}</td>
                      <td><IconButton label={`Editar ${item.codigo}`} size="compact" variant="ghost" onclick={() => (editandoItemCodigo = item.codigo)}>{#snippet icon()}<Icon name="edit" />{/snippet}</IconButton></td>
                    </tr>
                  {:else}
                  <tr class:linha-alerta={codigosEmConflitoSet.has(item.codigo)}>
                    <td class="cel-mono">
                      <div>{item.codigo}</div>
                      {#if item.referenciaSst}
                        <div class="meta-linha">{item.referenciaSst}</div>
                      {/if}
                    </td>
                    <td>
                      <div class="titulo-demanda" title={item.titulo}>{item.titulo}</div>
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
                            `${item.codigo} movida para ${rotulosFaixa[novaOnda]}`,
                          );
                        }}
                      >
                        {#each ORDEM_ONDAS_DOSSIE as onda (onda)}
                          <option value={onda}>{rotulosFaixa[onda]}</option>
                        {/each}
                      </select>
                    </td>
                    <td>
                      <select
                        class="controle-tabela"
                        aria-label={`Prioridade de ${item.codigo}`}
                        value={classificarPrioridade(item)}
                        onfocus={() => storeDossie.marcarCampoEmFoco(`item.${item.codigo}.prioridadeManual`)}
                        onblur={() => storeDossie.liberarCampoEmFoco(`item.${item.codigo}.prioridadeManual`)}
                        onchange={(e) =>
                        {
                          const novaPrio = (e.currentTarget as HTMLSelectElement).value as NivelPrioridade;
                          alterarPrioridadeItem(item, novaPrio);
                        }}
                      >
                        {#each PRIORIDADES as nivel (nivel)}
                          <option value={nivel}>{ROTULOS_PRIORIDADE[nivel]}</option>
                        {/each}
                      </select>
                    </td>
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
                        <option value={RESPONSAVEL_TODOS}>Todos</option>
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
                            alterarHorasItem(item, val);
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
                      <select
                        class="controle-tabela"
                        aria-label={`Situação de ${item.codigo}`}
                        value={situacaoAtual}
                        onfocus={() => storeDossie.marcarCampoEmFoco(`item.${item.codigo}.situacao`)}
                        onblur={() => storeDossie.liberarCampoEmFoco(`item.${item.codigo}.situacao`)}
                        onchange={(e) => alterarSituacaoItem(item, (e.currentTarget as HTMLSelectElement).value as SituacaoItemDossie)}
                      >
                        {#each ORDEM_SITUACOES_ITEM as est (est)}
                          <option value={est}>{ROTULOS_SITUACAO_ITEM[est]}</option>
                        {/each}
                      </select>
                    </td>
                    <td><IconButton label={`Concluir edição de ${item.codigo}`} size="compact" variant="ghost" onclick={() => (editandoItemCodigo = undefined)}>{#snippet icon()}<Icon name="check" />{/snippet}</IconButton></td>
                  </tr>
                  {/if}
                {/each}
              </tbody>
            </table>
          </div>
        </div>
      </details>
    </div>
    </div>
  {/if}
</main>

<SideDrawer bind:open={gavetaPdf} title="Ajustar e gerar o PDF" wide>
  {#if opcoesPdf && dossie}
    <div class="gaveta-pdf">
      <div class="lado-pdf">
        <Tabs bind:value={abaPdf} label="Preparar o PDF" items={[{ id: 'ajustar', label: 'Ajustar' }, { id: 'anotar', label: 'Anotar' }, { id: 'entra', label: 'O que entra' }]} />
        <div class="aba-pdf">
        {#if abaPdf !== 'entra' && (fechado || somenteLeitura())}
          <p class="aviso-pdf">{fechado ? 'Este dossiê está fechado. Reabra para ajustar e anotar.' : 'Este espaço está aberto só para leitura.'}</p>
        {:else if abaPdf === 'ajustar'}
          {#if dossie.resumoExecutivo?.atualizadoManualmente}
            <p class="aviso-pdf">O resumo foi editado à mão e não muda com os ajustes. <button type="button" data-primitive onclick={regerarResumoExecutivo}>Refazer pelo cálculo</button></p>
          {/if}
          <AjustesPdf {dossie} itens={itensOrdenados} responsaveis={opcoesResponsaveis} aoMudar={simularMudancaIndividual} aoMudarTextos={mudarTextos} aoLerPrint={() => inputArquivo?.click()} />
        {:else if abaPdf === 'anotar'}
          <AnotacoesDossie narrativa={dossie.narrativaExecutiva} aoAnotar={anotar} aoMudarQuadro={usarDiretrizesNoQuadro} />
        {:else}
      <div class="opcoes-pdf">
        <div class="presets-pdf">
          <Button size="compact" variant="secondary" onclick={() => presetPdf('resumo')}>Só o resumo</Button>
          <Button size="compact" variant="secondary" onclick={() => presetPdf('completo')}>Tudo</Button>
        </div>
        <label class="secao-pdf"><input type="checkbox" bind:checked={secoesPdf.capacidade} /> Capacidade</label>
        <label class="secao-pdf"><input type="checkbox" bind:checked={secoesPdf.raias} /> Linha do tempo por pessoa</label>
        <label class="secao-pdf"><input type="checkbox" bind:checked={secoesPdf.gantt} /> Barras por data</label>
        <label class="secao-pdf"><input type="checkbox" bind:checked={secoesPdf.kanban} /> Quadro por janela</label>
        {#if resumoDiretoria?.confirmacoesGestao.length}
          <label class="secao-pdf"><input type="checkbox" disabled={somenteLeitura()} checked={!resumoDiretoria.ocultarConfirmacoesPdf} onchange={(e) => alterarResumoExecutivo({ ...resumoDiretoria, ocultarConfirmacoesPdf: !e.currentTarget.checked })} /> Confirmações da gestão</label>
        {/if}
        <label class="secao-pdf"><input type="checkbox" bind:checked={secoesPdf.inativos} /> Cancelados e prorrogados ({itensInativos.length})</label>
        <label class="secao-pdf"><input type="checkbox" bind:checked={secoesPdf.diretrizes} /> Orientação por pessoa</label>
        <label class="secao-pdf"><input type="checkbox" bind:checked={secoesPdf.tabela} /> Tabela completa</label>
      </div>
        {/if}
        </div>
        <div class="rodape-pdf">
          <Button variant="primary" disabled={exportandoPdf} onclick={exportarPdf}>{exportandoPdf ? 'Baixando...' : 'Baixar PDF'}</Button>
          {#if pilhaSimulacoes[0] && !fechado}
            <IconButton label={`Desfazer: ${pilhaSimulacoes[0].rotulo}`} variant="ghost" onclick={desfazerUltimaAcao}>{#snippet icon()}<Icon name="undo" />{/snippet}</IconButton>
          {/if}
        </div>
      </div>
      <PreviaPdfDossie opcoes={opcoesPdf} />
    </div>
  {/if}
</SideDrawer>

{#if dossie}
  <ImportarPrints bind:this={importarPrints} {dossie} aoAplicar={aplicarPrints} aoFechar={aoFecharPrints} />
{/if}

<SideDrawer bind:open={gavetaDiretrizes} title="Colar diretrizes">
  {#if dossie}
    <PainelAnotacoesGestao
      {dossie}
      aplicada={Boolean(passoAnotacoesId)}
      aoAplicar={aplicarAnotacoes}
      aoDesfazer={desfazerAnotacoes}
    />
  {/if}
</SideDrawer>

<SideDrawer bind:open={gavetaAuditoria} title="Auditoria matemática">
  {#if dossie}
    <AuditoriaMatematica {dossie} />
    <RadarInteligencia dados={carregar()} projeto={dossie.projeto} semana={segundaDaSemana(dossie.dataReferencia)} hoje={dossie.dataReferencia} />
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
      <Button variant="primary" type="submit" loading={congelando}>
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

<ToastSalvo texto={avisoSalvo} />

<style>
  .dossie-pagina
  {
    width: 100%;
    max-width: none;
    margin: 0;
    padding: var(--space-12) var(--space-24) var(--space-16);
    display: flex;
    flex-direction: column;
    gap: var(--space-12);
    overflow-x: hidden;
  }

  .corpo-dossie
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-12);
    min-width: 0;
  }

  @media screen
  {
    .em-off
    {
      filter: grayscale(1);
      opacity: 0.4;
    }
  }

  .mes-janela
  {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    font-size: var(--font-size-xs);
    color: var(--color-muted);
  }

  .mes-janela input
  {
    min-height: var(--size-control);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    background: var(--color-canvas);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    padding: var(--space-4) var(--space-8);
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
    gap: var(--space-8);
  }

  .busca-guia
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 14rem;
    margin-left: auto;
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    font-weight: 600;
    color: var(--color-muted);
  }

  .busca-guia input
  {
    min-height: var(--size-control);
    padding: 0 var(--space-8);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    background: var(--color-field);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
  }

  .guia-busca
  {
    margin: 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-muted);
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

  .linha-aviso :global(.icone[data-size='compact']),
  .acoes-utilitarias :global(.icone[data-size='compact'])
  {
    flex-shrink: 0;
    width: var(--size-control);
    height: var(--size-control);
  }

  .texto-fechado
  {
    display: inline-flex;
    align-items: center;
    gap: var(--space-4);
    color: var(--color-ok);
    font-variant-numeric: tabular-nums;
  }

  .visao-cena
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
    width: 100%;
    min-width: 0;
    overflow-x: auto;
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

  .texto-risco
  {
    color: var(--color-danger);
    font-weight: 600;
  }

  .resumo-plano
  {
    display: flex;
    align-items: center;
    min-height: var(--size-control);
    margin: 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
  }

  .acoes-planejamento
  {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: var(--space-12);
    min-width: 0;
    margin-bottom: var(--space-12);
  }

  .acoes-planejamento :global(label.campo) { flex: 0 1 18rem; }

  .abas-visao
  {
    display: flex;
    gap: var(--space-24);
    overflow-x: auto;
    border-bottom: 1px solid var(--color-line);
  }

  .abas-visao button
  {
    flex: none;
    min-height: var(--space-40);
    padding: 0;
    border: 0;
    border-bottom: 2px solid transparent;
    border-radius: 0;
    background: transparent;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    cursor: pointer;
  }

  .abas-visao button[aria-pressed='true']
  {
    border-bottom-color: var(--color-ink);
    color: var(--color-ink);
    font-weight: 600;
  }

  .abas-visao button:focus-visible
  {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }

  .filtro-tabela { max-width: 20rem; }

  .lista-inativos
  {
    margin: 0;
    padding: 0 0 var(--space-12);
    list-style: none;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--space-4) var(--space-12);
  }

  .rodape-detalhes
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .resumo-gaveta
  {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: var(--size-control);
    gap: var(--space-12);
    border-top: 1px solid var(--color-line);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    color: var(--color-ink);
    cursor: pointer;
  }

  .meta-gaveta
  {
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  .corpo-gaveta
  {
    padding: var(--space-8);
  }

  .conteudo-demandas
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
    padding: var(--space-4) 0;
  }

  .area-mesa
  {
    width: 100%;
    min-width: 0;
  }

  .tabela-scroll
  {
    width: 100%;
    overflow-x: auto;
  }

  .tabela-executiva
  {
    width: 100%;
    border-collapse: collapse;
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-ink);
  }

  .tabela-executiva th,
  .tabela-executiva td
  {
    height: var(--size-control);
    padding: 0 var(--space-8);
    border-bottom: 1px solid var(--color-line);
    text-align: left;
    vertical-align: middle;
    white-space: nowrap;
  }

  .tabela-executiva th
  {
    position: sticky;
    top: 0;
    background: var(--color-surface);
    font-size: var(--font-size-label);
    font-weight: 600;
    letter-spacing: normal;
    text-transform: none;
    color: var(--color-muted);
  }

  .titulo-demanda
  {
    max-width: 340px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .controle-tabela
  {
    max-width: 160px;
    min-height: var(--size-control);
    padding: 0 var(--space-4);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    background: var(--color-field);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
  }

  .controle-horas { width: 64px; }

  .linha-alerta { background: var(--color-hover); }
  .linha-inativa { opacity: 0.58; }
  .titulo-secao-detalhe
  {
    margin: 0;
    padding-bottom: var(--space-4);
    border-bottom: 1px solid var(--color-line);
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    font-weight: 600;
  }

  .menu-acoes { position: relative; }

  .painel-acoes
  {
    position: absolute;
    top: calc(100% + var(--space-4));
    right: 0;
    z-index: var(--z-overlay);
    display: grid;
    gap: var(--space-4);
    min-width: 220px;
    padding: var(--space-8);
    border: 1px solid var(--color-line);
    background: var(--color-canvas);
  }

  .item-menu,
  .secao-pdf
  {
    display: flex;
    align-items: center;
    gap: var(--space-8);
    min-height: var(--size-control);
    padding: var(--space-4);
    border: 0;
    background: transparent;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    text-align: left;
  }

  .gaveta-pdf
  {
    display: grid;
    grid-template-columns: 340px minmax(0, 1fr);
    gap: var(--space-24);
    align-items: start;
  }

  .lado-pdf
  {
    position: sticky;
    top: 0;
    display: flex;
    flex-direction: column;
    height: calc(100dvh - var(--space-48) - var(--space-32));
    min-width: 0;
  }

  .aba-pdf
  {
    flex: 1 1 auto;
    min-height: 0;
    overflow: hidden auto;
    padding: var(--space-12) var(--space-8) var(--space-12) 0;
  }

  .rodape-pdf
  {
    display: flex;
    align-items: center;
    gap: var(--space-8);
    padding-top: var(--space-12);
    border-top: 1px solid var(--color-line);
  }

  .rodape-pdf :global(button:first-child) { flex: 1; }

  .aviso-pdf
  {
    margin: 0 0 var(--space-12);
    color: var(--color-muted);
    font-size: var(--font-size-label);
  }

  .aviso-pdf button
  {
    min-height: var(--space-32);
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--color-ink);
    font: inherit;
    text-decoration: underline;
    cursor: pointer;
  }

  .presets-pdf
  {
    display: flex;
    gap: var(--space-8);
    margin-bottom: var(--space-8);
  }

  .opcoes-pdf
  {
    display: grid;
    gap: var(--space-4);
  }

  .item-menu:focus-visible
  {
    outline: none;
    box-shadow: var(--shadow-focus);
  }

  .mono
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    font-variant-numeric: tabular-nums;
  }

  .lista-leitura
  {
    margin: 0;
    padding-left: var(--space-16);
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    color: var(--color-ink);
  }

  .form-drawer
  {
    display: grid;
    gap: var(--space-16);
  }

  .texto-drawer
  {
    margin: 0;
    color: var(--color-muted);
    font-size: var(--font-size-ui);
    line-height: 1.5;
    overflow-wrap: anywhere;
  }

  .campo-drawer
  {
    display: grid;
    gap: var(--space-4);
    font-size: var(--font-size-ui);
    font-weight: 600;
  }

  .campo-drawer input
  {
    box-sizing: border-box;
    width: 100%;
    min-height: 40px;
    padding: 0 var(--space-12);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    background: var(--color-field);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-md);
    font-weight: 400;
  }

  .campo-drawer input:focus-visible
  {
    border-color: var(--color-accent);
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
    display: grid;
    gap: var(--space-8);
    padding: var(--space-12) 0;
    border-bottom: 1px solid var(--color-line);
  }

  .topo-revisao,
  .rodape-revisao
  {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-12);
  }

  .topo-revisao .cel-mono { flex: none; }

  .rodape-revisao { align-items: center; }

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

  @media (width <= 1024px)
  {
    .lista-inativos { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }

  @media (width <= 960px)
  {
    .busca-guia { margin-left: 0; }
  }

  @media (width <= 620px)
  {
    .gaveta-pdf,
    .lista-inativos { grid-template-columns: minmax(0, 1fr); }
    .lado-pdf
    {
      position: static;
      height: auto;
    }
    .aba-pdf { max-height: 60dvh; }
    .acoes-planejamento { align-items: stretch; flex-direction: column; }
    .acoes-planejamento :global(label.campo) { flex: none; }
    .abas-visao { gap: var(--space-16); }
  }</style>
