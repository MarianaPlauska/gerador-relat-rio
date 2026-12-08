<script lang="ts">
  import { agoraLocal, estaConcluido, fotoVazia, lerCards, lerCsvDemandas, mesclarNaFoto, somarDias, type CardSnapshot, type LinhaHistorico, type Snapshot } from '@supervisao/core';
  import type { Dados, GovernancaSemana } from '#lib/armazenamento.ts';
  import { lerColagem } from '#lib/colagem.ts';
  import type { EtapaItem } from '#lib/governanca.ts';
  import { linhaDoExtrato } from '#lib/governanca.ts';
  import { acharModelo, blocosDoRelatorio, chaveDoRelatorio } from '#lib/modelos.ts';
  import { lerImagem } from '#lib/ocr.ts';
  import { baixarPdf } from '#lib/pdf.ts';
  import { contextoDoRelatorio, dataCurta, periodoDaSemana } from '#lib/semana.ts';
  import { painelExecutivo } from '#lib/textosExecutivo.ts';
  import { Button, DataTable, EmptyState, Icon, Input, MetricBar, SegmentedControl, Select, SideDrawer, StatusLozenge } from '#lib/ui/index.ts';
  import { fotosDoProjeto, horasDaDemanda } from '#lib/visao.ts';
  import
  {
    RECOMENDACAO_FATIAR, bufferPeloHistorico, calibracao, capacidadeComBuffer, emAndamento, rightSizing, sugerirPrazoSLE, wipPorPessoa,
    type ConfigFluxo, type MapaSle,
  } from '#lib/fluxo/motorFluxo.ts';
  import { analisarExcedente, calcularProbabilidadePdi } from '#lib/semana/analiseTempo.ts';
  import { gerarDossieExterno } from '#lib/correlacao/dossie.ts';
  import { carregarConfigIa, MODELO_PADRAO, salvarConfigIa, sintetizarComIaGratuita, type ConfigIaOpcional, type ProvedorIaGratuita } from '#lib/correlacao/iaOpcional.ts';
  import { carregarGitMd, correlacionarDemanda, parseMarkdownGit, salvarGitMd, type ItemGitMd } from '#lib/correlacao/motorCorrelacao.ts';
  import { aplicarEtapas, etapasVisiveis } from './etapas.ts';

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
  const dono = (card: CardSnapshot) => card.responsavelEtapaAtual ?? card.responsaveis[0];
  const nome = (id?: string) => dados.pessoas.find((pessoa) => pessoa.id === id)?.nome ?? id ?? 'Sem responsável';
  const prazoCsv = (card: CardSnapshot) => card.vencimento ?? card.previsao;
  const prazoSle = (card: CardSnapshot) => sugerirPrazoSLE(card.sistema, card.abertura && card.abertura > semana ? card.abertura : semana, sle);
  const pesoPrioridade = (prioridade?: string): number =>
  {
    const p = (prioridade ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (/critica|urgent/.test(p)) return 0;
    if (/\balta\b/.test(p)) return 1;
    if (/normal|media/.test(p)) return 2;
    if (/baixa/.test(p)) return 3;
    return 4;
  };
  const compararPrioridadeEPrazo = (a: CardSnapshot, b: CardSnapshot): number =>
  {
    const pa = pesoPrioridade(a.prioridadeCard);
    const pb = pesoPrioridade(b.prioridadeCard);
    if (pa !== pb) return pa - pb;
    const da = (gov.prazoAssumido?.[a.codigo] ?? prazoCsv(a) ?? '9999-99-99').slice(0, 10);
    const db = (gov.prazoAssumido?.[b.codigo] ?? prazoCsv(b) ?? '9999-99-99').slice(0, 10);
    if (da !== db) return da.localeCompare(db);
    return a.codigo.localeCompare(b.codigo, 'pt-BR');
  };
  const linhas = $derived([...abertas]
    .sort(compararPrioridadeEPrazo)
    .map((card) => ({ card, sugerido: prazoSle(card), tamanho: rightSizing(card, sle, config) })));
  const riscos = $derived(linhas.filter(({ card, sugerido, tamanho }) =>
  {
    const assumido = (gov.prazoAssumido?.[card.codigo] ?? prazoCsv(card) ?? '').slice(0, 10);
    return tamanho.fatiar || (!!assumido && assumido < sugerido);
  }));
  const horas = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const codigosRisco = $derived(new Set(riscos.map(({ card }) => card.codigo)));
  const excedente = $derived(analisarExcedente(abertas, gov.extrato, dados.pessoas));
  const codigosExcedente = $derived(new Set(excedente.codigosExcedente.map((c) => c.toUpperCase())));
  const cardsExcedentes = $derived(abertas.filter((card) => codigosExcedente.has(card.codigo.trim().toUpperCase())));
  let filtroPessoa = $state('todos');
  let filtroRisco = $state('todas');
  const opcoesPessoa = $derived([
    { id: 'todos', label: 'Todos' },
    ...pessoas
      .filter((pessoa) => linhas.some(({ card }) => dono(card) === pessoa.id))
      .map((pessoa) => ({ id: pessoa.id, label: pessoa.nome.split(' ')[0] ?? pessoa.nome })),
  ]);
  const visiveis = $derived(linhas.filter(({ card }) =>
  {
    const pessoaOk = filtroPessoa === 'todos' || dono(card) === filtroPessoa;
    if (!pessoaOk) return false;
    if (filtroRisco === 'riscos') return codigosRisco.has(card.codigo);
    if (filtroRisco === 'excedentes') return codigosExcedente.has(card.codigo.toUpperCase());
    return true;
  }));
  const opcoesFiltroLista = $derived([
    { id: 'todas', label: 'Todas' },
    { id: 'riscos', label: `Só riscos de prazo (${riscos.length})` },
    ...(excedente.extratoCongelado ? [{ id: 'excedentes', label: `Só excedentes (${excedente.totalCards})` }] : []),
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
      horas: item.horas ? `${horas(item.horas)}h` : '—',
      motivo: item.motivo,
    },
  })));
  let aberta = $state('');
  let gavetaDemanda = $state(false);
  let gavetaCapacidade = $state(false);
  let gavetaAdicionar = $state(false);
  let simuladorAberto = $state(false);
  let simuladorPessoa = $state('');
  let urgenciaSelecionada = $state('__nova__');
  let nomeUrgencia = $state('');
  let horasUrgencia = $state('6');
  let cardsAdiados = $state<string[]>([]);
  let feedbackSimulador = $state('');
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

  type DiffImportacao = {
    card: CardSnapshot;
    tipo: 'novo' | 'alterado' | 'igual' | 'anterior';
    mudancas: string[];
  };

  const normalizarTexto = (texto?: string) => (texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g, ' ').trim();
  const chaveUnicaCard = (codigo?: string, titulo?: string): string =>
  {
    const match = (codigo ?? '').match(/\d+/);
    if (match) return `num:${String(parseInt(match[0], 10))}`;
    const texto = normalizarTexto(titulo);
    return texto ? `titulo:${texto}` : '';
  };
  const chaveDoCard = (card: CardSnapshot) => chaveUnicaCard(card.codigo, card.titulo ?? card.assunto);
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
      .sort(compararPrioridadeEPrazo)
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
          mudancas.push(`Prioridade ${prioAtual || '—'} → ${prioNova}`);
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
          mudancas.push(`Horas ${horasAtual ? `${horas(horasAtual)}h` : '—'} → ${horas(horasNova)}h`);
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

  const opcoesUrgencia = $derived([
    { id: '__nova__', label: 'Nova urgência' },
    ...cardsExcedentes.map((card) => ({ id: card.codigo, label: `${card.codigo} · ${card.titulo || card.assunto || 'Sem título'}` })),
  ]);
  const opcoesPessoaSimulador = $derived(pessoas.map((pessoa) => ({ id: pessoa.id, label: pessoa.nome })));
  const cardUrgencia = $derived(cardsExcedentes.find((card) => card.codigo === urgenciaSelecionada));
  const horasSimuladas = $derived(cardUrgencia ? horasDaDemanda(cardUrgencia) : (numeroDe(horasUrgencia) ?? 0));
  const tituloUrgencia = $derived(cardUrgencia?.titulo || cardUrgencia?.assunto || nomeUrgencia.trim() || 'Nova urgência');
  const cargaPessoaAtual = $derived(excedente.porPessoa.find((pessoa) => pessoa.pessoaId === simuladorPessoa));
  const capacidadePessoa = $derived(capacidades.find((pessoa) => pessoa.pessoaId === simuladorPessoa));
  const cargaBasePessoa = $derived((cargaPessoaAtual?.horasPlanejado ?? capacidadePessoa?.planejado ?? 0) + (cargaPessoaAtual?.horasExcedente ?? 0));
  const pessoaRecebeCard = $derived(!!cardUrgencia && dono(cardUrgencia) !== simuladorPessoa);
  const incrementoCarga = $derived(urgenciaSelecionada === '__nova__' || pessoaRecebeCard ? horasSimuladas : 0);
  const cargaProjetada = $derived(cargaBasePessoa + incrementoCarga);
  const capacidadePlanejavel = $derived(capacidadePessoa?.planejavel ?? 0);
  const horasParaTroca = $derived(Math.max(0, cargaProjetada - capacidadePlanejavel));
  const cardsCandidatosTroca = $derived(abertas.filter((card) => dono(card) === simuladorPessoa
    && card.codigo !== urgenciaSelecionada
    && horasDaDemanda(card) > 0).sort((a, b) =>
  {
    const prioridade = pesoPrioridade(b.prioridadeCard) - pesoPrioridade(a.prioridadeCard);
    if (prioridade) return prioridade;
    const prazoA = (gov.prazoAssumido?.[a.codigo] ?? prazoCsv(a) ?? '9999-99-99').slice(0, 10);
    const prazoB = (gov.prazoAssumido?.[b.codigo] ?? prazoCsv(b) ?? '9999-99-99').slice(0, 10);
    if (prazoA !== prazoB) return prazoB.localeCompare(prazoA);
    return horasDaDemanda(b) - horasDaDemanda(a);
  }));
  const sugestoesTroca = $derived.by(() =>
  {
    if (!simuladorPessoa || horasParaTroca <= 0) return [] as CardSnapshot[];
    const selecionadas: CardSnapshot[] = [];
    let acumulado = 0;
    for (const card of cardsCandidatosTroca)
    {
      if (acumulado >= horasParaTroca) break;
      selecionadas.push(card);
      acumulado += horasDaDemanda(card);
    }
    return selecionadas;
  });
  const horasAdiadas = $derived(abertas.filter((card) => cardsAdiados.includes(card.codigo)).reduce((total, card) => total + horasDaDemanda(card), 0));
  const cargaLiquida = $derived(Math.max(0, cargaProjetada - horasAdiadas));
  const wipProjetado = $derived((wips.get(simuladorPessoa)?.wip ?? 0)
    + (urgenciaSelecionada === '__nova__' ? 1 : pessoaRecebeCard && cardUrgencia && emAndamento(cardUrgencia) ? 1 : 0)
    - abertas.filter((card) => cardsAdiados.includes(card.codigo) && dono(card) === simuladorPessoa && emAndamento(card)).length);
  const totalParalelo = $derived(Math.max(0, [...wips.values()].reduce((total, item) => total + item.wip, 0)
    + (urgenciaSelecionada === '__nova__' ? 1 : 0)
    - abertas.filter((card) => cardsAdiados.includes(card.codigo) && emAndamento(card)).length));
  const excedenteProjetado = $derived(Math.max(0, excedente.totalHoras
    + (urgenciaSelecionada === '__nova__' ? horasSimuladas : pessoaRecebeCard ? horasSimuladas : 0)
    - horasAdiadas));
  const pdiProjetado = $derived(calcularProbabilidadePdi(
    historico,
    abertas.filter((card) => !cardsAdiados.includes(card.codigo)).map((card) => cardUrgencia?.codigo === card.codigo ? { ...card, responsaveis: simuladorPessoa ? [simuladorPessoa] : [], responsavelEtapaAtual: simuladorPessoa } : card)
      .concat(urgenciaSelecionada === '__nova__' && horasSimuladas > 0 ? [{ codigo: 'SIM-URGENCIA', sistema: 'Sistema', titulo: tituloUrgencia, responsaveis: simuladorPessoa ? [simuladorPessoa] : [], ...(simuladorPessoa ? { responsavelEtapaAtual: simuladorPessoa } : {}), horasEstimadas: horasSimuladas, origens: ['demandas'] }] : []),
    sle,
    metaPdi,
    excedenteProjetado,
    capacidadeTotal,
  ));

  function abrirSimulador()
  {
    simuladorPessoa = excedente.porPessoa[0]?.pessoaId ?? pessoas[0]?.id ?? '';
    urgenciaSelecionada = '__nova__';
    nomeUrgencia = '';
    horasUrgencia = '6';
    cardsAdiados = [];
    feedbackSimulador = '';
    simuladorAberto = true;
  }

  function selecionarUrgencia(codigo: string)
  {
    urgenciaSelecionada = codigo;
    const card = cardsExcedentes.find((item) => item.codigo === codigo);
    if (card)
    {
      nomeUrgencia = card.titulo || card.assunto || card.codigo;
      horasUrgencia = String(horasDaDemanda(card));
      if (dono(card)) simuladorPessoa = dono(card)!;
    }
    cardsAdiados = [];
    feedbackSimulador = '';
  }

  $effect(() =>
  {
    if (simuladorAberto) cardsAdiados = sugestoesTroca.map((card) => card.codigo);
  });

  function alternarAdiar(codigo: string)
  {
    cardsAdiados = cardsAdiados.includes(codigo) ? cardsAdiados.filter((item) => item !== codigo) : [...cardsAdiados, codigo];
    feedbackSimulador = '';
  }

  async function copiarJustificativa()
  {
    const trocas = cardsAdiados.length ? cardsAdiados.join(' e ') : 'nenhum card';
    const justificativa = [
      `Para absorver ${tituloUrgencia} (${horas(horasSimuladas)}h) com ${nome(simuladorPessoa)} esta semana, precisamos mover ${trocas} para a próxima semana.`,
      `A carga projetada fica em ${horas(cargaProjetada)}h; após a troca, ${horas(cargaLiquida)}h de ${horas(capacidadePlanejavel)}h planejáveis, com ${wipProjetado} card(s) em paralelo.`,
      `A probabilidade estimada do PDI passa para ${pdiProjetado.probabilidadePct}% (${pdiProjetado.resumo}).`,
    ].join('\n');
    try
    {
      await navigator.clipboard.writeText(justificativa);
      feedbackSimulador = 'Justificativa copiada.';
    }
    catch
    {
      feedbackSimulador = 'Não foi possível copiar. Selecione e copie o texto abaixo.';
    }
  }

  const opcoesResponsavel = $derived([
    { id: '', label: 'Sem responsável' },
    ...pessoas.map((p) => ({ id: p.id, label: p.nome })),
  ]);
  const opcoesCategoria = [
    { id: 'Suporte', label: 'Suporte' },
    { id: 'Ajustes', label: 'Ajustes' },
    { id: 'Sistema', label: 'Sistema' },
  ];
  const opcoesPrioridade = [
    { id: 'Crítica', label: 'Crítica' },
    { id: 'Alta', label: 'Alta' },
    { id: 'Normal', label: 'Normal' },
    { id: 'Baixa', label: 'Baixa' },
  ];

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
        prioridade: card.prioridadeCard || '—',
        horas: horasDaDemanda(card) ? `${horas(horasDaDemanda(card))}h` : '—',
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
    feedbackCorrelacao = '';
    respostaIa = '';
    erroIa = '';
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
    const indice = foto ? dados.fotos.findIndex((f) => f === foto || (f.data === foto.data && (f.pasta ?? dados.prefixo ?? 'DEV').toUpperCase() === (foto.pasta ?? projeto).toUpperCase())) : -1;
    if (indice >= 0)
    {
      const atualizada = mesclarNaFoto(dados.fotos[indice]!, {}, novos, [], { pasta: projeto });
      dados.fotos = dados.fotos.map((item, i) => (i === indice ? atualizada : item));
    }
    else
    {
      const base = foto ? { ...foto, pasta: projeto } : { ...fotoVazia(dataAlvo), pasta: projeto };
      const criada = mesclarNaFoto(base, {}, novos, [], { pasta: projeto });
      dados.fotos = [...dados.fotos, criada];
    }
    gravarAgora();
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
        encontrados.push(...lido.cards.filter((c) => !estaConcluido(c)));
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
    if (!selecionadasParaAdicionar.length) return;
    inserirDemandasNaSemana(selecionadasParaAdicionar.map((d) => d.card));
    lidosImportacao = [];
    avisoImportacao = '';
    mostrarAnteriores = false;
    desmarcadosImportacao = [];
    marcadosAnteriores = [];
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

  function numeroDe(texto: string): number | undefined
  {
    if (texto.trim() === '') return undefined;
    const n = Number(texto.replace(',', '.'));
    return Number.isFinite(n) ? Math.max(0, n) : undefined;
  }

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

  const CAUSAS_RAPIDAS = [
    'Suporte crítico',
    'Dependência externa',
    'Escopo maior que o previsto',
    'Aguardando cliente',
    'Bloqueio técnico',
  ];
  const opcoesCausa = [
    { id: '', label: 'Não informado' },
    ...CAUSAS_RAPIDAS.map((c) => ({ id: c, label: c })),
    { id: '__outro__', label: 'Outro (escrever)' },
  ];

  let buscaDependencia = $state('');
  let buscaImpactados = $state('');
  let gitMd = $state<ItemGitMd[]>([]);
  let inputArquivoMd = $state<HTMLInputElement>();
  let feedbackCorrelacao = $state('');
  let iaAberta = $state(false);
  let cfgIa = $state<ConfigIaOpcional>(carregarConfigIa());
  let rodandoIa = $state(false);
  let respostaIa = $state('');
  let erroIa = $state('');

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

  async function importarMarkdownGit(arquivos: File[])
  {
    if (!arquivos.length) return;
    feedbackCorrelacao = '';
    const novos: ItemGitMd[] = [];
    for (const arquivo of arquivos)
    {
      const texto = await arquivo.text();
      novos.push(...parseMarkdownGit(texto, arquivo.name));
    }
    if (!novos.length)
    {
      feedbackCorrelacao = 'Nenhum bloco reconhecido no arquivo .md.';
      return;
    }
    const mapa = new Map<string, ItemGitMd>();
    for (const item of [...gitMd, ...novos]) mapa.set(`${item.origem}:${item.titulo}`, item);
    gitMd = [...mapa.values()];
    salvarGitMd(projeto, gitMd);
    feedbackCorrelacao = `${novos.length} ${novos.length === 1 ? 'registro lido' : 'registros lidos'} do Git (.md).`;
  }

  function limparGitMd()
  {
    gitMd = [];
    salvarGitMd(projeto, []);
    feedbackCorrelacao = 'Histórico .md do Git limpo.';
  }

  function montarDossieAtual(): string
  {
    if (!selecionada || !correlacaoSelecionada) return '';
    const card = selecionada.card;
    const infoExc = gov.excedentePorItem?.[card.codigo];
    return gerarDossieExterno({
      card,
      responsavel: nome(dono(card)),
      horas: horasDaDemanda(card),
      ehExcedente: codigosExcedente.has(card.codigo.toUpperCase()),
      motivoEntrada: infoExc?.motivo,
      impactados: infoExc?.impactados,
      correlacao: correlacaoSelecionada,
    });
  }

  async function copiarDossieCard()
  {
    const texto = montarDossieAtual();
    if (!texto) return;
    try
    {
      await navigator.clipboard.writeText(texto);
      feedbackCorrelacao = 'Dossiê anonimizado copiado (< 8K tokens).';
    }
    catch
    {
      feedbackCorrelacao = 'Não consegui copiar automaticamente.';
    }
  }

  function atualizarCfgIa(patch: Partial<ConfigIaOpcional>)
  {
    cfgIa = { ...cfgIa, ...patch };
    salvarConfigIa(cfgIa);
  }

  async function rodarSinteseIa()
  {
    const dossie = montarDossieAtual();
    if (!dossie) return;
    rodandoIa = true;
    erroIa = '';
    respostaIa = '';
    try
    {
      respostaIa = await sintetizarComIaGratuita(dossie, cfgIa);
    }
    catch (falha)
    {
      erroIa = falha instanceof Error ? falha.message : String(falha);
    }
    finally
    {
      rodandoIa = false;
    }
  }

  async function copiarRespostaIa()
  {
    if (!respostaIa) return;
    try
    {
      await navigator.clipboard.writeText(respostaIa);
      feedbackCorrelacao = 'Síntese copiada.';
    }
    catch
    {
      feedbackCorrelacao = 'Não consegui copiar a síntese.';
    }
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

  function definirDependencia(codigo: string, dependeDe: string)
  {
    const g = garantirGov();
    g.dependenciaPorItem = { ...g.dependenciaPorItem };
    const limpo = dependeDe.trim().toUpperCase();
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

  function definirCapacidadePessoa(pessoaId: string, valor: string)
  {
    const n = Number(valor.replace(',', '.'));
    if (valor.trim() === '' || !Number.isFinite(n)) return;
    const horasSemana = Math.min(120, Math.max(4, Math.round(n * 10) / 10));
    dados.pessoas = dados.pessoas.map((p) => (p.id === pessoaId ? { ...p, capacidadeHorasSemana: horasSemana } : p));
    gravarAgora();
  }

  function definirBuffer(pessoaId: string, valor: string)
  {
    const n = Number(valor);
    const bufferPorPessoa = { ...dados.fluxo?.bufferPorPessoa };
    if (valor === '' || !Number.isFinite(n)) delete bufferPorPessoa[pessoaId];
    else bufferPorPessoa[pessoaId] = Math.min(80, Math.max(0, n));
    dados.fluxo = { ...dados.fluxo, bufferPorPessoa };
    gravarAgora();
  }

  function definirAjuste(campo: 'bufferPct' | 'wipMax', valor: string)
  {
    const n = Number(valor);
    dados.fluxo = { ...dados.fluxo, [campo]: valor === '' || !Number.isFinite(n) ? undefined : n };
    gravarAgora();
  }

  async function marcarApresentado(sim: boolean)
  {
    const g = garantirGov();
    g.extratoSegundaApresentado = sim;
    if (sim) g.extratoApresentadoEm = agoraLocal();
    else delete g.extratoApresentadoEm;
    publicarGov();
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
</script>

<p class="nota">{avisoLeitura}</p>

{#if calibrar.length}
  {#each calibrar as item (item.motivo)}
    <p class="nota">{item.recomendacao}</p>
  {/each}
{/if}

<section class="bloco" aria-label="Capacidade da equipe">
  <header class="cabeca">
    <h2>Capacidade semanal</h2>
    <div class="acoes-cabeca">
      <Button variant="secondary" size="compact" onclick={() => (gavetaAjuda = true)}>
        ?
      </Button>
      <Button variant="secondary" size="compact" onclick={() => (gavetaCapacidade = true)}>Ajustar capacidade</Button>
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
      <h3>Excedente pós-congelamento</h3>
      <p class="nota">
        Tudo o que entra na semana depois que você congela o extrato de segunda (manual, por print ou por CSV) recebe o selo <strong>Excedente</strong> em âmbar.
        Essas horas entram na conta de carga por pessoa e disparam automaticamente a tabela de sugestões de repriorização para proteger o prazo do plano original.
      </p>
    </div>
    <div class="ajuda-bloco">
      <h3>Em paralelo (limite WIP)</h3>
      <p class="nota">
        Conta quantas demandas da pessoa estão <strong>em andamento</strong> ao mesmo tempo. Acima do limite configurado (padrão 2), o risco de troca de contexto e atraso aumenta. Clique na barra da pessoa para ver exatamente quais cards estão contando.
      </p>
    </div>
    <div class="ajuda-bloco">
      <h3>Horas planejáveis</h3>
      <p class="nota">
        É a carga horária semanal da pessoa descontando o buffer reservado para suporte e urgências. Quando o somatório de planejado + suporte passa desse teto, a barra sinaliza <em>Acima do planejável</em>.
      </p>
    </div>
    <div class="ajuda-bloco">
      <h3>Probabilidade do PDI</h3>
      <p class="nota">
        Estimativa de fechar o mês dentro da meta de entregas no prazo (<strong>≥ 75% nov · ≥ 80% dez · ≥ 85% jan</strong>), combinando o ritmo recente das semanas, o tempo típico por tipo (SLE P50/P85) e o peso do excedente na semana.
      </p>
    </div>
  </div>
</SideDrawer>

<SideDrawer bind:open={gavetaCapacidade} title="Ajustar capacidade">
  <div class="miolo">
    <p class="nota">A reserva fica livre para suporte e urgência. As alterações atualizam as barras na hora.</p>
    <Input
      label="Buffer padrão (%)"
      type="number"
      min="0"
      max="80"
      step="5"
      value={dados.fluxo?.bufferPct !== undefined ? String(dados.fluxo.bufferPct) : ''}
      placeholder={String(config.bufferPct)}
      aodigitar={(valor) => definirAjuste('bufferPct', valor)}
    />
    <Input
      label="Máx. simultâneas"
      type="number"
      min="1"
      max="6"
      step="1"
      value={dados.fluxo?.wipMax !== undefined ? String(dados.fluxo.wipMax) : ''}
      placeholder={String(config.wipMax)}
      aodigitar={(valor) => definirAjuste('wipMax', valor)}
    />
    {#each capacidades as pessoa (pessoa.pessoaId)}
      {@const cadastro = pessoas.find((item) => item.id === pessoa.pessoaId)}
      {@const historico = cadastro ? bufferPeloHistorico(cards, cadastro, hoje) : undefined}
      <div class="grupo-pessoa">
        <h3>{pessoa.nome}</h3>
        <Input
          label="Carga horária semanal (h)"
          type="number"
          min="4"
          max="120"
          step="1"
          value={cadastro ? String(cadastro.capacidadeHorasSemana) : String(pessoa.capacidade)}
          aodigitar={(valor) => definirCapacidadePessoa(pessoa.pessoaId, valor)}
        />
        <Input
          label="Buffer individual (%)"
          type="number"
          min="0"
          max="80"
          step="5"
          value={dados.fluxo?.bufferPorPessoa?.[pessoa.pessoaId] !== undefined ? String(dados.fluxo.bufferPorPessoa[pessoa.pessoaId]) : ''}
          placeholder={String(config.bufferPct)}
          aodigitar={(valor) => definirBuffer(pessoa.pessoaId, valor)}
        />
        {#if historico !== undefined && historico !== pessoa.bufferPct}
          <Button variant="ghost" size="compact" onclick={() => definirBuffer(pessoa.pessoaId, String(historico))}>
            Usar o histórico de suporte ({historico}%)
          </Button>
        {/if}
      </div>
    {/each}
  </div>
</SideDrawer>

<section class="bloco" aria-label="Compromisso da semana">
  <header class="cabeca">
    <h2>O que entra na semana · {linhas.length}</h2>
    <div class="acoes-cabeca">
      <Button variant="ghost" size="compact" onclick={abrirSimulador}>Simular impacto</Button>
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

<SideDrawer bind:open={simuladorAberto} title="Simular impacto">
  <div class="miolo">
    <p class="nota">Teste a entrada de uma urgência e veja a carga, o trabalho em paralelo e a estimativa do PDI antes de mudar o plano.</p>
    <Select label="Urgência" value={urgenciaSelecionada} options={opcoesUrgencia} aomudar={selecionarUrgencia} />
    {#if urgenciaSelecionada === '__nova__'}
      <Input label="Nome da urgência" bind:value={nomeUrgencia} placeholder="Ex.: Ajuste crítico de staging" />
      <Input label="Horas estimadas" type="number" min="0" step="0.5" bind:value={horasUrgencia} placeholder="Ex.: 6" />
    {/if}
    <Select label="Quem vai absorver" value={simuladorPessoa} options={opcoesPessoaSimulador} aomudar={(valor) =>
    {
      simuladorPessoa = valor;
      cardsAdiados = [];
      feedbackSimulador = '';
    }} />

    <div class="sim-metricas" aria-live="polite">
      <p><strong>Nova carga</strong><span>{horas(cargaBasePessoa)}h + {horas(incrementoCarga)}h = {horas(cargaProjetada)}h / {horas(capacidadePessoa?.capacidade ?? 0)}h · planejável {horas(capacidadePlanejavel)}h{cargaProjetada > capacidadePlanejavel ? ` · estoura em ${horas(horasParaTroca)}h` : ' · cabe na capacidade'}</span></p>
      <p><strong>Em paralelo</strong><span>{[...wips.values()].reduce((total, item) => total + item.wip, 0)} → {totalParalelo} cards · {nome(simuladorPessoa)}: {wipProjetado}</span></p>
      <p><strong>Probabilidade do PDI</strong><span>{pdiProjetado.probabilidadePct}% · {pdiProjetado.resumo}</span></p>
    </div>

    <section class="sim-trocas" aria-label="Trocas sugeridas">
      <div class="sim-trocas-topo"><h3>Troca sugerida</h3><span>{horasAdiadas ? `${horas(horasAdiadas)}h adiadas` : `${horas(horasParaTroca)}h para compensar`}</span></div>
      {#if sugestoesTroca.length}
        <ul class="sim-lista">
          {#each sugestoesTroca as card (card.codigo)}
            <li>
              <code>{card.codigo}</code><span>{card.titulo || card.assunto || 'Sem título'} · {horas(horasDaDemanda(card))}h</span>
              <Button variant={cardsAdiados.includes(card.codigo) ? 'primary' : 'secondary'} size="compact" onclick={() => alternarAdiar(card.codigo)}>{cardsAdiados.includes(card.codigo) ? 'Adiar' : 'Manter'}</Button>
            </li>
          {/each}
        </ul>
      {:else if horasParaTroca > 0}
        <p class="nota">Não há cards suficientes dessa pessoa para cobrir o excedente estimado.</p>
      {:else}
        <p class="nota">A carga projetada cabe no planejável; nenhuma troca é necessária.</p>
      {/if}
    </section>

    <Button variant="primary" onclick={copiarJustificativa}>Copiar justificativa para a gestão</Button>
    {#if feedbackSimulador}<p class="nota" role="status">{feedbackSimulador}</p>{/if}
    {#if feedbackSimulador.startsWith('Não foi possível')}
      <pre class="texto-justificativa">Para absorver {tituloUrgencia} ({horas(horasSimuladas)}h) com {nome(simuladorPessoa)} esta semana, precisamos mover {cardsAdiados.length ? cardsAdiados.join(' e ') : 'nenhum card'} para a próxima semana.
A carga projetada fica em {horas(cargaProjetada)}h; após a troca, {horas(cargaLiquida)}h de {horas(capacidadePlanejavel)}h planejáveis, com {wipProjetado} card(s) em paralelo.
A probabilidade estimada do PDI passa para {pdiProjetado.probabilidadePct}% ({pdiProjetado.resumo}).</pre>
    {/if}
  </div>
</SideDrawer>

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
        options={opcoesCategoria}
        aomudar={(valor) => (novaCategoria = valor as 'Suporte' | 'Ajustes' | 'Sistema')}
      />
      <Select
        label="Prioridade"
        value={novaPrioridade}
        options={opcoesPrioridade}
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
                  <code>{item.card.codigo.trim().toUpperCase() || '—'}</code>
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
                    <code>{item.card.codigo.trim().toUpperCase() || '—'}</code>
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

        {#if novosEAlterados.length || itensAnteriores.length}
          <Button variant="primary" disabled={!selecionadasParaAdicionar.length} onclick={confirmarDemandasImportadas}>
            Adicionar {selecionadasParaAdicionar.length} {selecionadasParaAdicionar.length === 1 ? 'demanda' : 'demandas'} à semana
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
        <p class="nota">Planejamento fechado — novas demandas adicionadas agora entram marcadas como Excedente.</p>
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
      <SegmentedControl label="Filtrar por pessoa" bind:value={filtroPessoa} options={opcoesPessoa} />
      <SegmentedControl
        label="Filtrar por risco ou excedente"
        bind:value={filtroRisco}
        emphasis="riscos"
        options={opcoesFiltroLista}
      />
    </div>
    <DataTable
      columns={colunas}
      rows={tabela}
      caption={`${visiveis.length} de ${linhas.length} demandas. Clique numa linha para ver as etapas.`}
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
        <dt>Prioridade</dt><dd>{card.prioridadeCard || '—'}</dd>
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
        options={opcoesCausa}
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
      </div>
      {#if correlacaoSelecionada}
        <div class="bloco-gaveta">
          <h3>Correlação local (AVANT × Git)</h3>
          {#if correlacaoSelecionada.recorrencia}
            <p class="faixa-pos-fechamento">{correlacaoSelecionada.recorrencia.resumo}</p>
          {/if}
          {#if correlacaoSelecionada.evidencias.length}
            <ul class="lista-correlacao">
              {#each correlacaoSelecionada.evidencias as ev (ev.id)}
                {@const codigoEv = ev.codigo?.trim().toUpperCase()}
                {@const existeNaSemana = !!codigoEv && abertas.some((c) => c.codigo.trim().toUpperCase() === codigoEv)}
                {@const jaImpactada = !!codigoEv && (gov.excedentePorItem?.[card.codigo]?.impactados ?? []).includes(codigoEv)}
                {@const jaDep = !!codigoEv && (gov.dependenciaPorItem?.[card.codigo] ?? '').trim().toUpperCase() === codigoEv}
                <li>
                  <div class="correlacao-info">
                    <code>{codigoEv || (ev.fonte === 'git' ? 'GIT' : '—')}</code>
                    <span class="titulo-diff" title={ev.titulo}>{ev.titulo}</span>
                    {#if ev.motivos.length}
                      <span class="detalhe-mudanca">{ev.motivos.join(' · ')}</span>
                    {/if}
                  </div>
                  {#if codigoEv && codigoEv !== card.codigo.trim().toUpperCase()}
                    {#if ehExcedenteCard && existeNaSemana}
                      <Button
                        variant={jaImpactada ? 'secondary' : 'ghost'}
                        size="compact"
                        onclick={() => alternarImpactadoExcedente(card.codigo, codigoEv)}
                      >
                        {jaImpactada ? 'Impactada' : 'Marcar impacto'}
                      </Button>
                    {:else}
                      <Button
                        variant={jaDep ? 'secondary' : 'ghost'}
                        size="compact"
                        onclick={() => definirDependencia(card.codigo, jaDep ? '' : codigoEv)}
                      >
                        {jaDep ? 'Vinculada' : 'Vincular dep.'}
                      </Button>
                    {/if}
                  {/if}
                </li>
              {/each}
            </ul>
          {:else}
            <p class="nota">Sem correlação forte encontrada no histórico atual. Importe um .md do Git para cruzar PRs e arquivos.</p>
          {/if}
          <div class="acoes-correlacao">
            <Button variant="secondary" size="compact" onclick={copiarDossieCard}>
              Copiar dossiê para análise externa
            </Button>
            <Button variant="ghost" size="compact" onclick={() => inputArquivoMd?.click()}>
              Importar .md do Git{gitMd.length ? ` (${gitMd.length})` : ''}
            </Button>
            {#if gitMd.length}
              <Button variant="ghost" size="compact" onclick={limparGitMd}>Limpar .md</Button>
            {/if}
            <Button variant="ghost" size="compact" onclick={() => (iaAberta = !iaAberta)}>
              {iaAberta ? 'Ocultar API gratuita' : 'Síntese API gratuita (ZDR)'}
            </Button>
          </div>
          <input
            bind:this={inputArquivoMd}
            type="file"
            accept=".md,.txt,text/markdown"
            multiple
            hidden
            aria-label="Importar arquivo Markdown do Git"
            onchange={(evento) =>
            {
              const input = evento.currentTarget;
              const arquivos = [...(input.files ?? [])];
              input.value = '';
              if (arquivos.length) void importarMarkdownGit(arquivos);
            }}
          />
          {#if feedbackCorrelacao}<p class="nota" role="status">{feedbackCorrelacao}</p>{/if}
          {#if iaAberta}
            <div class="painel-ia-zdr">
              <p class="nota">Chave salva apenas neste navegador. O dossiê é anonimizado antes do envio (ZDR).</p>
              <Select
                label="Provedor gratuito (ZDR)"
                value={cfgIa.provedor}
                options={[
                  { id: 'cloudflare', label: 'Cloudflare Workers AI (ZDR)' },
                  { id: 'groq', label: 'Groq API (ativar ZDR no painel)' },
                ]}
                aomudar={(valor) =>
                {
                  const prov = valor as ProvedorIaGratuita;
                  atualizarCfgIa({ provedor: prov, modelo: MODELO_PADRAO[prov] });
                }}
              />
              {#if cfgIa.provedor === 'cloudflare'}
                <Input
                  label="Cloudflare Account ID"
                  value={cfgIa.accountId}
                  placeholder="Ex.: a1b2c3d4..."
                  aodigitar={(valor) => atualizarCfgIa({ accountId: valor })}
                />
              {/if}
              <Input
                label="Token da API"
                type="password"
                value={cfgIa.token}
                placeholder="Cole sua chave gratuita"
                aodigitar={(valor) => atualizarCfgIa({ token: valor })}
              />
              <Input
                label="Modelo"
                value={cfgIa.modelo}
                aodigitar={(valor) => atualizarCfgIa({ modelo: valor })}
              />
              <Button variant="secondary" size="compact" loading={rodandoIa} onclick={rodarSinteseIa}>
                Gerar síntese anonimizada
              </Button>
              {#if erroIa}<p class="erro">{erroIa}</p>{/if}
              {#if respostaIa}
                <pre class="texto-justificativa">{respostaIa}</pre>
                <Button variant="ghost" size="compact" onclick={copiarRespostaIa}>Copiar síntese</Button>
              {/if}
            </div>
          {/if}
        </div>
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
  .cabeca,
  .acoes-cabeca,
  .selos,
  .rito,
  .etapa,
  .filtros
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-12);
  }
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
    padding: var(--space-8) var(--space-12);
    border-left: 3px solid var(--color-warn);
    background: var(--alerta-fundo);
    color: var(--color-ink);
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
  .lista-correlacao
  {
    display: grid;
    margin: 0;
    padding: 0;
    border-top: 1px solid var(--color-line);
    list-style: none;
  }
  .lista-correlacao li
  {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-8);
    padding: var(--space-8) 0;
    border-bottom: 1px solid var(--color-line);
  }
  .correlacao-info
  {
    display: grid;
    min-width: 0;
    gap: var(--space-4);
  }
  .correlacao-info code
  {
    color: var(--color-ink);
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
  }
  .acoes-correlacao
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-8);
  }
  .painel-ia-zdr
  {
    display: grid;
    gap: var(--space-8);
    padding-top: var(--space-8);
    border-top: 1px solid var(--color-line);
  }
  .faixa-fechada
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-8) var(--space-12);
    padding: var(--space-8) var(--space-12);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    background: var(--color-surface);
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
  .sim-metricas,
  .sim-trocas
  {
    display: grid;
    gap: var(--space-8);
  }
  .sim-metricas p
  {
    display: grid;
    gap: var(--space-4);
    margin: 0;
    padding-bottom: var(--space-8);
    border-bottom: 1px solid var(--color-line);
    font-size: var(--font-size-sm);
  }
  .sim-metricas strong { color: var(--color-ink); font-weight: 600; }
  .sim-metricas span { color: var(--color-muted); font-variant-numeric: tabular-nums; }
  .sim-trocas-topo
  {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-8);
  }
  .sim-trocas-topo span { color: var(--color-muted); font-size: var(--font-size-sm); }
  .sim-lista
  {
    display: grid;
    margin: 0;
    padding: 0;
    border-top: 1px solid var(--color-line);
    list-style: none;
  }
  .sim-lista li
  {
    display: grid;
    grid-template-columns: 5rem minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-8);
    padding: var(--space-8) 0;
    border-bottom: 1px solid var(--color-line);
  }
  .sim-lista code { color: var(--color-ink); font-family: var(--font-mono); font-size: var(--font-size-xs); }
  .sim-lista li > span { overflow: hidden; color: var(--color-muted); font-size: var(--font-size-sm); text-overflow: ellipsis; white-space: nowrap; }
  .texto-justificativa
  {
    width: 100%;
    padding: var(--space-8);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    color: var(--color-ink);
    background: var(--color-surface);
    font: inherit;
    white-space: pre-wrap;
  }
  progress { width: 100%; }
  .etapa > :global(label) { flex: 1; min-width: 8rem; }
  @media (width <= 800px)
  {
    .etapa { display: grid; }
    .sim-lista li { grid-template-columns: 4rem minmax(0, 1fr); }
    .sim-lista li > :global(button) { grid-column: 2; justify-self: start; }
  }
</style>
