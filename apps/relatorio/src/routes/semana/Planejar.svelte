<script lang="ts">
  import { agoraLocal, estaConcluido, fotoVazia, lerCards, lerCsvDemandas, mesclarNaFoto, somarDias, type CardSnapshot, type Snapshot } from '@supervisao/core';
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
  import { horasDaDemanda } from '#lib/visao.ts';
  import
  {
    RECOMENDACAO_FATIAR, bufferPeloHistorico, calibracao, capacidadeComBuffer, rightSizing, sugerirPrazoSLE, wipPorPessoa,
    type ConfigFluxo, type MapaSle,
  } from '#lib/fluxo/motorFluxo.ts';
  import { analisarExcedente } from '#lib/semana/analiseTempo.ts';
  import { aplicarEtapas, etapasVisiveis } from './etapas.ts';

  let {
    dados,
    semana,
    projeto,
    foto,
    cards,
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
  let avisoImportacao = $state('');
  let lidosImportacao = $state<CardSnapshot[]>([]);

  type DiffImportacao = {
    card: CardSnapshot;
    tipo: 'novo' | 'alterado' | 'igual';
    mudancas: string[];
  };

  const diffImportacao = $derived.by<DiffImportacao[]>(() =>
  {
    const codigoNormalizado = (codigo: string) => codigo.trim().toUpperCase();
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
      existentes.set(codigoNormalizado(linha.codigo), card);
    }
    // A leitura corrente vence o snapshot de segunda para os campos que mudaram depois do congelamento.
    for (const card of cards) existentes.set(codigoNormalizado(card.codigo), card);
    return [...lidosImportacao]
      .sort(compararPrioridadeEPrazo)
      .map((card) =>
      {
        const atual = existentes.get(codigoNormalizado(card.codigo));
        if (!atual) return { card, tipo: 'novo' as const, mudancas: ['Novo card'] };
        const mudancas: string[] = [];
        const prazoAtual = (prazoCsv(atual) ?? '').slice(0, 10);
        const prazoNovo = (prazoCsv(card) ?? '').slice(0, 10);
        if (prazoNovo && prazoNovo !== prazoAtual)
        {
          mudancas.push(`Prazo: ${prazoAtual ? dataCurta(prazoAtual) : 'sem prazo'} → ${dataCurta(prazoNovo)}`);
        }
        const prioAtual = atual.prioridadeCard ?? '';
        const prioNova = card.prioridadeCard ?? '';
        if (prioNova && prioNova !== prioAtual)
        {
          mudancas.push(`Prioridade: ${prioAtual || '—'} → ${prioNova}`);
        }
        const donoAtual = dono(atual) ?? '';
        const donoNovo = dono(card) ?? '';
        if (donoNovo && nome(donoNovo).trim().toLocaleLowerCase('pt-BR') !== nome(donoAtual).trim().toLocaleLowerCase('pt-BR'))
        {
          mudancas.push(`Responsável: ${nome(donoAtual)} → ${nome(donoNovo)}`);
        }
        const horasAtual = horasDaDemanda(atual);
        const horasNova = horasDaDemanda(card);
        if (horasNova > 0 && horasNova !== horasAtual)
        {
          mudancas.push(`Horas: ${horasAtual ? `${horas(horasAtual)}h` : '—'} → ${horas(horasNova)}h`);
        }
        return { card, tipo: mudancas.length ? 'alterado' as const : 'igual' as const, mudancas };
      });
  });

  const novosEAlterados = $derived(diffImportacao.filter((d) => d.tipo !== 'igual'));
  const iguaisImportacao = $derived(diffImportacao.filter((d) => d.tipo === 'igual'));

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
    { id: 'tamanho', label: 'Tamanho', kind: 'text' as const },
  ];
  const tabela = $derived(visiveis.map(({ card, sugerido, tamanho }) =>
  {
    const ehExc = codigosExcedente.has(card.codigo.toUpperCase());
    return {
      id: card.codigo,
      deviation: !ehExc && codigosRisco.has(card.codigo),
      ...(ehExc ? { tone: 'warn' as const, badge: { column: 'tamanho', label: 'Excedente', tone: 'warn' as const } } : {}),
      selected: card.codigo === aberta,
      cells: {
        codigo: card.codigo,
        demanda: card.titulo || card.assunto || 'Sem título',
        pessoa: nome(dono(card)),
        prioridade: card.prioridadeCard || '—',
        horas: horasDaDemanda(card) ? `${horas(horasDaDemanda(card))}h` : '—',
        previsao: dataCurta(sugerido),
        tamanho: ehExc ? (tamanho.fatiar ? 'Fatiar' : '') : tamanho.fatiar ? 'Fatiar' : 'Cabe',
      },
    };
  }));

  function abrirDemanda(codigo: string)
  {
    aberta = codigo;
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
    for (const item of [...lidosImportacao, ...encontrados]) mapa.set(item.codigo.trim().toUpperCase(), item);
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
    acumularLidos(encontrados, 'print');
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
    if (!novosEAlterados.length) return;
    inserirDemandasNaSemana(novosEAlterados.map((d) => d.card));
    lidosImportacao = [];
    avisoImportacao = '';
    tabelaAberta = true;
    gavetaAdicionar = false;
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
      <Button variant="secondary" size="compact" onclick={abrirAdicionarDemanda}>
        + Adicionar demanda
      </Button>
      <Button
        variant={planejamentoFechado ? 'secondary' : 'primary'}
        size="compact"
        loading={emitindo}
        disabled={emitindo || (!gov.extrato && !linhas.length)}
        onclick={congelar}
      >
        {planejamentoFechado ? 'Reemitir PDF do extrato' : gov.extrato ? 'Gerar PDF do extrato' : 'Congelar extrato de segunda'}
      </Button>
      {#if linhas.length}
        <Button variant="secondary" size="compact" onclick={() => (tabelaAberta = !tabelaAberta)}>
          <span class="seta" class:recolhida={!tabelaAberta}><Icon name="chevron" /></span>
          {tabelaAberta ? 'Recolher' : 'Mostrar'}
        </Button>
      {/if}
    </div>
  </header>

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
      <p class="nota">Cole um print do painel com Ctrl+V em qualquer lugar desta gaveta, ou escolha uma ou mais imagens abaixo.</p>
      <label class="zona-print">
        <Icon name="upload" />
        <strong>Escolher imagem do print</strong>
        <span>PNG, JPG ou print copiado (Ctrl+V)</span>
        <input
          type="file"
          accept="image/*"
          multiple
          hidden
          onchange={(evento) =>
          {
            const input = evento.currentTarget;
            const arquivos = [...(input.files ?? [])];
            input.value = '';
            if (arquivos.length) void processarImagensPrint(arquivos);
          }}
        />
      </label>
      {#if lendoPrint}
        <progress value={progressoPrint} max="1" aria-label="Lendo print"></progress>
      {/if}
    {:else}
      <p class="nota">Anexe um CSV exportado do painel. O sistema compara com a semana atual e traz apenas demandas novas ou alteradas.</p>
      <label class="zona-print">
        <Icon name="upload" />
        <strong>Escolher arquivo CSV</strong>
        <span>Arquivo .csv exportado do painel</span>
        <input
          type="file"
          accept=".csv,text/csv"
          multiple
          hidden
          onchange={(evento) =>
          {
            const input = evento.currentTarget;
            const arquivos = [...(input.files ?? [])];
            input.value = '';
            if (arquivos.length) void processarCsvArquivos(arquivos);
          }}
        />
      </label>
    {/if}

    {#if modoAdicionar !== 'manual'}
      {#if avisoImportacao}<p class="nota">{avisoImportacao}</p>{/if}
      {#if erroAdicionar}<p class="erro">{erroAdicionar}</p>{/if}
      {#if diffImportacao.length}
        <p class="resumo-importacao">{novosEAlterados.filter((item) => item.tipo === 'novo').length} novas · {novosEAlterados.filter((item) => item.tipo === 'alterado').length} alteradas · {iguaisImportacao.length} já estão no plano</p>
        {#if novosEAlterados.length}
          <ul class="lista-lidos">
            {#each novosEAlterados as item (item.card.codigo)}
              <li>
                <code>{item.card.codigo.trim().toUpperCase()}</code>
                <span title={item.card.titulo || item.card.assunto || 'Sem título'}>{item.card.titulo || item.card.assunto || 'Sem título'}</span>
                <small>{item.tipo === 'novo' ? 'Novo' : item.mudancas[0]?.startsWith('Prazo:') ? 'Prazo alterado' : item.mudancas[0]?.split(':')[0] ?? 'Alterada'}</small>
              </li>
            {/each}
          </ul>
          <Button variant="primary" onclick={confirmarDemandasImportadas}>
            Adicionar {novosEAlterados.length} {novosEAlterados.length === 1 ? 'demanda' : 'demandas'} à semana
          </Button>
        {:else}
          <p class="nota">Nenhuma demanda nova ou alterada nesta leitura.</p>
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
    <div class="impacto-excedente">
      <div class="selos">
        <StatusLozenge tone="warn">
          Excedente pós-congelamento: {excedente.totalCards} {excedente.totalCards === 1 ? 'demanda' : 'demandas'} ({horas(excedente.totalHoras)}h)
        </StatusLozenge>
        {#each excedente.porPessoa.filter((p) => p.cardsExcedente > 0) as pessoa (pessoa.pessoaId)}
          <StatusLozenge tone={pessoa.estouroHoras > 0 ? 'danger' : 'neutral'}>
            {pessoa.nome.split(' ')[0]}: +{horas(pessoa.horasExcedente)}h{pessoa.estouroHoras > 0 ? ` (estouro de ${horas(pessoa.estouroHoras)}h)` : ''}
          </StatusLozenge>
        {/each}
      </div>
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
    {@const causaAtual = gov.causaPorItem?.[card.codigo] ?? ''}
    {@const causaSelect = !causaAtual ? '' : CAUSAS_RAPIDAS.includes(causaAtual) ? causaAtual : '__outro__'}
    {@const etapas = etapasVisiveis(card, gov)}
    <div class="miolo">
      <p class="titulo">{card.titulo || card.assunto || 'Sem título'}</p>
      <dl class="ficha">
        <dt>Quem</dt><dd>{nome(dono(card))}</dd>
        <dt>Prioridade</dt><dd>{card.prioridadeCard || '—'}</dd>
        <dt>Horas</dt><dd>{horasDaDemanda(card) ? `${horas(horasDaDemanda(card))}h` : 'sem hora'}</dd>
        <dt>Previsão</dt><dd>{dataCurta(sugerido)}</dd>
        <dt>Prazo do painel</dt><dd>{dataCurta(prazoCsv(card))}</dd>
        <dt>Tamanho</dt><dd>{tamanho.fatiar ? 'Fatiar' : 'Cabe'}</dd>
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
      <Button
        variant="ghost"
        size="compact"
        onclick={() => gravarEtapas(card.codigo, [...etapas, { texto: 'Nova etapa', feita: false }])}
      >
        Incluir etapa
      </Button>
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
  .miolo,
  .impacto-excedente
  {
    display: grid;
    gap: var(--space-12);
  }
  .impacto-excedente
  {
    padding: var(--space-12);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-panel);
    background: var(--color-surface);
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
  .grupo-pessoa
  {
    display: grid;
    gap: var(--space-8);
    padding-top: var(--space-12);
    border-top: 1px solid var(--color-line);
  }
  .zona-print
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
  .zona-print:hover { border-color: var(--color-accent); }
  .zona-print span
  {
    color: var(--color-muted);
    font-size: var(--font-size-sm);
  }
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
    display: grid;
    grid-template-columns: 6rem minmax(0, 1fr) 7rem;
    align-items: center;
    gap: var(--space-8);
    min-width: 0;
    padding: var(--space-8) 0;
    border-bottom: 1px solid var(--color-line);
    font-size: var(--font-size-sm);
  }
  .lista-lidos code
  {
    color: var(--color-ink);
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
  }
  .lista-lidos span { overflow: hidden; color: var(--color-ink); text-overflow: ellipsis; white-space: nowrap; }
  .lista-lidos small { color: var(--color-muted); font-size: var(--font-size-xs); }
  .resumo-importacao { margin: 0; color: var(--color-muted); font-size: var(--font-size-sm); }
  progress { width: 100%; }
  .etapa > :global(label) { flex: 1; min-width: 8rem; }
  @media (width <= 800px)
  {
    .etapa { display: grid; }
  }
</style>
