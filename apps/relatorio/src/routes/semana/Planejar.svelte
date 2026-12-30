<script lang="ts">
  import { agoraLocal, estaConcluido, fotoVazia, lerCards, lerCsvDemandas, mesclarNaFoto, somarDias, type CardSnapshot, type LinhaHistorico, type Snapshot } from '@supervisao/core';
  import type { Dados, GovernancaSemana } from '#lib/armazenamento.ts';
  import { lerColagem } from '#lib/colagem.ts';
  import type { EtapaItem } from '#lib/governanca.ts';
  import { criaCicloDependencia } from '#lib/governanca/impactoSemana.ts';
  import { linhaDoExtrato } from '#lib/governanca.ts';
  import { acharModelo, blocosDoRelatorio, chaveDoRelatorio } from '#lib/modelos.ts';
  import { lerImagem } from '#lib/ocr.ts';
  import { baixarPdf } from '#lib/pdf.ts';
  import { contextoDoRelatorio, dataCurta, periodoDaSemana } from '#lib/semana.ts';
  import { painelExecutivo } from '#lib/textosExecutivo.ts';
  import { Button, DataTable, EmptyState, Icon, Input, MetricBar, SegmentedControl, Select, SideDrawer, StatusLozenge } from '#lib/ui/index.ts';
  import { fotosDoProjeto, horasDaDemanda } from '#lib/visao.ts';
  import { comPrazoDoAvant } from '#lib/prazoAvant.ts';
  import
  {
    RECOMENDACAO_FATIAR, bufferPeloHistorico, calibracao, capacidadeComBuffer, rightSizing, sugerirPrazoSLE, wipPorPessoa,
    type ConfigFluxo, type MapaSle,
  } from '#lib/fluxo/motorFluxo.ts';
  import { analisarExcedente } from '#lib/previsao/analiseTempo.ts';
  import { consolidarMemoriaProjeto, registrarMemoriaSemana, resumirMemoriaAcumulada } from '#lib/previsao/memoriaHistorica.ts';
  import { calcularMarkovAtraso, estimarRiscoMarkovCard } from '#lib/previsao/motorProbabilistico.ts';
  import { carregarGitMd, correlacionarDemanda, parseMarkdownGit, salvarGitMd, type ItemGitMd } from '#lib/correlacao/motorCorrelacao.ts';
  import { interpretarComandosSemana, type PropostaComando } from '#lib/semana/interpretadorSemana.ts';
  import BlocoCorrelacao from './BlocoCorrelacao.svelte';
  import { aplicarEtapas, etapasVisiveis } from './etapas.ts';
  import GavetaSimulador from './GavetaSimulador.svelte';
  import
  {
    CAUSAS_RAPIDAS, OPCOES_CAUSA, OPCOES_CATEGORIA, OPCOES_PRIORIDADE, chaveDoCard, chaveUnicaCard, compararPrioridadeEPrazo,
    donoDoCard, formatarHoras, normalizarTexto, numeroDe, prazoCsvDoCard,
  } from './planejarHelpers.ts';

  let {
    dados,
    semana,
    projeto,
    foto,
    cards,
    historico,
    metaPdi,
    capacidadeTotal,
    sle,
    config,
    hoje,
    avisoLeitura,
    garantirGov,
    publicarGov,
    gravarAgora,
  }: {
    dados: Dados;
    semana: string;
    projeto: string;
    foto: Snapshot | undefined;
    cards: CardSnapshot[];
    historico: LinhaHistorico[];
    metaPdi: number;
    capacidadeTotal: number;
    sle: MapaSle;
    config: ConfigFluxo;
    hoje: string;
    avisoLeitura: string;
    garantirGov: () => GovernancaSemana;
    publicarGov: () => void;
    gravarAgora: () => void | Promise<void>;
  } = $props();

  const gov = $derived<GovernancaSemana>(dados.governancaSemanal?.[semana] ?? {});
  const pessoas = $derived(dados.pessoas.filter((pessoa) => !pessoa.removidaDaOrganizacao));
  const abertas = $derived(aplicarEtapas(cards.filter((card) => !estaConcluido(card)), gov));
  const capacidades = $derived(pessoas.map((pessoa) => capacidadeComBuffer(pessoa, abertas, config)));
  const wips = $derived(new Map(wipPorPessoa(cards, pessoas, config.wipMax).map((wip) => [wip.pessoaId, wip])));
  const calibrar = $derived(calibracao(dados.governancaSemanal, somarDias(semana, -7), config));
  const dono = donoDoCard;
  const nome = (id?: string) => dados.pessoas.find((pessoa) => pessoa.id === id)?.nome ?? id ?? 'Sem responsável';
  const prazoCsv = prazoCsvDoCard;
  const prazoSle = (card: CardSnapshot) => sugerirPrazoSLE(card.sistema, card.abertura && card.abertura > semana ? card.abertura : semana, sle);
  const linhas = $derived([...abertas]
    .sort((a, b) => compararPrioridadeEPrazo(a, b, gov))
    .map((card) => ({ card, sugerido: prazoSle(card), tamanho: rightSizing(card, sle, config) })));
  const riscos = $derived(linhas.filter(({ card, sugerido, tamanho }) =>
  {
    const assumido = (gov.prazoAssumido?.[card.codigo] ?? prazoCsv(card) ?? '').slice(0, 10);
    return tamanho.fatiar || (!!assumido && assumido < sugerido);
  }));
  const horas = formatarHoras;
  const codigosRisco = $derived(new Set(riscos.map(({ card }) => card.codigo)));
  const excedente = $derived(analisarExcedente(abertas, gov.extrato, dados.pessoas));
  const codigosExcedente = $derived(new Set([
    ...excedente.codigosExcedente.map((c) => c.trim().toUpperCase()),
    ...Object.keys(gov.excedentePorItem ?? {}).map((c) => c.trim().toUpperCase()),
  ]));
  const cardsExcedentes = $derived(abertas.filter((card) => codigosExcedente.has(card.codigo.trim().toUpperCase())));
  const memoriaProjeto = $derived(consolidarMemoriaProjeto(dados, projeto));
  const memoriaResumo = $derived(resumirMemoriaAcumulada(memoriaProjeto));
  const markovProjeto = $derived(calcularMarkovAtraso({
    historico,
    cardsAbertos: abertas,
    wipAtual: abertas.length,
    wipMeta: Math.max(1, pessoas.length) * Math.max(1, config.wipMax),
    excedenteHoras: excedente.totalHoras,
    excedenteCards: excedente.totalCards,
    capacidadeTotal,
    memoriaResumo,
  }));
  let filtroPessoa = $state('todos');
  let filtroRisco = $state('todas');
  let buscaTabela = $state('');
  let ordenacaoTabela = $state<'padrao' | 'previsao' | 'risco' | 'excedente'>('padrao');
  const opcoesOrdenacaoTabela = [
    { id: 'padrao', label: 'Prioridade (padrão)' },
    { id: 'previsao', label: 'Previsão / data' },
    { id: 'risco', label: 'Maior risco / conflito' },
    { id: 'excedente', label: 'Dependência / pós-fechamento' },
  ];
  const opcoesPessoa = $derived([
    { id: 'todos', label: 'Todos' },
    ...pessoas
      .filter((pessoa) => linhas.some(({ card }) => dono(card) === pessoa.id))
      .map((pessoa) => ({ id: pessoa.id, label: pessoa.nome.split(' ')[0] ?? pessoa.nome })),
  ]);
  const visiveis = $derived.by(() =>
  {
    const termo = normalizarTexto(buscaTabela);
    const filtradas = linhas.filter(({ card }) =>
    {
      const pessoaOk = filtroPessoa === 'todos' || dono(card) === filtroPessoa;
      if (!pessoaOk) return false;
      if (filtroRisco === 'riscos' && !codigosRisco.has(card.codigo)) return false;
      if (filtroRisco === 'excedentes' && !codigosExcedente.has(card.codigo.trim().toUpperCase())) return false;
      if (termo)
      {
        const alvo = normalizarTexto(`${card.codigo} ${card.titulo ?? ''} ${card.assunto ?? ''} ${nome(dono(card))} ${card.sistema ?? ''}`);
        if (!alvo.includes(termo)) return false;
      }
      return true;
    });
    if (ordenacaoTabela === 'padrao') return filtradas;
    return [...filtradas].sort((a, b) =>
    {
      if (ordenacaoTabela === 'previsao')
      {
        const da = (gov.prazoAssumido?.[a.card.codigo] ?? prazoCsv(a.card) ?? a.sugerido).slice(0, 10);
        const db = (gov.prazoAssumido?.[b.card.codigo] ?? prazoCsv(b.card) ?? b.sugerido).slice(0, 10);
        return da.localeCompare(db) || compararPrioridadeEPrazo(a.card, b.card, gov);
      }
      if (ordenacaoTabela === 'risco')
      {
        const pesoRisco = (item: (typeof filtradas)[number]) =>
          (codigosRisco.has(item.card.codigo) ? 4 : 0)
          + (item.tamanho.fatiar ? 2 : 0)
          + (codigosExcedente.has(item.card.codigo.trim().toUpperCase()) ? 2 : 0)
          + (gov.dependenciaPorItem?.[item.card.codigo] ? 1 : 0);
        return pesoRisco(b) - pesoRisco(a) || compararPrioridadeEPrazo(a.card, b.card, gov);
      }
      const pesoExcDep = (item: (typeof filtradas)[number]) =>
        (codigosExcedente.has(item.card.codigo.trim().toUpperCase()) ? 3 : 0)
        + (gov.dependenciaPorItem?.[item.card.codigo] ? 2 : 0);
      return pesoExcDep(b) - pesoExcDep(a) || compararPrioridadeEPrazo(a.card, b.card, gov);
    });
  });
  const opcoesFiltroLista = $derived([
    { id: 'todas', label: 'Todas' },
    { id: 'riscos', label: `Só riscos de prazo (${riscos.length})` },
    ...(excedente.extratoCongelado || cardsExcedentes.length ? [{ id: 'excedentes', label: `Só pós-fechamento (${cardsExcedentes.length})` }] : []),
  ]);
  const colunasRepriorizar = [
    { id: 'codigo', label: 'Card', kind: 'code' as const },
    { id: 'demanda', label: 'Demanda', kind: 'text' as const },
    { id: 'pessoa', label: 'Quem', kind: 'text' as const },
    { id: 'horas', label: 'Horas', kind: 'metric' as const },
    { id: 'motivo', label: 'Por que repriorizar', kind: 'text' as const },
  ];
  const linhasRepriorizar = $derived(excedente.repriorizar.map((item) => ({
    id: item.codigo,
    deviation: true,
    cells: {
      codigo: item.codigo,
      demanda: item.titulo,
      pessoa: item.responsavel,
      horas: item.horas ? `${horas(item.horas)}h` : '-',
      motivo: item.motivo,
    },
  })));
  let aberta = $state('');
  let selecionadasTabela = $state<string[]>([]);
  let gavetaDemanda = $state(false);
  let gavetaCapacidade = $state(false);
  let rascunhoBufferPct = $state('');
  let rascunhoWipMax = $state('');
  let rascunhoHorasPessoa = $state<Record<string, string>>({});
  let rascunhoBufferPessoa = $state<Record<string, string>>({});
  let gavetaAdicionar = $state(false);
  let simuladorAberto = $state(false);
  let gavetaAjuda = $state(false);
  let pessoaAbertaId = $state('');
  let gavetaPessoa = $state(false);
  let capacidadeAberta = $state(true);
  let tabelaAberta = $state(true);
  const planejamentoFechado = $derived(!!gov.extrato && (!!gov.extratoSegundaApresentado || !!gov.revisaoSextaFeita));

  const pessoaSelecionada = $derived.by(() =>
  {
    if (!pessoaAbertaId) return undefined;
    const cap = capacidades.find((p) => p.pessoaId === pessoaAbertaId);
    if (!cap) return undefined;
    const wip = wips.get(pessoaAbertaId);
    const codigosWip = new Set((wip?.codigos ?? []).map((c) => c.toUpperCase()));
    const daPessoa = linhas.filter(({ card }) => dono(card) === pessoaAbertaId);
    const emParalelo = daPessoa.filter(({ card }) => codigosWip.has(card.codigo.toUpperCase()));
    const filaRestante = daPessoa.filter(({ card }) => !codigosWip.has(card.codigo.toUpperCase()));
    return { capacidade: cap, wip, emParalelo, filaRestante };
  });

  function abrirPessoa(pessoaId: string)
  {
    pessoaAbertaId = pessoaId;
    gavetaPessoa = true;
  }

  let modoAdicionar = $state<'manual' | 'print' | 'csv'>('manual');
  let novaCodigo = $state('');
  let novaTitulo = $state('');
  let novaResponsavel = $state('');
  let novaCategoria = $state<'Suporte' | 'Ajustes' | 'Sistema'>('Sistema');
  let novaPrioridade = $state('Normal');
  let novaHoras = $state('');
  let novaPrazo = $state('');
  let erroAdicionar = $state('');
  let lendoPrint = $state(false);
  let progressoPrint = $state(0);
  let inputArquivoPrint = $state<HTMLInputElement>();
  let inputArquivoCsv = $state<HTMLInputElement>();
  let avisoImportacao = $state('');
  let lidosImportacao = $state<CardSnapshot[]>([]);
  let arrastandoArquivo = $state(false);
  let mostrarAnteriores = $state(false);
  let desmarcadosImportacao = $state<string[]>([]);
  let marcadosAnteriores = $state<string[]>([]);
  let marcadosProvaveis = $state<string[]>([]);

  type DiffImportacao = {
    card: CardSnapshot;
    tipo: 'novo' | 'alterado' | 'igual' | 'anterior';
    mudancas: string[];
  };

  const demandasNoPlano = $derived.by(() =>
  {
    const ids = new Set<string>();
    for (const card of [...(foto?.cards ?? []), ...cards])
    {
      const chave = chaveDoCard(card);
      if (chave) ids.add(chave);
    }
    for (const linha of gov.extrato?.linhas ?? [])
    {
      const chave = chaveUnicaCard(linha.codigo, linha.titulo);
      if (chave) ids.add(chave);
    }
    return ids.size;
  });

  const historicoAnteriorProjeto = $derived.by(() =>
  {
    const chaves = new Set<string>();
    const registrar = (codigo?: string, titulo?: string) =>
    {
      const chave = chaveUnicaCard(codigo, titulo);
      if (chave) chaves.add(chave);
    };
    const projetoAlvo = (projeto || dados.prefixo || 'DEV').toUpperCase();
    for (const item of fotosDoProjeto(dados, projeto, true))
    {
      if (item === foto) continue;
      for (const card of item.cards ?? []) registrar(card.codigo, card.titulo ?? card.assunto);
    }
    for (const registro of dados.registros)
    {
      if ((registro.pasta ?? dados.prefixo ?? 'DEV').toUpperCase() !== projetoAlvo) continue;
      for (const card of registro.snapshots ?? []) registrar(card.codigo, card.titulo ?? card.assunto);
    }
    for (const [sem, g] of Object.entries(dados.governancaSemanal ?? {}))
    {
      if (sem === semana) continue;
      for (const linha of g.extrato?.linhas ?? []) registrar(linha.codigo, linha.titulo);
    }
    return chaves;
  });

  const diffImportacao = $derived.by<DiffImportacao[]>(() =>
  {
    const existentes = new Map<string, CardSnapshot>();
    for (const linha of gov.extrato?.linhas ?? [])
    {
      const card: CardSnapshot = {
        codigo: linha.codigo,
        titulo: linha.titulo,
        responsaveis: linha.responsavel && linha.responsavel !== 'Sem responsável' ? [linha.responsavel] : [],
        origens: ['demandas'],
        ...(linha.responsavel && linha.responsavel !== 'Sem responsável' ? { responsavelEtapaAtual: linha.responsavel } : {}),
        ...(linha.prioridade ? { prioridadeCard: linha.prioridade } : {}),
        ...(linha.prazo ? { vencimento: linha.prazo } : {}),
        ...(linha.horas ? { horasEstimadas: linha.horas } : {}),
      };
      const chave = chaveUnicaCard(linha.codigo, linha.titulo);
      if (chave) existentes.set(chave, card);
    }
    // A leitura corrente vence o snapshot de segunda para os campos que mudaram depois do congelamento.
    for (const card of [...(foto?.cards ?? []), ...cards])
    {
      const chave = chaveDoCard(card);
      if (chave) existentes.set(chave, card);
    }
    return [...lidosImportacao]
      .filter((card) => !estaConcluido(card))
      .sort((a, b) => compararPrioridadeEPrazo(a, b, gov))
      .map((card) =>
      {
        const chave = chaveDoCard(card);
        const atual = chave ? existentes.get(chave) : undefined;
        if (!atual)
        {
          if (chave && historicoAnteriorProjeto.has(chave))
          {
            return { card, tipo: 'anterior' as const, mudancas: ['Semana anterior'] };
          }
          return { card, tipo: 'novo' as const, mudancas: ['Novo card'] };
        }
        const mudancas: string[] = [];
        const prazoAtual = (prazoCsv(atual) ?? '').slice(0, 10);
        const prazoNovo = (prazoCsv(card) ?? '').slice(0, 10);
        if (prazoNovo && prazoNovo !== prazoAtual)
        {
          mudancas.push(`Prazo ${prazoAtual ? dataCurta(prazoAtual) : 'sem prazo'} → ${dataCurta(prazoNovo)}`);
        }
        const prioAtual = atual.prioridadeCard ?? '';
        const prioNova = card.prioridadeCard ?? '';
        if (prioNova && prioNova !== prioAtual)
        {
          mudancas.push(`Prioridade ${prioAtual || '-'} → ${prioNova}`);
        }
        const donoAtual = dono(atual) ?? '';
        const donoNovo = dono(card) ?? '';
        if (donoNovo && nome(donoNovo).trim().toLocaleLowerCase('pt-BR') !== nome(donoAtual).trim().toLocaleLowerCase('pt-BR'))
        {
          mudancas.push(`Responsável ${nome(donoAtual)} → ${nome(donoNovo)}`);
        }
        const horasAtual = horasDaDemanda(atual);
        const horasNova = horasDaDemanda(card);
        if (horasNova > 0 && horasNova !== horasAtual)
        {
          mudancas.push(`Horas ${horasAtual ? `${horas(horasAtual)}h` : '-'} → ${horas(horasNova)}h`);
        }
        return { card, tipo: mudancas.length ? 'alterado' as const : 'igual' as const, mudancas };
      });
  });

  const novosEAlterados = $derived(diffImportacao.filter((d) => d.tipo === 'novo' || d.tipo === 'alterado'));
  const itensAnteriores = $derived(diffImportacao.filter((d) => d.tipo === 'anterior'));
  const iguaisImportacao = $derived(diffImportacao.filter((d) => d.tipo === 'igual'));
  const selecionadasParaAdicionar = $derived([
    ...novosEAlterados.filter((item) => !desmarcadosImportacao.includes(chaveDoCard(item.card))),
    ...itensAnteriores.filter((item) => marcadosAnteriores.includes(chaveDoCard(item.card))),
  ]);
  const provaveisConcluidos = $derived.by(() =>
  {
    if (!lidosImportacao.length) return [] as CardSnapshot[];
    const chavesLidas = new Set(lidosImportacao.map((c) => chaveDoCard(c)).filter(Boolean));
    return abertas.filter((card) =>
    {
      const chave = chaveDoCard(card);
      return !!chave && !chavesLidas.has(chave);
    });
  });

  function alternarProvavel(codigo: string)
  {
    marcadosProvaveis = marcadosProvaveis.includes(codigo)
      ? marcadosProvaveis.filter((item) => item !== codigo)
      : [...marcadosProvaveis, codigo];
  }

  function alternarTodosProvaveis()
  {
    if (marcadosProvaveis.length === provaveisConcluidos.length) marcadosProvaveis = [];
    else marcadosProvaveis = provaveisConcluidos.map((c) => c.codigo);
  }

  function alternarImportacao(chave: string)
  {
    desmarcadosImportacao = desmarcadosImportacao.includes(chave)
      ? desmarcadosImportacao.filter((item) => item !== chave)
      : [...desmarcadosImportacao, chave];
  }

  function alternarAnterior(chave: string)
  {
    marcadosAnteriores = marcadosAnteriores.includes(chave)
      ? marcadosAnteriores.filter((item) => item !== chave)
      : [...marcadosAnteriores, chave];
  }

  const opcoesResponsavel = $derived([
    { id: '', label: 'Sem responsável' },
    ...pessoas.map((p) => ({ id: p.id, label: p.nome })),
  ]);

  const selecionada = $derived(linhas.find(({ card }) => card.codigo === aberta));
  const colunas = [
    { id: 'codigo', label: 'Card', kind: 'code' as const },
    { id: 'demanda', label: 'Demanda', kind: 'text' as const },
    { id: 'pessoa', label: 'Quem', kind: 'text' as const },
    { id: 'prioridade', label: 'Prioridade', kind: 'text' as const },
    { id: 'horas', label: 'Horas', kind: 'metric' as const },
    { id: 'previsao', label: 'Previsão', kind: 'date' as const },
    { id: 'escopo', label: 'Escopo', kind: 'text' as const },
  ];
  const tabela = $derived(visiveis.map(({ card, sugerido, tamanho }) =>
  {
    const ehExc = codigosExcedente.has(card.codigo.toUpperCase());
    const assumido = (gov.prazoAssumido?.[card.codigo] ?? prazoCsv(card) ?? '').slice(0, 10);
    const prazoApertado = !!assumido && assumido < sugerido;
    const escopoTexto = tamanho.fatiar ? 'Dividir tarefa' : prazoApertado ? 'Prazo apertado' : 'Dentro da semana';
    return {
      id: card.codigo,
      deviation: !ehExc && codigosRisco.has(card.codigo),
      ...(ehExc ? { tone: 'warn' as const, badge: { column: 'escopo', label: 'Excedente', tone: 'warn' as const } } : {}),
      selected: card.codigo === aberta,
      cells: {
        codigo: card.codigo,
        demanda: card.titulo || card.assunto || 'Sem título',
        pessoa: nome(dono(card)),
        prioridade: card.prioridadeCard || '-',
        horas: horasDaDemanda(card) ? `${horas(horasDaDemanda(card))}h` : '-',
        previsao: dataCurta(sugerido),
        escopo: ehExc ? (tamanho.fatiar ? 'Dividir tarefa' : '') : escopoTexto,
      },
    };
  }));

  function abrirDemanda(codigo: string)
  {
    aberta = codigo;
    buscaDependencia = '';
    buscaImpactados = '';
    gavetaDemanda = true;
  }

  function abrirAdicionarDemanda()
  {
    novaCodigo = '';
    novaTitulo = '';
    novaResponsavel = pessoas[0]?.id ?? '';
    novaCategoria = 'Sistema';
    novaPrioridade = 'Normal';
    novaHoras = '';
    novaPrazo = somarDias(semana, 4);
    erroAdicionar = '';
    avisoImportacao = '';
    lidosImportacao = [];
    arrastandoArquivo = false;
    mostrarAnteriores = false;
    desmarcadosImportacao = [];
    marcadosAnteriores = [];
    marcadosProvaveis = [];
    modoAdicionar = 'manual';
    gavetaAdicionar = true;
  }

  function proximoCodigoManual(): string
  {
    const pref = (projeto || dados.prefixo || 'DEV').toUpperCase();
    const existentes = new Set(cards.map((c) => c.codigo.toUpperCase()));
    let n = cards.length + 1;
    while (existentes.has(`${pref}-M${n}`)) n += 1;
    return `${pref}-M${n}`;
  }

  function inserirDemandasNaSemana(novos: CardSnapshot[])
  {
    if (!novos.length) return;
    const sextaSemana = somarDias(semana, 4);
    const dataAlvo = hoje >= semana && hoje <= sextaSemana ? hoje : semana;
    const pastaAlvo = (projeto || dados.prefixo || 'DEV').toUpperCase();
    const fotoNaSemana = !!foto && foto.data >= semana && foto.data <= sextaSemana;
    const indice = fotoNaSemana
      ? dados.fotos.findIndex((f) => f === foto || (f.data === foto.data && (f.pasta ?? dados.prefixo ?? 'DEV').toUpperCase() === pastaAlvo))
      : dados.fotos.findIndex((f) => f.data === dataAlvo && (f.pasta ?? dados.prefixo ?? 'DEV').toUpperCase() === pastaAlvo);

    if (indice >= 0)
    {
      const atualizada = mesclarNaFoto(dados.fotos[indice]!, {}, novos, [], { pasta: projeto });
      dados.fotos = dados.fotos.map((item, i) => (i === indice ? atualizada : item));
    }
    else
    {
      const base: Snapshot = foto
        ? { ...foto, data: dataAlvo, pasta: projeto, cards: [...(foto.cards ?? [])] }
        : { ...fotoVazia(dataAlvo), pasta: projeto };
      const criada = mesclarNaFoto(base, {}, novos, [], { pasta: projeto });
      dados.fotos = [...dados.fotos, criada];
    }

    if (planejamentoFechado || !!gov.extrato)
    {
      const g = garantirGov();
      const mapaExc = { ...(g.excedentePorItem ?? {}) };
      for (const item of novos)
      {
        const cod = item.codigo.trim().toUpperCase();
        if (cod && !mapaExc[cod]) mapaExc[cod] = {};
      }
      g.excedentePorItem = mapaExc;
      publicarGov();
    }

    filtroPessoa = 'todos';
    filtroRisco = 'todas';
    buscaTabela = '';
    void gravarAgora();
  }

  function concluirDemandasEmMassa(codigos: string[])
  {
    const setAlvo = new Set(codigos.map((c) => c.trim().toUpperCase()).filter(Boolean));
    if (!setAlvo.size) return;
    const sextaSemana = somarDias(semana, 4);
    const dataAlvo = hoje >= semana && hoje <= sextaSemana ? hoje : semana;
    const pastaAlvo = (projeto || dados.prefixo || 'DEV').toUpperCase();
    const fotoNaSemana = !!foto && foto.data >= semana && foto.data <= sextaSemana;
    const indice = fotoNaSemana
      ? dados.fotos.findIndex((f) => f === foto || (f.data === foto.data && (f.pasta ?? dados.prefixo ?? 'DEV').toUpperCase() === pastaAlvo))
      : dados.fotos.findIndex((f) => f.data === dataAlvo && (f.pasta ?? dados.prefixo ?? 'DEV').toUpperCase() === pastaAlvo);

    const marcar = (lista: CardSnapshot[]): CardSnapshot[] =>
      lista.map((c) => (setAlvo.has(c.codigo.trim().toUpperCase())
        ? { ...c, situacao: 'concluido', statusCard: 'Concluído', concluidoEm: hoje }
        : c));

    if (indice >= 0)
    {
      const snap = dados.fotos[indice]!;
      const atualizada: Snapshot = { ...snap, cards: marcar(snap.cards ?? []) };
      dados.fotos = dados.fotos.map((item, i) => (i === indice ? atualizada : item));
    }
    else if (foto)
    {
      const criada: Snapshot = { ...foto, data: dataAlvo, pasta: projeto, cards: marcar(foto.cards ?? []) };
      dados.fotos = [...dados.fotos, criada];
    }

    selecionadasTabela = selecionadasTabela.filter((id) => !setAlvo.has(id.trim().toUpperCase()));
    void gravarAgora();
  }

  function salvarDemandaManual()
  {
    erroAdicionar = '';
    const tituloLimpo = novaTitulo.trim();
    if (!tituloLimpo)
    {
      erroAdicionar = 'Informe o título da demanda.';
      return;
    }
    const codigoFinal = novaCodigo.trim().toUpperCase() || proximoCodigoManual();
    const horasNum = numeroDe(novaHoras);
    const card: CardSnapshot = {
      codigo: codigoFinal,
      titulo: tituloLimpo,
      assunto: tituloLimpo,
      sistema: novaCategoria,
      prioridadeCard: novaPrioridade,
      statusCard: 'Planejado',
      situacao: 'a_iniciar',
      abertura: hoje,
      origens: ['demandas'],
      responsaveis: novaResponsavel ? [novaResponsavel] : [],
      ...(novaResponsavel ? { responsavelEtapaAtual: novaResponsavel } : {}),
      ...(horasNum !== undefined ? { horasEstimadas: horasNum, origemHoras: 'manual' as const } : {}),
      ...(novaPrazo ? { vencimento: novaPrazo, previsao: novaPrazo } : {}),
    };
    inserirDemandasNaSemana([card]);
    tabelaAberta = true;
    gavetaAdicionar = false;
  }

  function acumularLidos(encontrados: CardSnapshot[], origemLabel: string)
  {
    if (!encontrados.length)
    {
      avisoImportacao = `Nenhuma demanda reconhecida neste ${origemLabel}.`;
      return;
    }
    const mapa = new Map<string, CardSnapshot>();
    for (const item of [...lidosImportacao, ...encontrados])
    {
      const chave = chaveDoCard(item);
      if (chave) mapa.set(chave, item);
    }
    lidosImportacao = [...mapa.values()];
    avisoImportacao = `${lidosImportacao.length} ${lidosImportacao.length === 1 ? 'demanda lida' : 'demandas lidas'}. Confira as diferenças abaixo antes de adicionar.`;
  }

  function aplicarTextoLido(texto: string)
  {
    const encontrados = lerCards(texto, {
      prefixo: projeto || dados.prefixo || 'DEV',
      pessoas: dados.pessoas,
      hoje,
      regrasDescarte: dados.regrasDescarte,
      codigosConhecidos: cards.map((c) => c.codigo),
    });
    acumularLidos(encontrados.filter((c) => !estaConcluido(c)), 'print');
  }

  async function processarImagensPrint(arquivos: Blob[])
  {
    if (!arquivos.length) return;
    lendoPrint = true;
    progressoPrint = 0;
    erroAdicionar = '';
    avisoImportacao = 'Lendo print... na primeira vez pode levar alguns segundos.';
    try
    {
      for (let i = 0; i < arquivos.length; i++)
      {
        const texto = await lerImagem(
          arquivos[i]!,
          (p) => (progressoPrint = (i + p) / arquivos.length),
          projeto || dados.prefixo || 'DEV',
        );
        aplicarTextoLido(texto);
      }
    }
    catch (falha)
    {
      erroAdicionar = `Não consegui ler o print: ${String(falha)}`;
    }
    finally
    {
      lendoPrint = false;
      progressoPrint = 0;
    }
  }

  async function processarCsvArquivos(arquivos: File[])
  {
    if (!arquivos.length) return;
    erroAdicionar = '';
    avisoImportacao = '';
    try
    {
      const encontrados: CardSnapshot[] = [];
      for (const arquivo of arquivos)
      {
        const texto = await arquivo.text();
        const lido = lerCsvDemandas(texto, {
          prefixo: projeto || dados.prefixo || 'DEV',
          pessoas: dados.pessoas,
          hoje,
        });
        encontrados.push(...comPrazoDoAvant(lido.cards, { hoje, pessoas: dados.pessoas }).filter((c) => !estaConcluido(c)));
      }
      acumularLidos(encontrados, 'CSV');
    }
    catch (falha)
    {
      erroAdicionar = `Não consegui ler o CSV: ${String(falha)}`;
    }
  }

  function confirmarDemandasImportadas()
  {
    const paraAdicionar = selecionadasParaAdicionar.map((d) => d.card);
    const paraConcluir = marcadosProvaveis.filter((cod) => provaveisConcluidos.some((c) => c.codigo === cod));
    if (!paraAdicionar.length && !paraConcluir.length) return;
    if (paraAdicionar.length) inserirDemandasNaSemana(paraAdicionar);
    if (paraConcluir.length) concluirDemandasEmMassa(paraConcluir);
    lidosImportacao = [];
    avisoImportacao = '';
    mostrarAnteriores = false;
    desmarcadosImportacao = [];
    marcadosAnteriores = [];
    marcadosProvaveis = [];
    tabelaAberta = true;
    gavetaAdicionar = false;
  }

  function aoArrastarSobre(evento: DragEvent)
  {
    evento.preventDefault();
    arrastandoArquivo = true;
  }

  function aoSairArraste()
  {
    arrastandoArquivo = false;
  }

  function aoSoltarPrint(evento: DragEvent)
  {
    evento.preventDefault();
    arrastandoArquivo = false;
    const imagens = [...(evento.dataTransfer?.files ?? [])].filter((arquivo) => arquivo.type.startsWith('image/'));
    if (imagens.length) void processarImagensPrint(imagens);
  }

  function aoSoltarCsv(evento: DragEvent)
  {
    evento.preventDefault();
    arrastandoArquivo = false;
    const arquivos = [...(evento.dataTransfer?.files ?? [])].filter((arquivo) => /\.csv$/i.test(arquivo.name) || arquivo.type.includes('csv') || arquivo.type === 'text/plain');
    if (arquivos.length) void processarCsvArquivos(arquivos);
  }

  $effect(() =>
  {
    if (!gavetaAdicionar || modoAdicionar !== 'print') return;
    const aoColar = (evento: ClipboardEvent) =>
    {
      const colado = lerColagem(evento);
      if (!colado) return;
      evento.preventDefault();
      if (colado.tipo === 'imagem') void processarImagensPrint([colado.imagem]);
      else aplicarTextoLido(colado.texto);
    };
    window.addEventListener('paste', aoColar);
    return () => window.removeEventListener('paste', aoColar);
  });

  let emitindo = $state(false);
  let erro = $state('');

  function gravarEtapas(codigo: string, lista: EtapaItem[])
  {
    const g = garantirGov();
    g.etapasPorItem = { ...g.etapasPorItem, [codigo]: lista };
    publicarGov();
  }

  function editarEtapa(card: CardSnapshot, indice: number, patch: Partial<EtapaItem>)
  {
    const base = etapasVisiveis(card, gov);
    gravarEtapas(card.codigo, base.map((etapa, i) => (i === indice ? { ...etapa, ...patch } : etapa)));
  }

  let buscaDependencia = $state('');
  let buscaImpactados = $state('');
  let gitMd = $state<ItemGitMd[]>([]);

  $effect(() =>
  {
    gitMd = carregarGitMd(projeto);
  });

  const correlacaoSelecionada = $derived.by(() =>
  {
    if (!selecionada) return undefined;
    const card = selecionada.card;
    return correlacionarDemanda(card, {
      cardsSemana: cards,
      fotosProjeto: fotosDoProjeto(dados, projeto, true),
      gitMd,
      pessoas: dados.pessoas,
      hoje,
      motivoExcedente: gov.excedentePorItem?.[card.codigo]?.motivo,
    });
  });

  async function importarMarkdownGit(arquivos: File[]): Promise<string>
  {
    if (!arquivos.length) return '';
    const novos: ItemGitMd[] = [];
    for (const arquivo of arquivos)
    {
      const texto = await arquivo.text();
      novos.push(...parseMarkdownGit(texto, arquivo.name));
    }
    if (!novos.length) return 'Nenhum bloco reconhecido no arquivo .md.';
    const mapa = new Map<string, ItemGitMd>();
    for (const item of [...gitMd, ...novos]) mapa.set(`${item.origem}:${item.titulo}`, item);
    gitMd = [...mapa.values()];
    salvarGitMd(projeto, gitMd);
    return `${novos.length} ${novos.length === 1 ? 'registro lido' : 'registros lidos'} do Git (.md).`;
  }

  function limparGitMd(): string
  {
    gitMd = [];
    salvarGitMd(projeto, []);
    return 'Histórico .md do Git limpo.';
  }

  function outrasDemandasOrdenadas(cardAtual: CardSnapshot, marcados: string[], scores?: Map<string, number>): CardSnapshot[]
  {
    const termo = normalizarTexto(buscaImpactados);
    const donoAtual = dono(cardAtual);
    const moduloAtual = normalizarTexto(cardAtual.sistema);
    const setMarcados = new Set(marcados);
    const scoreDe = (codigo: string) => scores?.get(codigo.trim().toUpperCase().replace(/\s+/g, '')) ?? 0;
    return abertas
      .filter((item) =>
      {
        if (item.codigo === cardAtual.codigo) return false;
        if (!termo) return true;
        return normalizarTexto(`${item.codigo} ${item.titulo ?? ''} ${item.assunto ?? ''} ${item.sistema ?? ''}`).includes(termo);
      })
      .sort((a, b) =>
      {
        const ma = setMarcados.has(a.codigo) ? 0 : 1;
        const mb = setMarcados.has(b.codigo) ? 0 : 1;
        if (ma !== mb) return ma - mb;
        const sa = scoreDe(a.codigo);
        const sb = scoreDe(b.codigo);
        if (Math.abs(sb - sa) >= 0.05) return sb - sa;
        const pa = (donoAtual && dono(a) === donoAtual) || (moduloAtual && normalizarTexto(a.sistema) === moduloAtual) ? 0 : 1;
        const pb = (donoAtual && dono(b) === donoAtual) || (moduloAtual && normalizarTexto(b.sistema) === moduloAtual) ? 0 : 1;
        if (pa !== pb) return pa - pb;
        return a.codigo.localeCompare(b.codigo, 'pt-BR');
      });
  }

  const todasDemandasProjeto = $derived.by(() =>
  {
    const mapa = new Map<string, { codigo: string; titulo: string }>();
    const registrar = (c: CardSnapshot) =>
    {
      const cod = c.codigo.trim().toUpperCase();
      if (!cod || mapa.has(cod)) return;
      mapa.set(cod, { codigo: cod, titulo: (c.titulo || c.assunto || 'Sem título').trim() });
    };
    for (const c of cards) registrar(c);
    for (const c of foto?.cards ?? []) registrar(c);
    for (const item of fotosDoProjeto(dados, projeto, true))
    {
      for (const c of item.cards ?? []) registrar(c);
    }
    return [...mapa.values()].sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR'));
  });

  function opcoesDependencia(codigoAtual: string): { id: string; label: string }[]
  {
    const atualNorm = codigoAtual.trim().toUpperCase();
    const selecionadaDep = (gov.dependenciaPorItem?.[codigoAtual] ?? '').trim().toUpperCase();
    const termo = normalizarTexto(buscaDependencia);
    const filtradas = todasDemandasProjeto.filter((item) =>
    {
      if (item.codigo === atualNorm) return false;
      if (item.codigo === selecionadaDep) return true;
      if (!termo) return true;
      return normalizarTexto(`${item.codigo} ${item.titulo}`).includes(termo);
    });
    return [
      { id: '', label: 'Nenhuma dependência' },
      ...filtradas.slice(0, 60).map((item) => ({ id: item.codigo, label: `${item.codigo} · ${item.titulo}` })),
    ];
  }

  let erroDependencia = $state('');

  function definirDependencia(codigo: string, dependeDe: string)
  {
    erroDependencia = '';
    const g = garantirGov();
    g.dependenciaPorItem = { ...g.dependenciaPorItem };
    const limpo = dependeDe.trim().toUpperCase();
    if (limpo && criaCicloDependencia(codigo, limpo, gov, cards))
    {
      erroDependencia = `Vínculo bloqueado: ${codigo} depender de ${limpo} criaria ciclo ou inversão.`;
      return;
    }
    if (limpo && limpo !== codigo.trim().toUpperCase()) g.dependenciaPorItem[codigo] = limpo;
    else delete g.dependenciaPorItem[codigo];
    publicarGov();
    gravarAgora();
  }

  function definirExcedenteCampo(codigo: string, campo: 'motivo' | 'impactoTexto', valor: string)
  {
    const g = garantirGov();
    const atual = { ...(g.excedentePorItem?.[codigo] ?? {}) };
    const limpo = valor.trim();
    if (limpo) atual[campo] = valor;
    else delete atual[campo];
    g.excedentePorItem = { ...g.excedentePorItem };
    if (atual.motivo?.trim() || atual.impactoTexto?.trim() || atual.impactados?.length) g.excedentePorItem[codigo] = atual;
    else delete g.excedentePorItem[codigo];
    publicarGov();
    gravarAgora();
  }

  function alternarImpactadoExcedente(codigoExc: string, codigoImpactado: string)
  {
    const g = garantirGov();
    const atual = { ...(g.excedentePorItem?.[codigoExc] ?? {}) };
    const lista = atual.impactados ?? [];
    const prox = lista.includes(codigoImpactado)
      ? lista.filter((c) => c !== codigoImpactado)
      : [...lista, codigoImpactado];
    if (prox.length) atual.impactados = prox;
    else delete atual.impactados;
    g.excedentePorItem = { ...g.excedentePorItem };
    if (atual.motivo?.trim() || atual.impactoTexto?.trim() || atual.impactados?.length) g.excedentePorItem[codigoExc] = atual;
    else delete g.excedentePorItem[codigoExc];
    publicarGov();
    gravarAgora();
  }

  function definirCausa(codigo: string, valor: string)
  {
    const g = garantirGov();
    g.causaPorItem = { ...g.causaPorItem };
    const limpo = valor.trim();
    if (limpo) g.causaPorItem[codigo] = limpo;
    else delete g.causaPorItem[codigo];
    publicarGov();
    gravarAgora();
  }

  function definirPrazo(codigo: string, valor: string)
  {
    const g = garantirGov();
    g.prazoAssumido = { ...g.prazoAssumido };
    if (valor) g.prazoAssumido[codigo] = valor;
    else delete g.prazoAssumido[codigo];
    publicarGov();
  }

  function marcarFatiar(codigo: string, valor: boolean)
  {
    const g = garantirGov();
    g.fatiar = { ...g.fatiar, [codigo]: valor };
    publicarGov();
  }

  function abrirGavetaCapacidade()
  {
    rascunhoBufferPct = dados.fluxo?.bufferPct !== undefined ? String(dados.fluxo.bufferPct) : '';
    rascunhoWipMax = dados.fluxo?.wipMax !== undefined ? String(dados.fluxo.wipMax) : '';
    rascunhoHorasPessoa = Object.fromEntries(pessoas.map((p) => [p.id, String(p.capacidadeHorasSemana)]));
    rascunhoBufferPessoa = Object.fromEntries(
      pessoas.map((p) => [p.id, dados.fluxo?.bufferPorPessoa?.[p.id] !== undefined ? String(dados.fluxo.bufferPorPessoa[p.id]) : '']),
    );
    gavetaCapacidade = true;
  }

  const previaCapacidade = $derived.by(() =>
  {
    const bufferNum = rascunhoBufferPct.trim() === '' ? undefined : Number(rascunhoBufferPct);
    const wipNum = rascunhoWipMax.trim() === '' ? undefined : Number(rascunhoWipMax);
    const bufferPorPessoa: Record<string, number> = {};
    for (const [id, val] of Object.entries(rascunhoBufferPessoa))
    {
      const n = Number(val);
      if (val.trim() !== '' && Number.isFinite(n)) bufferPorPessoa[id] = Math.min(80, Math.max(0, n));
    }
    const configSimulada: ConfigFluxo = {
      ...config,
      bufferPct: bufferNum !== undefined && Number.isFinite(bufferNum) ? Math.min(80, Math.max(0, bufferNum)) : config.bufferPct,
      wipMax: wipNum !== undefined && Number.isFinite(wipNum) ? Math.min(6, Math.max(1, Math.round(wipNum))) : config.wipMax,
      bufferPorPessoa,
    };
    const pessoasSimuladas = pessoas.map((p) =>
    {
      const bruto = rascunhoHorasPessoa[p.id];
      const n = bruto !== undefined ? Number(bruto.replace(',', '.')) : NaN;
      const cap = Number.isFinite(n) ? Math.min(120, Math.max(4, Math.round(n * 10) / 10)) : p.capacidadeHorasSemana;
      return { ...p, capacidadeHorasSemana: cap };
    });

    const capsDepois = pessoasSimuladas.map((p) => capacidadeComBuffer(p, abertas, configSimulada));
    const planejavelAntes = Math.round(capacidades.reduce((s, c) => s + c.planejavel, 0) * 10) / 10;
    const planejavelDepois = Math.round(capsDepois.reduce((s, c) => s + c.planejavel, 0) * 10) / 10;
    const capTotalAntes = Math.round(capacidades.reduce((s, c) => s + c.capacidade, 0) * 10) / 10;
    const capTotalDepois = Math.round(capsDepois.reduce((s, c) => s + c.capacidade, 0) * 10) / 10;
    const suporteAntes = Math.round((capTotalAntes - planejavelAntes) * 10) / 10;
    const suporteDepois = Math.round((capTotalDepois - planejavelDepois) * 10) / 10;

    const mudancasPessoa = capsDepois
      .map((depois) =>
      {
        const antes = capacidades.find((c) => c.pessoaId === depois.pessoaId);
        if (!antes) return undefined;
        const mudouCap = antes.capacidade !== depois.capacidade || antes.bufferPct !== depois.bufferPct;
        const mudouRisco = antes.risco !== depois.risco;
        if (!mudouCap && !mudouRisco) return undefined;
        const status = !antes.risco && depois.risco
          ? 'entra em sobrecarga'
          : antes.risco && !depois.risco
            ? 'sai de sobrecarga'
            : depois.risco
              ? 'segue acima do planejável'
              : 'com folga';
        return {
          nome: depois.nome.split(' ')[0] ?? depois.nome,
          antes: antes.planejavel,
          depois: depois.planejavel,
          status,
          alerta: depois.risco,
        };
      })
      .filter((x): x is NonNullable<typeof x> => !!x);

    const wipMetaAntes = Math.max(1, pessoas.length) * Math.max(1, config.wipMax);
    const wipMetaDepois = Math.max(1, pessoas.length) * Math.max(1, configSimulada.wipMax);
    const markovDepois = calcularMarkovAtraso({
      historico,
      cardsAbertos: abertas,
      wipAtual: abertas.length,
      wipMeta: wipMetaDepois,
      excedenteHoras: excedente.totalHoras,
      excedenteCards: excedente.totalCards,
      capacidadeTotal: capTotalDepois,
      memoriaResumo,
    });

    const houveMudanca = planejavelAntes !== planejavelDepois
      || capTotalAntes !== capTotalDepois
      || wipMetaAntes !== wipMetaDepois
      || mudancasPessoa.length > 0;

    return {
      planejavelAntes,
      planejavelDepois,
      suporteAntes,
      suporteDepois,
      wipMetaAntes,
      wipMetaDepois,
      riscoAntes: markovProjeto.probAtrasoPct,
      riscoDepois: markovDepois.probAtrasoPct,
      mudancasPessoa,
      houveMudanca,
      configSimulada,
      pessoasSimuladas,
    };
  });

  function aplicarAjustesCapacidade()
  {
    const { configSimulada, pessoasSimuladas } = previaCapacidade;
    const mapaHoras = new Map(pessoasSimuladas.map((p) => [p.id, p.capacidadeHorasSemana]));
    dados.pessoas = dados.pessoas.map((p) => (mapaHoras.has(p.id) ? { ...p, capacidadeHorasSemana: mapaHoras.get(p.id)! } : p));
    dados.fluxo = {
      ...dados.fluxo,
      bufferPct: rascunhoBufferPct.trim() === '' ? undefined : configSimulada.bufferPct,
      wipMax: rascunhoWipMax.trim() === '' ? undefined : configSimulada.wipMax,
      bufferPorPessoa: configSimulada.bufferPorPessoa,
    };
    void gravarAgora();
    gavetaCapacidade = false;
  }

  async function marcarApresentado(sim: boolean)
  {
    const g = garantirGov();
    g.extratoSegundaApresentado = sim;
    if (sim) g.extratoApresentadoEm = agoraLocal();
    else delete g.extratoApresentadoEm;
    publicarGov();
    registrarMemoriaSemana({
      dados,
      semana,
      projeto,
      cards,
      gov: g,
      evento: 'congelamento',
      gitMd,
    });
    await gravarAgora();
  }

  async function congelarSnapshot()
  {
    const g = garantirGov();
    if (g.extrato) return;
    g.extrato = {
      em: hoje,
      linhas: linhas.map(({ card, sugerido, tamanho }) =>
      {
        const prazo = g.prazoAssumido?.[card.codigo] ?? prazoCsv(card);
        return {
          ...linhaDoExtrato(card, dados.pessoas),
          ...(prazo ? { prazo } : {}),
          prazoSle: sugerido,
          ...(tamanho.fatiar || g.fatiar?.[card.codigo] ? { fatiar: true } : {}),
        };
      }),
    };
    publicarGov();
    registrarMemoriaSemana({
      dados,
      semana,
      projeto,
      cards,
      gov: g,
      evento: 'congelamento',
      gitMd,
    });
    await gravarAgora();
  }

  async function emitirPdf()
  {
    const instantaneo = $state.snapshot(dados) as Dados;
    const periodo = periodoDaSemana(semana);
    const ctx = contextoDoRelatorio(instantaneo, periodo, projeto);
    const modelo = acharModelo(instantaneo, 'extrato-segunda');
    const notas = instantaneo.relatorios[chaveDoRelatorio(periodo)] ?? {};
    const resumo = notas.resumo ?? painelExecutivo(instantaneo, ctx, notas.qualidadePct, notas.revisoes).resumoExtrato;
    await baixarPdf({ dados: instantaneo, ctx, notas, resumo, modelo, blocos: blocosDoRelatorio(modelo, notas) });
  }

  async function congelar()
  {
    emitindo = true;
    erro = '';
    try
    {
      await congelarSnapshot();
      await emitirPdf();
    }
    catch (falha)
    {
      erro = `Não consegui emitir o PDF: ${String(falha)}`;
    }
    finally
    {
      emitindo = false;
    }
  }

  let comando = $state('');
  let propostas = $state<PropostaComando[]>([]);
  let avisoComando = $state('');
  type DesfazerComando = {
    cards: { codigo: string; antes: Pick<CardSnapshot, 'responsavelEtapaAtual' | 'responsaveis' | 'prioridadeCard' | 'criticidade'> }[];
    gov: GovernancaSemana;
    proxima: { semana: string; gov?: GovernancaSemana };
  };
  let desfazerComando = $state<DesfazerComando | undefined>();

  function atualizarCard(codigo: string, patch: Partial<CardSnapshot>)
  {
    if (!foto) return;
    const codUp = codigo.trim().toUpperCase();
    const data = foto.data;
    const pasta = (foto.pasta ?? projeto).toUpperCase();
    dados.fotos = dados.fotos.map((item) =>
    {
      const mesma = item.data === data && (item.pasta ?? dados.prefixo ?? 'DEV').toUpperCase() === pasta;
      if (!mesma) return item;
      return {
        ...item,
        cards: (item.cards ?? []).map((card) => (card.codigo.trim().toUpperCase() === codUp ? { ...card, ...patch } : card)),
      };
    });
  }

  function lerComando(valor: string)
  {
    comando = valor;
    propostas = interpretarComandosSemana(
      valor,
      abertas.map((card) => ({
        codigo: card.codigo,
        titulo: card.titulo,
        assunto: card.assunto,
        descricao: card.descricaoCompleta,
        responsavel: nome(dono(card)),
        prioridade: card.prioridadeCard,
      })),
      pessoas.map((pessoa) => ({ id: pessoa.id, nome: pessoa.nome })),
    );
    avisoComando = propostas.some((item) => item.acao === 'nao_entendida' || !item.codigo) ? 'Alguma linha não achou a ação ou o card.' : '';
  }

  function aplicarComando()
  {
    const uteis = propostas.filter((item) => item.codigo && item.acao !== 'nao_entendida');
    if (!uteis.length) return;
    const g = garantirGov();
    const copiaGov = $state.snapshot(g) as GovernancaSemana;
    const proxima = somarDias(semana, 7);
    const previaProxima = dados.governancaSemanal?.[proxima];
    const copiaProxima = previaProxima ? $state.snapshot(previaProxima) as GovernancaSemana : undefined;
    const cardsAntes = uteis.flatMap((item) =>
    {
      const card = abertas.find((atual) => atual.codigo === item.codigo);
      if (!card) return [];
      return [{
        codigo: card.codigo,
        antes: {
          responsavelEtapaAtual: card.responsavelEtapaAtual,
          responsaveis: [...card.responsaveis],
          prioridadeCard: card.prioridadeCard,
          criticidade: card.criticidade,
        },
      }];
    });
    for (const item of uteis)
    {
      const codigo = item.codigo!;
      if (item.acao === 'proxima_semana')
      {
        const em = agoraLocal();
        g.acoesQuarta = { ...g.acoesQuarta, [codigo]: { status: 'adiado', em, nota: item.linha } };
        g.saiuDaMeta = { ...g.saiuDaMeta, [codigo]: { em, motivo: 'proxima_semana' } };
        g.prazoAssumido = { ...g.prazoAssumido, [codigo]: somarDias(semana, 11) };
        dados.governancaSemanal ??= {};
        const seguinte = dados.governancaSemanal[proxima] ?? {};
        dados.governancaSemanal[proxima] = {
          ...seguinte,
          prazoAssumido: { ...seguinte.prazoAssumido, [codigo]: somarDias(proxima, 4) },
        };
      }
      else if (item.acao === 'passar_para' && item.pessoaId)
      {
        atualizarCard(codigo, { responsavelEtapaAtual: item.pessoaId, responsaveis: [item.pessoaId] });
      }
      else if (item.acao === 'tirar_de')
      {
        const card = abertas.find((atual) => atual.codigo === codigo);
        const responsaveis = (card?.responsaveis ?? []).filter((id) => id !== item.pessoaId);
        atualizarCard(codigo, {
          responsavelEtapaAtual: card?.responsavelEtapaAtual === item.pessoaId ? responsaveis[0] : card?.responsavelEtapaAtual,
          responsaveis,
        });
      }
      else if (item.acao === 'marcar_critica')
      {
        atualizarCard(codigo, { prioridadeCard: 'Crítica', criticidade: 3 });
      }
    }
    desfazerComando = { cards: cardsAntes, gov: copiaGov, proxima: { semana: proxima, gov: copiaProxima } };
    publicarGov();
    void gravarAgora();
    avisoComando = `${uteis.length} ${uteis.length === 1 ? 'alteração aplicada' : 'alterações aplicadas'}.`;
  }

  function reverterComando()
  {
    if (!desfazerComando) return;
    dados.governancaSemanal ??= {};
    dados.governancaSemanal[semana] = desfazerComando.gov;
    if (desfazerComando.proxima.gov) dados.governancaSemanal[desfazerComando.proxima.semana] = desfazerComando.proxima.gov;
    else delete dados.governancaSemanal[desfazerComando.proxima.semana];
    for (const item of desfazerComando.cards) atualizarCard(item.codigo, item.antes);
    publicarGov();
    void gravarAgora();
    desfazerComando = undefined;
    avisoComando = 'Alteração desfeita.';
  }
</script>

<p class="nota">{avisoLeitura}</p>

<section class="bloco comando" aria-label="Alteração rápida da semana">
  <label class="campo-comando">
    <span>Alteração da semana</span>
    <textarea
      rows="2"
      placeholder="adiar cartão CNPJ&#10;passar DEV-397 para Douglas"
      value={comando}
      oninput={(evento) => lerComando(evento.currentTarget.value)}
    ></textarea>
  </label>
  {#if propostas.length}
    <ul class="propostas">
      {#each propostas as item, indice (`${item.linha}-${indice}`)}
        <li>
          {#if item.codigo}
            {item.codigo} {item.titulo} · {Math.round(item.confianca * 100)}% · {item.antes} -&gt; {item.depois}
          {:else}
            Sem card para «{item.linha}»
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  {#if avisoComando}<p class="nota" role="status">{avisoComando}</p>{/if}
  <div class="acoes-cabeca">
    <Button type="button" variant="secondary" size="compact" disabled={!propostas.some((item) => item.codigo && item.acao !== 'nao_entendida')} onclick={aplicarComando}>Aplicar alteração</Button>
    <Button type="button" variant="ghost" size="compact" disabled={!desfazerComando} onclick={reverterComando}>Desfazer</Button>
  </div>
</section>

{#if calibrar.length}
  {#each calibrar as item (item.motivo)}
    <p class="nota">{item.recomendacao}</p>
  {/each}
{/if}

<section class="bloco" aria-label="Capacidade da equipe">
  <header class="cabeca">
    <h2>Capacidade semanal</h2>
    <div class="acoes-cabeca">
      <button
        type="button"
        class="ajuda-inline"
        aria-label="Como calculamos capacidade semanal e limite de paralelismo"
        title="Horas planejáveis = capacidade semanal descontando a margem de suporte. Paralelismo (WIP) = tarefas em andamento ao mesmo tempo."
        onclick={() => (gavetaAjuda = true)}
      >?</button>
      <Button variant="secondary" size="compact" onclick={abrirGavetaCapacidade}>Ajustar capacidade</Button>
      {#if capacidades.length}
        <Button variant="secondary" size="compact" onclick={() => (capacidadeAberta = !capacidadeAberta)}>
          <span class="seta" class:recolhida={!capacidadeAberta}><Icon name="chevron" /></span>
          {capacidadeAberta ? 'Recolher' : `Mostrar (${capacidades.length})`}
        </Button>
      {/if}
    </div>
  </header>
  {#if capacidadeAberta}
    {#each capacidades as pessoa (pessoa.pessoaId)}
      {@const wip = wips.get(pessoa.pessoaId)}
      <button type="button" class="pessoa" onclick={() => abrirPessoa(pessoa.pessoaId)}>
        <MetricBar
          label={`${pessoa.nome} · ${wip?.wip ?? 0} em paralelo (limite ${wip?.limite ?? config.wipMax})`}
          used={Math.round((pessoa.planejado + pessoa.suporte) * 10) / 10}
          capacity={pessoa.capacidade}
        />
        {#if pessoa.risco || wip?.alerta}
          <div class="selos">
            {#if pessoa.risco}<StatusLozenge tone="warn">Acima do planejável</StatusLozenge>{/if}
            {#if wip?.alerta}<StatusLozenge tone="danger">Acima do limite em paralelo</StatusLozenge>{/if}
          </div>
        {/if}
      </button>
    {:else}
      <EmptyState title="Sem equipe cadastrada" text="Cadastre a capacidade semanal de cada pessoa em Meu perfil." />
    {/each}
  {/if}
</section>

<SideDrawer bind:open={gavetaPessoa} title={pessoaSelecionada ? pessoaSelecionada.capacidade.nome : 'Pessoa'}>
  {#if pessoaSelecionada}
    {@const cap = pessoaSelecionada.capacidade}
    {@const wip = pessoaSelecionada.wip}
    <div class="miolo">
      <div class="selos">
        <StatusLozenge tone={wip?.alerta ? 'danger' : 'brand'}>
          {wip?.wip ?? 0} em paralelo (limite {wip?.limite ?? config.wipMax})
        </StatusLozenge>
        <StatusLozenge tone={cap.risco ? 'warn' : 'neutral'}>
          {horas(Math.round((cap.planejado + cap.suporte) * 10) / 10)}h / {horas(cap.capacidade)}h
        </StatusLozenge>
      </div>

      <h3>Em paralelo agora ({pessoaSelecionada.emParalelo.length})</h3>
      {#if pessoaSelecionada.emParalelo.length}
        <div class="lista-pessoa">
          {#each pessoaSelecionada.emParalelo as item (item.card.codigo)}
            {@const ehExc = codigosExcedente.has(item.card.codigo.toUpperCase())}
            <button
              type="button"
              class="card-pessoa"
              class:excedente={ehExc}
              onclick={() =>
              {
                gavetaPessoa = false;
                abrirDemanda(item.card.codigo);
              }}
            >
              <div class="card-pessoa-topo">
                <strong>{item.card.codigo}</strong>
                <div class="selos">
                  {#if ehExc}<StatusLozenge tone="warn">Excedente</StatusLozenge>{/if}
                  {#if item.card.prioridadeCard}<StatusLozenge tone="neutral">{item.card.prioridadeCard}</StatusLozenge>{/if}
                </div>
              </div>
              <span class="card-pessoa-titulo">{item.card.titulo || item.card.assunto || 'Sem título'}</span>
              <span class="card-pessoa-meta">
                {horasDaDemanda(item.card) ? `${horas(horasDaDemanda(item.card))}h` : 'Sem hora'} · Previsão {dataCurta(item.sugerido)}
              </span>
            </button>
          {/each}
        </div>
      {:else}
        <p class="nota">Nenhum card marcado como em andamento agora.</p>
      {/if}

      <h3>Restante da fila na semana ({pessoaSelecionada.filaRestante.length})</h3>
      {#if pessoaSelecionada.filaRestante.length}
        <div class="lista-pessoa">
          {#each pessoaSelecionada.filaRestante as item (item.card.codigo)}
            {@const ehExc = codigosExcedente.has(item.card.codigo.toUpperCase())}
            <button
              type="button"
              class="card-pessoa"
              class:excedente={ehExc}
              onclick={() =>
              {
                gavetaPessoa = false;
                abrirDemanda(item.card.codigo);
              }}
            >
              <div class="card-pessoa-topo">
                <strong>{item.card.codigo}</strong>
                <div class="selos">
                  {#if ehExc}<StatusLozenge tone="warn">Excedente</StatusLozenge>{/if}
                  {#if item.card.prioridadeCard}<StatusLozenge tone="neutral">{item.card.prioridadeCard}</StatusLozenge>{/if}
                </div>
              </div>
              <span class="card-pessoa-titulo">{item.card.titulo || item.card.assunto || 'Sem título'}</span>
              <span class="card-pessoa-meta">
                {horasDaDemanda(item.card) ? `${horas(horasDaDemanda(item.card))}h` : 'Sem hora'} · Previsão {dataCurta(item.sugerido)}
              </span>
            </button>
          {/each}
        </div>
      {:else}
        <p class="nota">Sem outras demandas abertas na fila desta semana.</p>
      {/if}
    </div>
  {/if}
</SideDrawer>

<SideDrawer bind:open={gavetaAjuda} title="Como ler estes números">
  <div class="miolo">
    <div class="ajuda-bloco">
      <h3>Excedente</h3>
      <p class="nota">Tudo o que entra após congelar a segunda aparece como <strong>Excedente</strong> e gera sugestões de troca para proteger o prazo.</p>
    </div>
    <div class="ajuda-bloco">
      <h3>Em paralelo (WIP)</h3>
      <p class="nota">Conta quantas tarefas a pessoa toca ao mesmo tempo. Clique na barra para ver quais cards estão contando.</p>
    </div>
    <div class="ajuda-bloco">
      <h3>Horas planejáveis</h3>
      <p class="nota">Carga semanal menos a reserva de suporte e urgências.</p>
    </div>
    <div class="ajuda-bloco">
      <h3>Probabilidade do PDI</h3>
      <p class="nota">Chance estimada de fechar o mês dentro da meta (75% nov, 80% dez, 85% jan), usando histórico recente, tempo típico e excedentes.</p>
    </div>
  </div>
</SideDrawer>

<SideDrawer bind:open={gavetaCapacidade} title="Ajustar capacidade">
  <div class="miolo">
    <p class="nota">Simule o novo limite de horas, buffer ou WIP em paralelo e confira o impacto antes de aplicar.</p>
    <Input
      label="Buffer padrão (%)"
      type="number"
      min="0"
      max="80"
      step="5"
      bind:value={rascunhoBufferPct}
      placeholder={String(config.bufferPct)}
    />
    <Input
      label="Máx. simultâneas por pessoa (WIP)"
      type="number"
      min="1"
      max="6"
      step="1"
      bind:value={rascunhoWipMax}
      placeholder={String(config.wipMax)}
    />
    {#each capacidades as pessoa (pessoa.pessoaId)}
      {@const historicoPessoa = pessoas.find((item) => item.id === pessoa.pessoaId)}
      {@const histBuf = historicoPessoa ? bufferPeloHistorico(cards, historicoPessoa, hoje) : undefined}
      <div class="grupo-pessoa">
        <h3>{pessoa.nome}</h3>
        <Input
          label="Carga horária semanal (h)"
          type="number"
          min="4"
          max="120"
          step="1"
          value={rascunhoHorasPessoa[pessoa.pessoaId] ?? String(pessoa.capacidade)}
          aodigitar={(valor) => (rascunhoHorasPessoa = { ...rascunhoHorasPessoa, [pessoa.pessoaId]: valor })}
        />
        <Input
          label="Buffer individual (%)"
          type="number"
          min="0"
          max="80"
          step="5"
          value={rascunhoBufferPessoa[pessoa.pessoaId] ?? ''}
          placeholder={String(config.bufferPct)}
          aodigitar={(valor) => (rascunhoBufferPessoa = { ...rascunhoBufferPessoa, [pessoa.pessoaId]: valor })}
        />
        {#if histBuf !== undefined && String(histBuf) !== (rascunhoBufferPessoa[pessoa.pessoaId] ?? '')}
          <Button variant="ghost" size="compact" onclick={() => (rascunhoBufferPessoa = { ...rascunhoBufferPessoa, [pessoa.pessoaId]: String(histBuf) })}>
            Usar o histórico de suporte ({histBuf}%)
          </Button>
        {/if}
      </div>
    {/each}

    <div class="previa-cap" aria-live="polite">
      <h3>Prévia do impacto</h3>
      <p class="previa-linha">
        <span>Planejável:</span>
        <strong>{horas(previaCapacidade.planejavelAntes)}h -> {horas(previaCapacidade.planejavelDepois)}h</strong>
        <span>· Margem suporte:</span>
        <strong>{horas(previaCapacidade.suporteAntes)}h -> {horas(previaCapacidade.suporteDepois)}h</strong>
      </p>
      <p class="previa-linha">
        <span>Meta em paralelo:</span>
        <strong>{previaCapacidade.wipMetaAntes} -> {previaCapacidade.wipMetaDepois} cards</strong>
        <span>· Risco de atraso:</span>
        <strong>{previaCapacidade.riscoAntes}% -> {previaCapacidade.riscoDepois}%</strong>
      </p>
      {#if previaCapacidade.mudancasPessoa.length}
        <ul class="lista-previa-cap">
          {#each previaCapacidade.mudancasPessoa as item (item.nome)}
            <li class:alerta={item.alerta}>
              <strong>{item.nome}:</strong> {horas(item.antes)}h -> {horas(item.depois)}h planejáveis ({item.status})
            </li>
          {/each}
        </ul>
      {:else}
        <p class="nota">Altere horas, buffer ou WIP acima para ver quem ganha folga ou entra em sobrecarga.</p>
      {/if}
    </div>

    <div class="rodape-etapas">
      <Button variant="primary" disabled={!previaCapacidade.houveMudanca} onclick={aplicarAjustesCapacidade}>
        Aplicar ajustes de capacidade
      </Button>
    </div>
  </div>
</SideDrawer>

<section class="bloco" aria-label="Compromisso da semana">
  <header class="cabeca">
    <h2>O que entra na semana · {linhas.length}</h2>
    <div class="acoes-cabeca">
      <Button variant="ghost" size="compact" onclick={() => (simuladorAberto = true)}>Simular impacto</Button>
      <Button variant={gov.extrato ? 'secondary' : 'primary'} size="compact" onclick={abrirAdicionarDemanda}>
        + Adicionar demanda
      </Button>
      <Button
        variant="ghost"
        size="compact"
        loading={emitindo}
        disabled={emitindo || (!gov.extrato && !linhas.length)}
        onclick={congelar}
      >
        {planejamentoFechado ? 'Reemitir PDF do extrato' : gov.extrato ? 'Gerar PDF do extrato' : 'Congelar extrato de segunda'}
      </Button>
      {#if linhas.length}
        <button
          type="button"
          class="botao-recolher"
          aria-label={tabelaAberta ? 'Recolher demandas da semana' : 'Mostrar demandas da semana'}
          title={tabelaAberta ? 'Recolher' : 'Mostrar'}
          onclick={() => (tabelaAberta = !tabelaAberta)}
        >
          <span class="seta" class:recolhida={!tabelaAberta}><Icon name="chevron" /></span>
        </button>
      {/if}
    </div>
  </header>

<GavetaSimulador
  bind:open={simuladorAberto}
  {pessoas}
  {abertas}
  {cardsExcedentes}
  {excedente}
  {capacidades}
  {wips}
  {gov}
  {historico}
  {sle}
  {metaPdi}
  {capacidadeTotal}
/>

<SideDrawer bind:open={gavetaAdicionar} title="Adicionar demanda">
  <div class="miolo">
    <SegmentedControl
      label="Modo de inclusão"
      value={modoAdicionar}
      options={[
        { id: 'manual', label: 'Manual' },
        { id: 'print', label: 'Por print' },
        { id: 'csv', label: 'Por CSV' },
      ]}
      onchange={(valor) =>
      {
        modoAdicionar = valor as 'manual' | 'print' | 'csv';
        erroAdicionar = '';
      }}
    />

    {#if modoAdicionar !== 'manual'}
      <p class="alvo-comparacao">Comparando com: <strong>{projeto}</strong> · <strong>{dataCurta(semana)} a {dataCurta(somarDias(semana, 4))}</strong> (<strong>{demandasNoPlano}</strong> {demandasNoPlano === 1 ? 'demanda no plano' : 'demandas no plano'})</p>
    {/if}

    {#if modoAdicionar === 'manual'}
      <Input label="Código (opcional)" bind:value={novaCodigo} placeholder="Ex.: DEV-390" />
      <Input label="Título da demanda" bind:value={novaTitulo} placeholder="Descreva o que entra na semana" />
      <Select
        label="Responsável"
        value={novaResponsavel}
        options={opcoesResponsavel}
        aomudar={(valor) => (novaResponsavel = valor)}
      />
      <Select
        label="Categoria"
        value={novaCategoria}
        options={OPCOES_CATEGORIA}
        aomudar={(valor) => (novaCategoria = valor as 'Suporte' | 'Ajustes' | 'Sistema')}
      />
      <Select
        label="Prioridade"
        value={novaPrioridade}
        options={OPCOES_PRIORIDADE}
        aomudar={(valor) => (novaPrioridade = valor)}
      />
      <Input label="Horas estimadas" type="number" min="0" step="0.5" bind:value={novaHoras} placeholder="Ex.: 4" />
      <Input label="Prazo" type="date" bind:value={novaPrazo} />
      {#if erroAdicionar}<p class="erro">{erroAdicionar}</p>{/if}
      <Button variant="primary" onclick={salvarDemandaManual}>Salvar demanda</Button>
    {:else if modoAdicionar === 'print'}
      <p class="nota">Cole um print do painel com Ctrl+V em qualquer lugar desta gaveta, ou arraste imagens abaixo.</p>
      <button
        type="button"
        class="dropzone"
        class:ativa={arrastandoArquivo}
        onclick={() => inputArquivoPrint?.click()}
        ondragover={aoArrastarSobre}
        ondragleave={aoSairArraste}
        ondrop={aoSoltarPrint}
      >
        <Icon name="upload" />
        <strong>Arraste prints aqui ou clique para escolher</strong>
        <span>PNG ou JPG · também aceita Ctrl+V</span>
      </button>
      <input bind:this={inputArquivoPrint} type="file" accept="image/*" multiple hidden aria-label="Selecionar imagens de print" onchange={(evento) =>
      {
        const input = evento.currentTarget;
        const arquivos = [...(input.files ?? [])];
        input.value = '';
        if (arquivos.length) void processarImagensPrint(arquivos);
      }} />
      {#if lendoPrint}
        <progress value={progressoPrint} max="1" aria-label="Lendo print"></progress>
      {/if}
    {:else}
      <p class="nota">Anexe um CSV exportado do painel. O sistema compara com a semana atual e traz apenas demandas novas ou alteradas.</p>
      <button
        type="button"
        class="dropzone"
        class:ativa={arrastandoArquivo}
        onclick={() => inputArquivoCsv?.click()}
        ondragover={aoArrastarSobre}
        ondragleave={aoSairArraste}
        ondrop={aoSoltarCsv}
      >
        <Icon name="upload" />
        <strong>Arraste o CSV aqui ou clique para escolher</strong>
        <span>Arquivo .csv exportado do painel</span>
      </button>
      <input bind:this={inputArquivoCsv} type="file" accept=".csv,text/csv" multiple hidden aria-label="Selecionar arquivos CSV" onchange={(evento) =>
      {
        const input = evento.currentTarget;
        const arquivos = [...(input.files ?? [])];
        input.value = '';
        if (arquivos.length) void processarCsvArquivos(arquivos);
      }} />
    {/if}

    {#if modoAdicionar !== 'manual'}
      {#if avisoImportacao}<p class="nota">{avisoImportacao}</p>{/if}
      {#if erroAdicionar}<p class="erro">{erroAdicionar}</p>{/if}
      {#if diffImportacao.length}
        <p class="resumo-importacao">
          {novosEAlterados.filter((item) => item.tipo === 'novo').length} novas · {novosEAlterados.filter((item) => item.tipo === 'alterado').length} alteradas · {iguaisImportacao.length} já estão no plano{#if itensAnteriores.length} · {itensAnteriores.length} de semanas anteriores{/if}
        </p>
        {#if novosEAlterados.length}
          <ul class="lista-lidos">
            {#each novosEAlterados as item (chaveDoCard(item.card))}
              {@const chave = chaveDoCard(item.card)}
              <li>
                <label class="linha-diff">
                  <input
                    type="checkbox"
                    checked={!desmarcadosImportacao.includes(chave)}
                    onchange={() => alternarImportacao(chave)}
                  />
                  <code>{item.card.codigo.trim().toUpperCase() || '-'}</code>
                  <span class="texto-diff">
                    <span class="titulo-diff" title={item.card.titulo || item.card.assunto || 'Sem título'}>{item.card.titulo || item.card.assunto || 'Sem título'}</span>
                    {#if item.tipo === 'alterado'}
                      <span class="detalhe-mudanca">{item.mudancas.join(' · ')}</span>
                    {/if}
                  </span>
                  <small>{item.tipo === 'novo' ? 'Novo' : 'Alterado'}</small>
                </label>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="nota">Nenhuma demanda nova ou alterada nesta leitura.</p>
        {/if}

        {#if itensAnteriores.length}
          <button type="button" class="link-anteriores" onclick={() => (mostrarAnteriores = !mostrarAnteriores)}>
            {mostrarAnteriores
              ? `Ocultar ${itensAnteriores.length} ${itensAnteriores.length === 1 ? 'item' : 'itens'} de semanas anteriores`
              : `Mostrar ${itensAnteriores.length} ${itensAnteriores.length === 1 ? 'item' : 'itens'} de semanas anteriores`}
          </button>
          {#if mostrarAnteriores}
            <ul class="lista-lidos">
              {#each itensAnteriores as item (chaveDoCard(item.card))}
                {@const chave = chaveDoCard(item.card)}
                <li>
                  <label class="linha-diff">
                    <input
                      type="checkbox"
                      checked={marcadosAnteriores.includes(chave)}
                      onchange={() => alternarAnterior(chave)}
                    />
                    <code>{item.card.codigo.trim().toUpperCase() || '-'}</code>
                    <span class="texto-diff">
                      <span class="titulo-diff" title={item.card.titulo || item.card.assunto || 'Sem título'}>{item.card.titulo || item.card.assunto || 'Sem título'}</span>
                    </span>
                    <small>Anterior</small>
                  </label>
                </li>
              {/each}
            </ul>
          {/if}
        {/if}

        {#if provaveisConcluidos.length}
          <div class="bloco-provaveis">
            <div class="cabeca-provaveis">
              <strong>Prováveis concluídos ({provaveisConcluidos.length})</strong>
              <button type="button" class="link-anteriores" onclick={alternarTodosProvaveis}>
                {marcadosProvaveis.length === provaveisConcluidos.length ? 'Desmarcar todos' : 'Marcar todos'}
              </button>
            </div>
            <p class="nota">Estavam abertos na leitura anterior e não apareceram mais na fila aberta deste arquivo.</p>
            <ul class="lista-lidos">
              {#each provaveisConcluidos as card (card.codigo)}
                <li>
                  <label class="linha-diff">
                    <input
                      type="checkbox"
                      checked={marcadosProvaveis.includes(card.codigo)}
                      onchange={() => alternarProvavel(card.codigo)}
                    />
                    <code>{card.codigo.trim().toUpperCase()}</code>
                    <span class="texto-diff">
                      <span class="titulo-diff" title={card.titulo || card.assunto || 'Sem título'}>{card.titulo || card.assunto || 'Sem título'}</span>
                    </span>
                    <small>Concluir</small>
                  </label>
                </li>
              {/each}
            </ul>
          </div>
        {/if}

        {#if novosEAlterados.length || itensAnteriores.length || provaveisConcluidos.length}
          {@const totalAdd = selecionadasParaAdicionar.length}
          {@const totalConcluir = marcadosProvaveis.filter((cod) => provaveisConcluidos.some((c) => c.codigo === cod)).length}
          <Button variant="primary" disabled={!totalAdd && !totalConcluir} onclick={confirmarDemandasImportadas}>
            {#if totalAdd && totalConcluir}
              Adicionar {totalAdd} e concluir {totalConcluir}
            {:else if totalConcluir}
              Concluir {totalConcluir} {totalConcluir === 1 ? 'demanda' : 'demandas'}
            {:else}
              Adicionar {totalAdd} {totalAdd === 1 ? 'demanda' : 'demandas'} à semana
            {/if}
          </Button>
        {/if}
      {/if}
    {/if}
  </div>
</SideDrawer>
  {#if erro}<p class="erro">{erro}</p>{/if}
  {#if planejamentoFechado}
    <div class="faixa-fechada">
      <div class="selos">
        <StatusLozenge tone="brand">
          {gov.revisaoSextaFeita
            ? 'Semana fechada'
            : gov.extratoApresentadoEm
              ? `Apresentado em ${dataCurta(gov.extratoApresentadoEm.slice(0, 10))} ${gov.extratoApresentadoEm.slice(11, 16)}`
              : 'Extrato apresentado'}
        </StatusLozenge>
        <p class="nota">Planejamento fechado. Novas demandas entram marcadas como Excedente.</p>
      </div>
      {#if gov.extratoSegundaApresentado}
        <Button variant="ghost" size="compact" onclick={() => marcarApresentado(false)}>Desfazer</Button>
      {/if}
    </div>
  {:else}
    <div class="rito">
      <p>Extrato apresentado na reunião de segunda</p>
      <SegmentedControl
        label="Extrato apresentado na reunião de segunda"
        value={gov.extratoSegundaApresentado ? 'sim' : 'nao'}
        emphasis="sim"
        options={[{ id: 'nao', label: 'Ainda não' }, { id: 'sim', label: 'Apresentado' }]}
        onchange={(valor) => marcarApresentado(valor === 'sim')}
      />
      {#if gov.extratoApresentadoEm}
        <p class="nota">Registrado em {dataCurta(gov.extratoApresentadoEm.slice(0, 10))} {gov.extratoApresentadoEm.slice(11, 16)}</p>
      {/if}
    </div>
  {/if}

  {#if excedente.extratoCongelado && excedente.totalCards > 0}
    {@const pessoasComExcedente = excedente.porPessoa.filter((p) => (excedente.totalHoras > 0 ? p.horasExcedente > 0 : p.cardsExcedente > 0))}
    <div class="impacto-excedente">
      <p class="resumo-excedente">
        <strong class="resumo-excedente-titulo">Fora do plano:</strong>
        <span>{excedente.totalCards} {excedente.totalCards === 1 ? 'tarefa' : 'tarefas'}{excedente.totalHoras > 0 ? ` (${horas(excedente.totalHoras)}h)` : ' (0h estimadas)'}</span>
        {#each pessoasComExcedente as pessoa (pessoa.pessoaId)}
          <span class="separador" aria-hidden="true">·</span>
          <span class:estouro={pessoa.estouroHoras > 0}>
            {pessoa.nome.split(' ')[0]}
            {pessoa.horasExcedente > 0
              ? `+${horas(pessoa.horasExcedente)}h${pessoa.estouroHoras > 0 ? ` (estouro ${horas(pessoa.estouroHoras)}h)` : ''}`
              : `+${pessoa.cardsExcedente} ${pessoa.cardsExcedente === 1 ? 'tarefa' : 'tarefas'}`}
          </span>
        {/each}
      </p>
      {#if linhasRepriorizar.length}
        <DataTable
          columns={colunasRepriorizar}
          rows={linhasRepriorizar}
          caption="Demandas sugeridas para repriorizar ou adiar para absorver o excedente sem estourar o prazo"
          onrowclick={abrirDemanda}
        />
      {/if}
    </div>
  {/if}

  {#if !linhas.length}
    <EmptyState title="Nenhuma demanda aberta" text="Esta leitura não tem demanda em aberto. Importe o CSV no Diário do painel para montar o extrato." />
  {:else if tabelaAberta}
    <div class="filtros">
      <div class="busca-tabela">
        <Input
          label="Buscar na semana"
          bind:value={buscaTabela}
          placeholder="Código, título ou pessoa..."
        />
      </div>
      <div class="ordenacao-tabela">
        <Select
          label="Ordenar por"
          value={ordenacaoTabela}
          options={opcoesOrdenacaoTabela}
          aomudar={(valor) => (ordenacaoTabela = valor as 'padrao' | 'previsao' | 'risco' | 'excedente')}
        />
      </div>
      <SegmentedControl label="Filtrar por pessoa" bind:value={filtroPessoa} options={opcoesPessoa} />
      <SegmentedControl
        label="Filtrar por risco ou excedente"
        bind:value={filtroRisco}
        emphasis="riscos"
        options={opcoesFiltroLista}
      />
    </div>
    {#if selecionadasTabela.length}
      <div class="barra-massa">
        <span><strong>{selecionadasTabela.length}</strong> {selecionadasTabela.length === 1 ? 'tarefa selecionada' : 'tarefas selecionadas'}</span>
        <div class="acoes-massa">
          <Button variant="primary" size="compact" onclick={() => concluirDemandasEmMassa(selecionadasTabela)}>
            Concluir selecionadas
          </Button>
          <Button variant="ghost" size="compact" onclick={() => (selecionadasTabela = [])}>
            Limpar seleção
          </Button>
        </div>
      </div>
    {/if}
    <DataTable
      columns={colunas}
      rows={tabela}
      selectable={true}
      bind:selectedIds={selecionadasTabela}
      caption={`${visiveis.length} de ${linhas.length} demandas. Marque para concluir em massa ou clique na linha para ver detalhes.`}
      onrowclick={abrirDemanda}
    >
      {#snippet empty()}Nenhuma demanda neste filtro.{/snippet}
    </DataTable>
  {/if}
</section>

<SideDrawer bind:open={gavetaDemanda} title={selecionada ? selecionada.card.codigo : 'Demanda'}>
  {#if selecionada}
    {@const card = selecionada.card}
    {@const sugerido = selecionada.sugerido}
    {@const tamanho = selecionada.tamanho}
    {@const assumido = (gov.prazoAssumido?.[card.codigo] ?? prazoCsv(card) ?? '').slice(0, 10)}
    {@const ehExcedenteCard = codigosExcedente.has(card.codigo.toUpperCase())}
    {@const causaAtual = gov.causaPorItem?.[card.codigo] ?? ''}
    {@const causaSelect = !causaAtual ? '' : CAUSAS_RAPIDAS.includes(causaAtual) ? causaAtual : '__outro__'}
    {@const etapas = etapasVisiveis(card, gov)}
    <div class="miolo">
      <p class="titulo">{card.titulo || card.assunto || 'Sem título'}</p>
      {#if ehExcedenteCard}
        {@const infoExc = gov.excedentePorItem?.[card.codigo]}
        {@const listaImpactados = outrasDemandasOrdenadas(card, infoExc?.impactados ?? [], correlacaoSelecionada?.scoresPorCodigo)}
        <p class="faixa-pos-fechamento">Adicionada após o fechamento da semana</p>
        <div class="bloco-excedente-topo">
          <Input
            label="Por que precisou entrar nesta semana?"
            value={infoExc?.motivo ?? ''}
            placeholder="Ex.: Urgência do cliente / bug crítico em produção"
            aodigitar={(valor) => definirExcedenteCampo(card.codigo, 'motivo', valor)}
          />
          <div class="impacto-campo">
            <p class="rotulo-campo">O que atrasou por causa disso?</p>
            <Input
              label="Buscar tarefa impactada"
              bind:value={buscaImpactados}
              placeholder="Buscar por código, assunto ou módulo..."
            />
            {#if listaImpactados.length}
              <ul class="lista-impactados">
                {#each listaImpactados as outro (outro.codigo)}
                  <li>
                    <label class="linha-impactado">
                      <input
                        type="checkbox"
                        checked={(infoExc?.impactados ?? []).includes(outro.codigo)}
                        onchange={() => alternarImpactadoExcedente(card.codigo, outro.codigo)}
                      />
                      <code>{outro.codigo}</code>
                      <span title={outro.titulo || outro.assunto || 'Sem título'}>{outro.titulo || outro.assunto || 'Sem título'}</span>
                    </label>
                  </li>
                {/each}
              </ul>
            {:else}
              <p class="nota">Nenhuma tarefa encontrada para este filtro.</p>
            {/if}
            <Input
              label="Outro impacto (texto livre)"
              value={infoExc?.impactoTexto ?? ''}
              placeholder="Ex.: Deslocou entregas previstas para sexta"
              aodigitar={(valor) => definirExcedenteCampo(card.codigo, 'impactoTexto', valor)}
            />
          </div>
        </div>
      {/if}
      <dl class="ficha">
        <dt>Quem</dt><dd>{nome(dono(card))}</dd>
        <dt>Prioridade</dt><dd>{card.prioridadeCard || '-'}</dd>
        <dt>Horas</dt><dd>{horasDaDemanda(card) ? `${horas(horasDaDemanda(card))}h` : 'sem hora'}</dd>
        <dt>Previsão</dt><dd>{dataCurta(sugerido)}</dd>
        <dt>Prazo do painel</dt><dd>{dataCurta(prazoCsv(card))}</dd>
        <dt>Escopo</dt><dd>{tamanho.fatiar ? 'Dividir tarefa' : assumido && assumido < sugerido ? 'Prazo apertado' : 'Dentro da semana'}</dd>
      </dl>
      {#if tamanho.fatiar}
        <p class="nota">{tamanho.motivos.join(' ')} {RECOMENDACAO_FATIAR}.</p>
        <div class="rito">
          <p>Vou fatiar</p>
          <SegmentedControl
            label={`Vou fatiar ${card.codigo}`}
            value={gov.fatiar?.[card.codigo] ? 'sim' : 'nao'}
            emphasis="sim"
            options={[{ id: 'nao', label: 'Ainda não' }, { id: 'sim', label: 'Vou fatiar' }]}
            onchange={(valor) => marcarFatiar(card.codigo, valor === 'sim')}
          />
        </div>
      {/if}
      <Input
        label="Prazo assumido"
        type="date"
        value={assumido}
        error={assumido && assumido < sugerido ? 'Antes da previsão' : ''}
        aodigitar={(valor) => definirPrazo(card.codigo, valor)}
      />
      <Select
        label="Causa / Motivo do atraso"
        value={causaSelect}
        options={OPCOES_CAUSA}
        aomudar={(valor) =>
        {
          if (valor === '__outro__') definirCausa(card.codigo, causaAtual && !CAUSAS_RAPIDAS.includes(causaAtual) ? causaAtual : 'Outro motivo');
          else definirCausa(card.codigo, valor);
        }}
      />
      {#if causaSelect === '__outro__'}
        <Input
          label="Descreva a causa"
          value={causaAtual === 'Outro motivo' ? '' : causaAtual}
          placeholder="Ex.: Aguardando aprovação de API externa"
          aodigitar={(valor) => definirCausa(card.codigo, valor)}
        />
      {/if}
      <div class="bloco-gaveta">
        <Input
          label="Filtrar dependência (código ou título)"
          bind:value={buscaDependencia}
          placeholder="Ex.: DEV-042 ou CAT"
        />
        <Select
          label="Depende de"
          value={gov.dependenciaPorItem?.[card.codigo] ?? ''}
          options={opcoesDependencia(card.codigo)}
          aomudar={(valor) => definirDependencia(card.codigo, valor)}
        />
        {#if erroDependencia}<p class="erro">{erroDependencia}</p>{/if}
      </div>
      {#if correlacaoSelecionada}
        {@const depCodigo = (gov.dependenciaPorItem?.[card.codigo] ?? '').trim().toUpperCase()}
        {@const depCard = depCodigo ? cards.find((c) => c.codigo.trim().toUpperCase() === depCodigo) : undefined}
        {@const dependenciaAberta = !!depCodigo && (!depCard || !estaConcluido(depCard))}
        {@const diasFolgaPrazo = assumido ? Math.round((Date.parse(`${assumido}T12:00:00Z`) - Date.parse(`${hoje}T12:00:00Z`)) / 86_400_000) : undefined}
        {@const riscoMarkov = estimarRiscoMarkovCard(card, {
          markovProjeto,
          ehExcedente: ehExcedenteCard,
          prazoApertado: !!assumido && assumido < sugerido,
          precisaFatiar: tamanho.fatiar,
          dependenciaAberta,
          responsavelNome: nome(dono(card)),
          diasFolgaPrazo,
          memoriaResumo,
          excedentesSemana: excedente.totalCards,
        })}
        <BlocoCorrelacao
          {card}
          responsavel={nome(dono(card))}
          ehExcedente={ehExcedenteCard}
          {gov}
          {abertas}
          correlacao={correlacaoSelecionada}
          {riscoMarkov}
          {gitMd}
          onImportarGitMd={importarMarkdownGit}
          onLimparGitMd={limparGitMd}
          onAlternarImpacto={alternarImpactadoExcedente}
          onDefinirDependencia={definirDependencia}
        />
      {/if}
      <h3>Quebra em etapas</h3>
      {#each etapas as etapa, indice (`${card.codigo}-${indice}`)}
        <div class="etapa">
          <Input
            label={`Etapa ${indice + 1}`}
            value={etapa.texto}
            aodigitar={(valor) => editarEtapa(card, indice, { texto: valor })}
          />
          <Input
            label="Horas"
            type="number"
            min="0"
            step="0.5"
            value={etapa.horasEstimadas !== undefined ? String(etapa.horasEstimadas) : ''}
            aodigitar={(valor) =>
            {
              const horasEtapa = numeroDe(valor);
              editarEtapa(card, indice, horasEtapa === undefined ? { horasEstimadas: undefined } : { horasEstimadas: horasEtapa });
            }}
          />
          <Button variant="ghost" size="compact" onclick={() => editarEtapa(card, indice, { feita: !etapa.feita })}>
            {etapa.feita ? 'Feita' : 'Aberta'}
          </Button>
          <Button variant="ghost" size="compact" onclick={() => gravarEtapas(card.codigo, etapas.filter((_, i) => i !== indice))}>
            Tirar
          </Button>
        </div>
      {:else}
        <p class="nota">Sem etapas lidas no painel.</p>
      {/each}
      <div class="rodape-etapas">
        <Button
          variant="secondary"
          onclick={() => gravarEtapas(card.codigo, [...etapas, { texto: 'Nova etapa', feita: false }])}
        >
          Adicionar etapa
        </Button>
      </div>
    </div>
  {/if}
</SideDrawer>

<style>
  .nota,
  .erro
  {
    margin: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .erro { color: var(--color-danger); }
  .bloco
  {
    display: grid;
    gap: var(--space-12);
  }
  .comando { padding-bottom: var(--space-12); border-bottom: 1px solid var(--color-line); }
  .campo-comando
  {
    display: grid;
    gap: var(--space-4);
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
    font-weight: 600;
  }
  .campo-comando textarea
  {
    width: 100%;
    min-height: var(--space-64);
    padding: var(--space-12);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    background: var(--color-field);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    font-weight: 400;
    line-height: 1.45;
    resize: vertical;
  }
  .propostas
  {
    display: grid;
    gap: var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .cabeca,
  .acoes-cabeca,
  .selos,
  .rito,
  .etapa
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-12);
  }
  .filtros
  {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: var(--space-12);
  }
  .busca-tabela
  {
    flex: 1 1 200px;
    min-width: 200px;
    max-width: 280px;
  }
  .ordenacao-tabela { min-width: 190px; }
  .seta
  {
    display: inline-flex;
    transition: transform 0.15s ease;
  }
  .seta.recolhida { transform: rotate(-90deg); }
  .botao-recolher
  {
    display: inline-grid;
    place-items: center;
    width: var(--space-32);
    height: var(--space-32);
    padding: 0;
    border: 0;
    border-radius: var(--radius-control);
    background: transparent;
    color: var(--color-muted);
    cursor: pointer;
  }
  .botao-recolher:hover
  {
    background: var(--color-hover);
    color: var(--color-ink);
  }
  .botao-recolher:focus-visible
  {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
  .ajuda-inline
  {
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--color-muted);
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
    line-height: 1;
    cursor: pointer;
  }
  .ajuda-inline:hover { color: var(--color-ink); }
  .ajuda-inline:focus-visible
  {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
  .cabeca { justify-content: space-between; }
  h2,
  h3,
  .titulo
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    font-weight: 600;
  }
  h3 { font-size: var(--font-size-ui); }
  .titulo { font-family: var(--font-ui); font-size: var(--font-size-ui); }
  .ficha
  {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: var(--space-4) var(--space-16);
    margin: 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .ficha dt { color: var(--color-muted); }
  .ficha dd
  {
    margin: 0;
    color: var(--color-ink);
    font-variant-numeric: tabular-nums;
  }
  .pessoa
  {
    display: grid;
    gap: var(--space-8);
    width: 100%;
    padding: var(--space-12) var(--space-8);
    border: 0;
    border-top: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    background: transparent;
    text-align: left;
    cursor: pointer;
  }
  .pessoa:hover { background: var(--color-hover); }
  .pessoa:focus-visible
  {
    outline: 2px solid var(--color-accent);
    outline-offset: -2px;
  }
  .lista-pessoa,
  .ajuda-bloco
  {
    display: grid;
    gap: var(--space-8);
  }
  .ajuda-bloco
  {
    padding-top: var(--space-12);
    border-top: 1px solid var(--color-line);
  }
  .ajuda-bloco:first-child
  {
    padding-top: 0;
    border-top: 0;
  }
  .card-pessoa
  {
    display: grid;
    gap: var(--space-4);
    width: 100%;
    padding: var(--space-12);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    background: var(--color-surface);
    text-align: left;
    cursor: pointer;
  }
  .card-pessoa:hover { background: var(--color-hover); }
  .card-pessoa.excedente
  {
    background: var(--alerta-fundo);
    box-shadow: var(--shadow-warn-row);
  }
  .card-pessoa-topo
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-8);
  }
  .card-pessoa strong
  {
    color: var(--color-ink);
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
  }
  .card-pessoa-titulo
  {
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }
  .card-pessoa-meta
  {
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
  }
  .miolo
  {
    display: grid;
    gap: var(--space-12);
  }
  .impacto-excedente
  {
    display: grid;
    gap: var(--space-8);
  }
  .resumo-excedente
  {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-8);
    margin: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
  }
  .resumo-excedente-titulo
  {
    color: var(--color-warn);
    font-weight: 600;
  }
  .resumo-excedente .separador { color: var(--color-faint); }
  .resumo-excedente .estouro { color: var(--color-danger); }
  .faixa-pos-fechamento
  {
    margin: 0;
    color: var(--color-warn);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
    font-weight: 600;
  }
  .bloco-excedente-topo
  {
    display: grid;
    gap: var(--space-12);
    padding-bottom: var(--space-12);
    border-bottom: 1px solid var(--color-line);
  }
  .rodape-etapas
  {
    display: flex;
    padding: var(--space-4) 0 var(--space-16);
  }
  .faixa-fechada
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-8) var(--space-12);
    padding: var(--space-8) 0;
    border-top: 1px solid var(--color-line);
    border-bottom: 1px solid var(--color-line);
  }
  .grupo-pessoa,
  .bloco-gaveta
  {
    display: grid;
    gap: var(--space-8);
    padding-top: var(--space-12);
    border-top: 1px solid var(--color-line);
  }
  .impacto-campo
  {
    display: grid;
    gap: var(--space-8);
  }
  .rotulo-campo
  {
    margin: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    font-weight: 600;
  }
  .lista-impactados
  {
    display: grid;
    gap: 0;
    max-height: 180px;
    overflow: auto;
    margin: 0;
    padding: 0;
    border-top: 1px solid var(--color-line);
    list-style: none;
  }
  .lista-impactados li
  {
    border-bottom: 1px solid var(--color-line);
    font-size: var(--font-size-sm);
  }
  .linha-impactado
  {
    display: grid;
    grid-template-columns: auto 5.2rem minmax(0, 1fr);
    align-items: center;
    gap: var(--space-8);
    padding: var(--space-4) 0;
    cursor: pointer;
  }
  .linha-impactado input
  {
    margin: 0;
    accent-color: var(--color-accent);
    cursor: pointer;
  }
  .linha-impactado code
  {
    color: var(--color-ink);
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
  }
  .linha-impactado span
  {
    overflow: hidden;
    color: var(--color-ink);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .dropzone
  {
    display: grid;
    place-items: center;
    gap: var(--space-8);
    width: 100%;
    min-height: 112px;
    padding: var(--space-24) var(--space-16);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-panel);
    background: var(--color-field);
    color: var(--color-ink);
    font-family: var(--font-ui);
    text-align: center;
    cursor: pointer;
    transition: background var(--motion-fast) var(--motion-ease), border-color var(--motion-fast) var(--motion-ease);
  }
  .dropzone:hover,
  .dropzone.ativa
  {
    border-color: var(--color-accent);
    background: var(--color-hover);
  }
  .dropzone:focus-visible
  {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
  .dropzone strong
  {
    font-size: var(--font-size-ui);
    font-weight: 600;
  }
  .dropzone span,
  .alvo-comparacao
  {
    color: var(--color-muted);
    font-size: var(--font-size-sm);
  }
  .alvo-comparacao { margin: 0; }
  .alvo-comparacao strong { color: var(--color-ink); font-weight: 600; }
  .lista-lidos
  {
    display: grid;
    gap: 0;
    margin: 0;
    padding: 0;
    border-top: 1px solid var(--color-line);
    list-style: none;
  }
  .lista-lidos li
  {
    border-bottom: 1px solid var(--color-line);
    font-size: var(--font-size-sm);
  }
  .linha-diff
  {
    display: grid;
    grid-template-columns: auto 5.5rem minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-8);
    min-width: 0;
    padding: var(--space-8) 0;
    cursor: pointer;
  }
  .linha-diff input
  {
    margin: 0;
    accent-color: var(--color-accent);
    cursor: pointer;
  }
  .lista-lidos code
  {
    color: var(--color-ink);
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
  }
  .texto-diff
  {
    display: grid;
    min-width: 0;
    gap: var(--space-4);
  }
  .titulo-diff
  {
    overflow: hidden;
    color: var(--color-ink);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .detalhe-mudanca
  {
    color: var(--color-muted);
    font-size: var(--font-size-xs);
  }
  .lista-lidos small { color: var(--color-muted); font-size: var(--font-size-xs); }
  .link-anteriores
  {
    justify-self: start;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
    text-decoration: underline;
    text-underline-offset: 2px;
    cursor: pointer;
  }
  .link-anteriores:hover { color: var(--color-ink); }
  .link-anteriores:focus-visible
  {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
  .resumo-importacao { margin: 0; color: var(--color-muted); font-size: var(--font-size-sm); }
  .barra-massa
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-8);
    padding: var(--space-8) 0;
    border-top: 1px solid var(--color-line);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .acoes-massa,
  .cabeca-provaveis
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-8);
  }
  .bloco-provaveis,
  .previa-cap
  {
    display: grid;
    gap: var(--space-8);
    padding-top: var(--space-12);
    border-top: 1px solid var(--color-line);
  }
  .previa-linha
  {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-4);
    margin: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
  }
  .previa-linha strong { color: var(--color-ink); font-weight: 600; }
  .lista-previa-cap
  {
    display: grid;
    gap: var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
  }
  .lista-previa-cap li.alerta { color: var(--color-warn); }
  progress { width: 100%; }
  .etapa > :global(label) { flex: 1; min-width: 8rem; }
  @media (width <= 800px)
  {
    .etapa { display: grid; }
  }
</style>
