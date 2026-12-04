<script lang="ts">
  import
  {
    adicionarEtapaAjustada, adicionarRegrasDescarte, agruparPorPessoa, agoraLocal, ajustarCampos, ajustarEtapa, ajustarHoras, analisarTimeNoProjeto, aplicarAjustes, aplicarRegrasDescarte, aplicarRelacionados,
    aprenderEstimativas, calcularMetricasAutomaticasDosCards, calcularPeriodoHistoricoPessoa, calcularRelacoesEImpactoSemana, chaveDaEtapa, codigoLido,
    compararComAnteriores, consolidarArvoreDeCards, correlacionarLote, definicoesPadrao, desvincularAjustado,
    detectarOrigem, ehCsvDeDemandas, enriquecerCard, fotoVazia, idCurto, lerCards, lerCsvDemandas, lerOndas, lerTotais,
    coberturaDaLeitura, fluxoDaFila, linhasNaoReconhecidas, mesclarNaFoto, montarGanttSemana, nomesTotais, pessoasDoProjeto, removerCardAjustado, removerEtapaAjustada, removerRegraDescarte, segundaDaSemana, somarDias, sugerirDaCaptura, unirCapturas, vincularAjustado,
    type Ajustes, type AjusteEtapa, type Ausencia, type CapturaLida, type CardSnapshot, type EtapaCard, type Onda, type OrigemLeitura, type Pessoa, type RegistroPainel, type SaidaCapturaLote, type Snapshot, type TotaisPainel,
  } from '@supervisao/core';
  import { goto } from '$app/navigation';
  import { carregar, exportarJson, hidratarImagens, importarJson, salvar, type Dados } from '#lib/armazenamento.ts';
  import { lerColagem } from '#lib/colagem.ts';
  import { guardarOrdem, ordemManualDoProjeto } from '#lib/fila.ts';
  import { lerImagem, miniaturaDataUrl } from '#lib/ocr.ts';
  import { tick } from 'svelte';
  import ArvoreEnvio from '#lib/painel/ArvoreEnvio.svelte';
  import CapturaItem from '#lib/painel/CapturaItem.svelte';
  import RetomarRascunho from '#lib/painel/RetomarRascunho.svelte';
  import { apagarRascunho, lerRascunho, salvarRascunho, type Rascunho } from '#lib/rascunho.ts';
  import CapturaUmClique from '#lib/painel/CapturaUmClique.svelte';
  import type { AcoesCards, AnexosCard } from '#lib/painel/acoes.ts';
  import InspetorTarefaCard from '#lib/painel/InspetorTarefaCard.svelte';
  import ModalCapturaAmpliada from '#lib/painel/ModalCapturaAmpliada.svelte';
  import ModalGerenciarEquipe from '#lib/painel/ModalGerenciarEquipe.svelte';
  import PainelMetricasAutomaticas from '#lib/painel/PainelMetricasAutomaticas.svelte';
  import BancadaDiario from '#lib/painel/diario/BancadaDiario.svelte';
  import ColunaContexto from '#lib/painel/diario/ColunaContexto.svelte';
  import FechoRegistro from '#lib/painel/diario/FechoRegistro.svelte';
  import ListaRegistros from '#lib/painel/diario/ListaRegistros.svelte';
  import TelemetriaDiario from '#lib/painel/diario/TelemetriaDiario.svelte';
  import GraficoLeitura from '#lib/painel/diario/GraficoLeitura.svelte';
  import ListaDemandas from '#lib/painel/diario/ListaDemandas.svelte';
  import AlertasFluxo from '#lib/fluxo/AlertasFluxo.svelte';
  import { cargaDaLeitura } from '#lib/painel/diario/leitura.ts';
  import ZonaCaptura from '#lib/painel/diario/ZonaCaptura.svelte';
  import ChevronIcon from '#lib/icones/ChevronIcon.svelte';
  import TabelaCards from '#lib/TabelaCards.svelte';
  import { dataCurta, dataMedia, periodoDaSemana } from '#lib/semana.ts';
  import { chaveDoRelatorio } from '#lib/modelos.ts';
  import ModalTriagem from '#lib/painel/ModalTriagem.svelte';
  import type { AnotacaoDemanda } from '#lib/triagem.ts';

  type ChaveTotal = keyof TotaisPainel;

  const gruposTotais: { titulo: string; chaves: ChaveTotal[]; secundario?: boolean }[] = [
    { titulo: 'Cronograma', chaves: ['itensCronograma', 'concluidos', 'concluidosPct', 'vencem15Dias', 'atrasadosVencimento'] },
    { titulo: 'Em andamento e ritmo', chaves: ['demandasEmAndamento', 'etapaRodando', 'ritmoNoRitmo', 'ritmoEmRisco', 'ritmoAtrasadas'] },
    { titulo: 'Prazo e eficiência', chaves: ['dentroDoPrazoPct', 'metaPct', 'concluidasNoPeriodo', 'eficiencia', 'eficienciaPrazo', 'eficienciaVazao', 'eficienciaQualidade'] },
    { titulo: 'Etapas e tempo', chaves: ['etapasConcluidas', 'etapasConcluidasVariacao', 'tempoMedianoEtapaMin', 'ociosoPct', 'ociosoHoras', 'tempoLimpoMedianaH', 'tempoLimpoVariacaoH', 'tempoLimpoMediaDias'] },
    {
      titulo: 'Outros números (opcional)',
      secundario: true,
      chaves: ['aindaPlanejado', 'emExecucao', 'datasFixadas', 'paradasEntreEtapas', 'emAbertoAgora', 'foraDoPrazo', 'previsoesSemana', 'previsaoVencida', 'qualidadePct', 'idadeAte1Dia', 'idade1a3Dias', 'idade3a7Dias', 'idade7a15Dias', 'idadeMais15Dias'],
    },
  ];

  const nomesOrigemPadrao: Record<string, string> = {
    em_execucao: 'Quem está cuidando de quê',
    fila: 'Fila de demandas a iniciar',
    cronograma: 'Cronograma',
    demandas: 'Lista de demandas',
    card: 'Card aberto (etapas)',
  };

  const obterNomeOrigem = (origem: string) => nomesOrigemPadrao[origem] || origem;
  const nomesOrigem: Record<string, string> = new Proxy(nomesOrigemPadrao, {
    get: (target, prop: string) => target[prop] || prop,
  });

  // opção de classificação criada pela pessoa ("Entendi como"): fica guardada e já vale para este print
  function criarOpcaoOrigem(capId: string, nome: string)
  {
    if (!dados.origensPersonalizadas) dados.origensPersonalizadas = [];
    if (!dados.origensPersonalizadas.includes(nome) && !nomesOrigemPadrao[nome])
    {
      dados.origensPersonalizadas = [...dados.origensPersonalizadas, nome];
    }
    const cap = capturas.find((c) => c.id === capId);
    if (cap)
    {
      cap.origem = nome;
      cap.nome = `${cap.nome.split(' · ')[0]} · ${nome}`;
      recalcular();
    }
  }

  let dados = $state<Dados>(carregar());
  let painelMovel = $state<'entrada' | 'fechar' | 'diario' | 'telemetria' | 'grafico'>('entrada');
  let capturaFocoId = $state<string | null>(null);
  let capturasVistas = 0;
  let pastaAtual = $state('DEV');
  let inicializouPasta = $state(false);
  let novaPasta = $state('');
  // vindo da Semana: "/painel?pessoa=...&semana=AAAA-MM-DD" marca os prints colados como daquela pessoa e daquela semana
  const pedidoUrl = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
  const pessoaDaSemana = pedidoUrl.get('pessoa') ?? undefined;
  const semanaPedida = pedidoUrl.get('semana') ?? undefined;
  const hojeIso = agoraLocal().slice(0, 10);
  let dataRegistro = $state(semanaPedida && (hojeIso < semanaPedida || hojeIso > somarDias(semanaPedida, 4)) ? semanaPedida : hojeIso);
  let aviso = $state('');
  let progresso = $state<number | null>(null);

  $effect(() =>
  {
    if (!inicializouPasta)
    {
      pastaAtual = dados.registros.at(-1)?.pasta ?? dados.prefixo ?? 'DEV';
      inicializouPasta = true;
    }
  });
  $effect(() =>
  {
    if (pastaAtual) window.dispatchEvent(new CustomEvent('orbis-contexto', { detail: { projeto: pastaAtual } }));
  });

  let caixa = $state('');
  let capturas = $state<CapturaLida[]>([]);
  let totaisLidos = $state<TotaisPainel>({});
  let cardsLidos = $state<CardSnapshot[]>([]);
  let triagemAberta = $state(false);

  function confirmarTriagem(mapa: Record<string, AnotacaoDemanda>, narrativa: { resumo: string; sustenta: string; encaminhamentos: string })
  {
    dados.anotacoesDemandas = { ...dados.anotacoesDemandas, ...mapa };
    const chave = chaveDoRelatorio(periodoDaSemana(segundaDaSemana(dataRegistro)));
    const atual = dados.relatorios[chave] ?? {};
    dados.relatorios[chave] = {
      ...atual,
      ...(narrativa.resumo ? { resumo: narrativa.resumo } : {}),
      ...(narrativa.sustenta ? { sustenta: narrativa.sustenta } : {}),
      ...(narrativa.encaminhamentos ? { decisoes: narrativa.encaminhamentos } : {}),
    };
    salvar($state.snapshot(dados));
    triagemAberta = false;
  }
  // cards como saíram dos prints (sem ajustes) e o que foi corrigido à mão por cima deles
  let cardsBase = $state<CardSnapshot[]>([]);
  let ajustes = $state<Ajustes>({});
  let ondasLidas = $state<Onda[]>([]);
  let motivo = $state('');
  let textoFinal = $state('');
  let editouTexto = $state(false);
  let novaPessoaNome = $state('');
  let pessoaExpandidaEnvio = $state<string | null>(null);
  let cardSelecionadoCodigo = $state<string | null>(null);
  let modalCardAberto = $state(false);
  let arvoreAberta = $state(false);
  // o que ficou pela metade da última vez: aparece como "continuar de onde parou" enquanto a tela está vazia
  let rascunho = $state<Rascunho | null>(lerRascunho());
  let capturaModalId = $state<string | null>(null);
  let modalGerenciarPessoas = $state(false);
  let confirmacaoRemoverPessoa = $state<{
    pessoa: Pessoa;
    escopo: 'projeto' | 'organizacao';
    de: string;
    ate: string;
  } | null>(null);

  let busca = $state('');
  let marcados = $state<string[]>([]);
  let dataNumeros = $state(agoraLocal().slice(0, 10));

  $effect(() => salvar($state.snapshot(dados)));
  // imagens dos registros guardados ficam na nuvem: aqui elas voltam para a tela
  $effect(() =>
  {
    hidratarImagens(dados);
  });

  const pastas = $derived([...new Set(['DEV', ...(dados.projetos ?? []), dados.prefixo || 'DEV', ...dados.registros.map((r) => r.pasta), ...dados.fotos.map((f) => f.pasta).filter((p): p is string => !!p), ...(dados.pessoas.flatMap((p) => p.pastas ?? [])), pastaAtual])].filter(Boolean));
  const registrosDaPasta = $derived([...dados.registros].filter((r) => r.pasta === pastaAtual).sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm.localeCompare(a.criadoEm)));
  const registrosFiltrados = $derived.by(() =>
  {
    const q = busca.trim().toLowerCase();
    if (!q) return registrosDaPasta;
    return registrosDaPasta.filter((r) => [r.data, r.motivo, r.texto, ...r.cards, ...r.capturas.map((c) => c.comentario ?? '')].join(' ').toLowerCase().includes(q));
  });
  const fotosDaPasta = $derived(dados.fotos.filter((f) => (f.pasta ?? dados.prefixo) === pastaAtual).sort((a, b) => b.data.localeCompare(a.data)));
  const fotoBase = $derived(fotosDaPasta.find((f) => f.data <= dataRegistro));
  // quanto tempo cada tipo de demanda realmente levou nas demandas já concluídas deste projeto
  const modeloEstimativa = $derived(aprenderEstimativas(fotosDaPasta));
  const indiceFotoNumeros = $derived(dados.fotos.findIndex((f) => f.data === dataNumeros && (f.pasta ?? dados.prefixo) === pastaAtual));
  const fotoNumeros = $derived<Snapshot>(dados.fotos[indiceFotoNumeros] ?? { ...fotoVazia(dataNumeros), pasta: pastaAtual });
  const chavesLidas = $derived(Object.keys(totaisLidos) as ChaveTotal[]);
  const unido = $derived(unirCapturas($state.snapshot(capturas) as CapturaLida[], { motivo }));
  const comentados = $derived(capturas.filter((c) => c.comentario?.trim()).length);
  const podeSalvar = $derived(capturas.length > 0 || !!motivo.trim() || !!textoFinal.trim());
  const pessoasDaPasta = $derived(pessoasDoProjeto(dados.pessoas, [...cardsLidos, ...(fotoBase?.cards ?? [])], pastaAtual));
  const cardSelecionado = $derived(cardsLidos.find((c) => c.codigo === cardSelecionadoCodigo) ?? null);
  const indiceCapturaModal = $derived(capturas.findIndex((c) => c.id === capturaModalId));
  const metricasEnvio = $derived(calcularMetricasAutomaticasDosCards(cardsLidos, totaisLidos, dados.pessoas, modeloEstimativa));
  const metricasPastaDia = $derived(calcularMetricasAutomaticasDosCards(fotoNumeros.cards, fotoNumeros.totais, dados.pessoas, modeloEstimativa));
  const coberturaMedia = $derived.by(() =>
  {
    const comCobertura = capturas.map((c) => c.coberturaPct).filter((n): n is number => typeof n === 'number');
    if (!comCobertura.length) return null;
    return Math.round(comCobertura.reduce((a, b) => a + b, 0) / comCobertura.length);
  });
  const capturaFoco = $derived(capturas.find((c) => c.id === capturaFocoId) ?? capturas.at(-1) ?? null);
  const resumoFecho = $derived(
    `${cardsLidos.length} ${cardsLidos.length === 1 ? 'demanda' : 'demandas'} · ${metricasEnvio.totais.ritmoEmRisco ?? 0} em risco · ${comentados}/${capturas.length} ${capturas.length === 1 ? 'conferido' : 'conferidos'}`,
  );

  $effect(() =>
  {
    const total = capturas.length;
    const ultima = capturas.at(-1)?.id ?? null;
    if (total > capturasVistas && ultima) capturaFocoId = ultima;
    capturasVistas = total;
  });

  const semanaRegistro = $derived(segundaDaSemana(dataRegistro));
  const leitura = $derived(cargaDaLeitura(cardsLidos, pessoasDaPasta));
  const analiseEnvio = $derived(
    analisarTimeNoProjeto({
      pessoas: dados.pessoas,
      fotos: [...fotosDaPasta.filter((f) => f.data < dataRegistro), { data: dataRegistro, pasta: pastaAtual, totais: metricasEnvio.totais, cards: cardsLidos }],
      planos: dados.planos,
      pasta: pastaAtual,
      semanaInicio: semanaRegistro,
      semanaFim: somarDias(semanaRegistro, 6),
      hoje: dataRegistro,
      modelo: modeloEstimativa,
    }),
  );
  const ganttEnvio = $derived(montarGanttSemana(
    analiseEnvio.filter((p) => p.total > 0),
    { semanaInicio: semanaRegistro, hoje: dataRegistro, feriados: definicoesPadrao.feriados, ordemManual: ordemManualDoProjeto(dados.filaManual, pastaAtual) },
  ));

  $effect(() =>
  {
    if (!editouTexto) textoFinal = unido.texto;
  });

  function adicionarPessoaNaPasta(nomeForcado?: string)
  {
    const nome = (nomeForcado ?? novaPessoaNome).trim();
    if (!nome) return;
    const id = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || idCurto();
    const existente = dados.pessoas.find((p) => p.id === id || p.nome.toLowerCase() === nome.toLowerCase());
    if (existente)
    {
      const pastasAtuais = existente.pastas ?? ['DEV'];
      if (!pastasAtuais.includes(pastaAtual)) existente.pastas = [...pastasAtuais, pastaAtual];
      existente.removidaDaOrganizacao = false;
      if (existente.pastasRemovidas)
      {
        existente.pastasRemovidas = existente.pastasRemovidas.filter((pr) => pr.toUpperCase() !== pastaAtual.toUpperCase());
      }
      dados.pessoas = [...dados.pessoas];
    }
    else
    {
      dados.pessoas = [...dados.pessoas, { id, nome, capacidadeHorasSemana: 40, pastas: [pastaAtual] }];
    }
    salvar($state.snapshot(dados));
    novaPessoaNome = '';
    recalcular();
  }

  function solicitarRemocaoPessoa(pessoa: Pessoa, escopo: 'projeto' | 'organizacao')
  {
    const periodo = calcularPeriodoHistoricoPessoa(pessoa, dados.fotos, dados.registros, dataRegistro);
    confirmacaoRemoverPessoa = {
      pessoa,
      escopo,
      de: periodo.de,
      ate: periodo.ate,
    };
  }

  function confirmarRemocaoPessoa()
  {
    if (!confirmacaoRemoverPessoa) return;
    const { pessoa, escopo, de, ate } = confirmacaoRemoverPessoa;
    const pastaUpper = pastaAtual.toUpperCase();

    const jaCadastrada = dados.pessoas.some((p) => p.id === pessoa.id);
    const listaBase = jaCadastrada ? dados.pessoas : [...dados.pessoas, pessoa];

    dados.pessoas = listaBase.map((p) =>
    {
      if (p.id !== pessoa.id) return p;
      const pastasRem = new Set([...(p.pastasRemovidas ?? []), pastaUpper]);
      const novasPastas = (p.pastas ?? ['DEV']).filter((x) => x.toUpperCase() !== pastaUpper);
      return {
        ...p,
        pastas: novasPastas,
        pastasRemovidas: [...pastasRem],
        ...(escopo === 'organizacao' ? { removidaDaOrganizacao: true } : {}),
        historicoDe: de,
        historicoAte: ate,
      };
    });

    salvar($state.snapshot(dados));
    aviso = `${pessoa.nome} removido(a) ${escopo === 'organizacao' ? 'da organização' : `do projeto ${pastaAtual}`}. Mantido apenas o histórico de ${dataCurta(de)} a ${dataCurta(ate)}.`;
    confirmacaoRemoverPessoa = null;
  }

  // férias, atestado e folga: a pessoa descoberta nos prints entra no cadastro junto com a ausência
  function atualizarAusencias(pessoa: Pessoa, ausencias: Ausencia[])
  {
    const lista = dados.pessoas.some((p) => p.id === pessoa.id) ? dados.pessoas : [...dados.pessoas, pessoa];
    dados.pessoas = lista.map((p) => (p.id === pessoa.id ? { ...p, ausencias } : p));
    salvar($state.snapshot(dados));
  }

  function atualizarCapacidadePessoa(pessoaId: string, valor: string)
  {
    const num = Number(valor);
    if (Number.isNaN(num) || num < 4 || num > 120) return;
    dados.pessoas = dados.pessoas.map((p) => (p.id === pessoaId ? { ...p, capacidadeHorasSemana: num } : p));
    salvar($state.snapshot(dados));
  }

  // lê o texto de um print (CSV de demandas ou texto de imagem) sem correlacionar: a ligação entre prints é feita no lote todo
  // códigos já vistos: corrigem leituras do OCR como DEV-8061 -> DEV-061
  const codigosConhecidos = $derived([...new Set(dados.fotos.flatMap((f) => f.cards.map((c) => c.codigo)))]);

  function lerConteudo(conteudo: string, origem: OrigemLeitura, pessoaId?: string, arquivoCsv?: boolean)
  {
    const vaiComoCsv = arquivoCsv || ehCsvDeDemandas(conteudo);
      const csv = vaiComoCsv ? lerCsvDemandas(conteudo, { prefixo: pastaAtual, pessoas: dados.pessoas, hoje: dataRegistro }) : undefined;
    return {
      ehCsv: vaiComoCsv,
      avisoCsv: csv?.outrosPrefixos
        ? `Os IDs deste arquivo começam com ${csv.outrosPrefixos.map((p) => `${p}-`).join(', ')} e a pasta aberta é ${pastaAtual}. Li todas as linhas assim mesmo.`
        : '',
      totais: csv ? {} : lerTotais(conteudo),
      cards: (csv ? csv.cards : lerCards(conteudo, { prefixo: pastaAtual, pessoas: dados.pessoas, origem, hoje: dataRegistro, regrasDescarte: dados.regrasDescarte, codigosConhecidos }))
        // print de uma pessoa: tudo nele é dela
        .map((c) => (pessoaId ? { ...c, responsaveis: [pessoaId], responsavelEtapaAtual: pessoaId } : c)),
    };
  }

  function analisar(
    conteudo: string,
    origem: OrigemLeitura,
    totais: TotaisPainel,
    anteriores: CardSnapshot[],
    correlacionado: SaidaCapturaLote,
    ehCsv?: boolean,
  )
  {
    const cards = correlacionado.cards.filter((c) => c.codigo !== '__ORFAO__');
    const ondas = lerOndas(conteudo);
    const comp = compararComAnteriores(cards, anteriores);
    const { avisos, sugestoes } = sugerirDaCaptura({ origem, totais, cards, ondas });
    if (correlacionado.pendentes > 0)
    {
      avisos.push('Este print não mostra o código do card e ainda não achei o card dele. A ordem de envio não importa: envie o print que mostra o código ou escolha o card ao lado.');
    }
    const porPessoa = agruparPorPessoa(cards, dados.pessoas).map(({ pessoa, tarefas }) => ({ pessoa, tarefas }));
    // o CSV já foi lido linha a linha por um leitor próprio: a conferência de cobertura é feita para texto de print, não serve aqui
    return {
      origem,
      totais,
      cards,
      ondas,
      avisos,
      sugestoes,
      naoReconhecido: ehCsv ? [] : linhasNaoReconhecidas(conteudo, pastaAtual, dados.regrasDescarte, cards, dados.pessoas),
      coberturaPct: ehCsv ? undefined : coberturaDaLeitura(conteudo, pastaAtual, dados.regrasDescarte, cards, dados.pessoas).pct,
      repetidos: comp.repetidos,
      novos: comp.novos,
      porPessoa,
      cardPaiVinculado: correlacionado.cardPaiVinculado,
      confiancaVinculoPct: correlacionado.confiancaVinculoPct,
      motivoVinculo: correlacionado.motivoVinculo,
    };
  }

  // o que este print preencheu, contado só na leitura dele (sem o que veio dos outros prints da mesma tarefa)
  function oQueTrouxe(lidos: CardSnapshot[]): string
  {
    const etapas = lidos.reduce((s, c) => s + (c.etapas?.length ?? 0), 0);
    const comPrazo = lidos.filter((c) => c.previsao || c.vencimento).length;
    const comPedido = lidos.some((c) => c.descricaoCompleta);
    return [
      comPedido ? 'o que foi pedido' : '',
      etapas ? `${etapas} ${etapas === 1 ? 'etapa' : 'etapas'}` : '',
      lidos.some((c) => c.statusCard || c.prioridadeCard) ? 'status e prioridade' : '',
      comPrazo ? `prazo de ${comPrazo} ${comPrazo === 1 ? 'tarefa' : 'tarefas'}` : '',
      lidos.length && !etapas && !comPedido ? `${lidos.length} ${lidos.length === 1 ? 'tarefa' : 'tarefas'}` : '',
    ].filter(Boolean).join(' · ');
  }

  function juntar(t: TotaisPainel, c: CardSnapshot[], novoT: TotaisPainel, novoC: CardSnapshot[])
  {
    const m = mesclarNaFoto({ data: dataRegistro, totais: t, cards: c }, novoT, novoC);
    const cardsConsolidados = consolidarArvoreDeCards(m.cards, modeloEstimativa);
    const auto = calcularMetricasAutomaticasDosCards(cardsConsolidados, m.totais, dados.pessoas, modeloEstimativa);
    return { totais: auto.totais, cards: cardsConsolidados };
  }

  // refaz os cards a partir do que foi lido (cardsBase), põe os ajustes manuais por cima e recalcula tempos, relações e totais
  function cardComDonoNasEtapas(card: CardSnapshot): CardSnapshot
  {
    const campos = ajustes[codigoLido(ajustes, card.codigo)]?.campos;
    if (!campos || !('responsavelEtapaAtual' in campos || 'responsaveis' in campos)) return card;
    const dono = card.responsavelEtapaAtual;
    return { ...card, etapas: card.etapas?.map((etapa) => ({ ...etapa, pessoa: dono })) };
  }

  function sincronizarTotaisAutomaticos()
  {
    const aplicados = aplicarAjustes(cardsBase, ajustes).map((c) => enriquecerCard(cardComDonoNasEtapas(c), modeloEstimativa));
    cardsLidos = aplicarRelacionados(calcularRelacoesEImpactoSemana(aplicados), ajustes);
    totaisLidos = calcularMetricasAutomaticasDosCards(cardsLidos, totaisLidos, dados.pessoas, modeloEstimativa).totais;
  }

  function adicionarRegras(novas: string[])
  {
    const atualizadas = adicionarRegrasDescarte(dados.regrasDescarte, novas);
    dados.regrasDescarte = atualizadas;
    capturas = capturas.map((cap) => ({
      ...cap,
      texto: aplicarRegrasDescarte(cap.texto, atualizadas),
    }));
    salvar($state.snapshot(dados));
    if (capturas.length) recalcular();
  }

  function removerRegra(regra: string)
  {
    dados.regrasDescarte = removerRegraDescarte(dados.regrasDescarte, regra);
    salvar($state.snapshot(dados));
    if (capturas.length) recalcular();
  }

  function limparRegras()
  {
    dados.regrasDescarte = [];
    salvar($state.snapshot(dados));
    if (capturas.length) recalcular();
  }

  // o print entra na lista e tudo é refeito: assim a ordem de envio não muda o resultado
  function registrarCaptura(conteudo: string, nome: string, imagemDataUrl?: string, presoAoCard?: string, arquivoCsv?: boolean)
  {
    const origem = presoAoCard ? 'card' : detectarOrigem(conteudo);
    const textoLimpo = aplicarRegrasDescarte(conteudo, dados.regrasDescarte);
    capturas = [
      ...capturas,
      {
        id: idCurto(), nome: `${nome} · ${nomesOrigem[origem]}`, origem, texto: textoLimpo, ...(imagemDataUrl ? { imagemDataUrl } : {}), ...(pessoaDaSemana ? { pessoaId: pessoaDaSemana } : {}), ...(presoAoCard ? { cardPaiManual: presoAoCard } : {}), ...(arquivoCsv ? { arquivoCsv: true } : {}),
        totais: [], cards: [], ondas: 0, avisos: [], sugestoes: [], comentario: '',
      },
    ];
    recalcular();
    if (arquivoCsv || ehCsvDeDemandas(conteudo))
    {
      anotarFilaDoCsv();
      triagemAberta = true;
    }
    if (!cardSelecionadoCodigo && cardsLidos.length > 0)
    {
      cardSelecionadoCodigo = cardsLidos[0]!.codigo;
    }
  }

  function anotarFilaDoCsv()
  {
    const fluxo = fluxoDaFila(cardsLidos, fotoBase?.cards ?? []);
    const sem = segundaDaSemana(dataRegistro);
    dados.governancaSemanal ??= {};
    const atual = dados.governancaSemanal[sem] ??= {};
    atual.entradasSemana = fluxo.entradas;
    atual.saidasSemana = fluxo.saidas;
    atual.backlogFimSemana = fluxo.saldo;
    dados.governancaSemanal = { ...dados.governancaSemanal };
  }

  function recalcular()
  {
    let t: TotaisPainel = {};
    let c: CardSnapshot[] = [];
    let o: Onda[] = [];
    const base = fotoBase?.cards ?? [];
    const leituras = new Map(capturas.map((cap) => [cap.id, lerConteudo(cap.texto, cap.origem, cap.pessoaId, cap.arquivoCsv)]));
    const lote = correlacionarLote(
      capturas.map((cap) => ({ id: cap.id, origem: cap.origem, cards: leituras.get(cap.id)!.cards, cardPaiForcado: cap.cardPaiManual })),
      base,
      dados.pessoas,
      modeloEstimativa,
    );
    const atualizadas = new Map<string, CapturaLida>();
    for (const id of lote.ordemProcessamento)
    {
      const cap = capturas.find((x) => x.id === id)!;
      const a = analisar(cap.texto, cap.origem, leituras.get(id)!.totais, [...c, ...base], lote.porCaptura.get(id)!, leituras.get(id)!.ehCsv);
      const j = juntar(t, c, a.totais, a.cards);
      t = j.totais;
      c = j.cards;
      if (a.ondas.length) o = a.ondas;
      const { cardPaiVinculado: _antigo, confiancaVinculoPct: _conf, motivoVinculo: _motivo, ...semVinculo } = cap;
      atualizadas.set(id, {
        ...semVinculo,
        totais: Object.keys(j.totais) as ChaveTotal[],
        cards: a.cards.map((x) => x.codigo),
        ondas: a.ondas.length,
        avisos: [leituras.get(id)!.avisoCsv, ...a.avisos].filter(Boolean),
        sugestoes: a.sugestoes,
        naoReconhecido: a.naoReconhecido,
        coberturaPct: a.coberturaPct,
        repetidos: a.repetidos,
        novos: a.novos,
        porPessoa: a.porPessoa,
        trouxe: oQueTrouxe(leituras.get(id)!.cards),
        ...(a.cardPaiVinculado ? { cardPaiVinculado: a.cardPaiVinculado } : {}),
        ...(a.confiancaVinculoPct !== undefined ? { confiancaVinculoPct: a.confiancaVinculoPct } : {}),
        ...(a.motivoVinculo ? { motivoVinculo: a.motivoVinculo } : {}),
      });
    }
    capturas = capturas.map((cap) => atualizadas.get(cap.id) ?? cap);
    totaisLidos = t;
    cardsBase = c;
    ondasLidas = o;
    sincronizarTotaisAutomaticos();
  }

  // tudo que a pessoa corrige à mão vai para a camada de ajustes, que sobrevive quando os prints são lidos de novo
  function aplicarAjuste(novos: Ajustes)
  {
    ajustes = novos;
    sincronizarTotaisAutomaticos();
  }

  function atualizarHorasCard(codigo: string, valor: string)
  {
    const num = Number(valor);
    if (Number.isNaN(num) || num < 0) return;
    aplicarAjuste(ajustarHoras(ajustes, codigo, num));
  }

  function atualizarCampoCard(codigo: string, parcial: Partial<CardSnapshot>)
  {
    // código corrigido à mão: a seleção acompanha o card
    if (parcial.codigo && cardSelecionadoCodigo === codigo) cardSelecionadoCodigo = parcial.codigo;
    aplicarAjuste(ajustarCampos(ajustes, codigo, parcial));
  }

  // clicar no nome da tarefa na planilha leva para a inspeção dela, na árvore de tarefas por pessoa
  async function irParaTarefa(codigo: string)
  {
    cardSelecionadoCodigo = codigo;
    arvoreAberta = true;
    await tick();
    document.getElementById('arvore-envio')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  function removerCardDaLista(codigo: string)
  {
    if (cardSelecionadoCodigo === codigo) cardSelecionadoCodigo = null;
    aplicarAjuste(removerCardAjustado(ajustes, codigo));
  }

  // edição direta nos cards já guardados na foto do dia (não passam pela leitura dos prints)
  function editarCardDaFoto(codigo: string, mudar: (c: CardSnapshot) => CardSnapshot)
  {
    if (indiceFotoNumeros < 0) return;
    const foto = dados.fotos[indiceFotoNumeros]!;
    const cards = foto.cards.map((c) => (c.codigo === codigo ? mudar(c) : c));
    dados.fotos[indiceFotoNumeros] = { ...foto, cards, totais: calcularMetricasAutomaticasDosCards(cards, foto.totais, dados.pessoas, modeloEstimativa).totais };
    dados.fotos = [...dados.fotos];
    salvar($state.snapshot(dados));
  }

  function mudarEtapa(codigo: string, ordemEtapa: number, patchDe: (et: EtapaCard) => AjusteEtapa, naFotoDia = false)
  {
    if (naFotoDia && indiceFotoNumeros >= 0)
    {
      editarCardDaFoto(codigo, (c) =>
      {
        const comEtapas = c.etapas ? c : enriquecerCard(c, modeloEstimativa);
        const et = comEtapas.etapas?.find((e) => e.ordem === ordemEtapa);
        return et ? aplicarAjustes([comEtapas], ajustarEtapa({}, codigo, chaveDaEtapa(et, comEtapas.etapas!), patchDe(et)))[0]! : c;
      });
      return;
    }
    const card = cardsLidos.find((c) => c.codigo === codigo);
    const et = card?.etapas?.find((e) => e.ordem === ordemEtapa);
    if (!card || !et) return;
    aplicarAjuste(ajustarEtapa(ajustes, codigo, chaveDaEtapa(et, card.etapas!), patchDe(et)));
  }

  function alternarEtapaCard(codigo: string, ordemEtapa: number, naFotoDia = false)
  {
    mudarEtapa(codigo, ordemEtapa, (et) => ({ situacao: et.situacao === 'concluida' ? 'nao_iniciada' : 'concluida' }), naFotoDia);
  }

  function atualizarSituacaoEtapa(codigo: string, ordemEtapa: number, situacao: EtapaCard['situacao'])
  {
    mudarEtapa(codigo, ordemEtapa, () => ({ situacao }));
  }

  function atualizarDescricaoEtapa(codigo: string, ordemEtapa: number, descricao: string, naFotoDia = false)
  {
    mudarEtapa(codigo, ordemEtapa, () => ({ descricao }), naFotoDia);
  }

  function adicionarEtapaManual(codigo: string, nome: string, desc: string)
  {
    const card = cardsLidos.find((c) => c.codigo === codigo);
    if (!card) return;
    const nova: EtapaCard = {
      ordem: (card.etapas?.length ?? 0) + 1,
      nome,
      descricao: desc || `Executar etapa: ${nome}`,
      pessoa: card.responsavelEtapaAtual ?? card.responsaveis[0],
      situacao: 'nao_iniciada',
      horasEstimadas: 1.5,
      origemEtapa: 'manual',
    };
    aplicarAjuste(adicionarEtapaAjustada(ajustes, codigo, nova));
  }

  function removerEtapaCard(codigo: string, ordemEtapa: number)
  {
    const card = cardsLidos.find((c) => c.codigo === codigo);
    const et = card?.etapas?.find((e) => e.ordem === ordemEtapa);
    if (!card || !et) return;
    aplicarAjuste(removerEtapaAjustada(ajustes, codigo, et, card.etapas!));
  }

  function vincularCardRelacionado(codigo: string, outroCodigo: string)
  {
    if (!outroCodigo || codigo === outroCodigo) return;
    aplicarAjuste(vincularAjustado(vincularAjustado(ajustes, codigo, outroCodigo), outroCodigo, codigo));
  }

  function desvincularCardRelacionado(codigo: string, outroCodigo: string)
  {
    aplicarAjuste(desvincularAjustado(desvincularAjustado(ajustes, codigo, outroCodigo), outroCodigo, codigo));
  }

  // a ordem da fila de uma pessoa no cronograma, escolhida arrastando as barras
  function reordenarFila(pessoaId: string, codigos: string[])
  {
    dados.filaManual = guardarOrdem(dados.filaManual, pastaAtual, pessoaId, codigos);
    salvar($state.snapshot(dados));
  }

  // a árvore de tarefas e o inspetor pedem as mudanças por aqui
  const acoesCards: AcoesCards = {
    atualizarHoras: atualizarHorasCard,
    atualizarCampo: atualizarCampoCard,
    alternarEtapa: (codigo, ordem) => alternarEtapaCard(codigo, ordem),
    atualizarSituacaoEtapa,
    atualizarDescricaoEtapa: (codigo, ordem, descricao) => atualizarDescricaoEtapa(codigo, ordem, descricao),
    adicionarEtapa: adicionarEtapaManual,
    removerEtapa: removerEtapaCard,
    vincular: vincularCardRelacionado,
    desvincular: desvincularCardRelacionado,
    reordenarFila,
  };

  // print anexado dentro da inspeção: vira captura presa a esta tarefa, então o pedido e as etapas do print caem nela
  async function lerPrintNoCard(codigo: string, imagem: Blob)
  {
    aviso = `Lendo o print do ${codigo}. Na primeira vez baixa o idioma, pode demorar.`;
    progresso = 0;
    try
    {
      const [texto, miniatura] = await Promise.all([lerImagem(imagem, (p) => (progresso = p), pastaAtual || dados.prefixo), miniaturaDataUrl(imagem).catch(() => undefined)]);
      registrarCaptura(texto, `Print do ${codigo}`, miniatura, codigo);
      aviso = `Print lido e preso ao ${codigo}. Confira o pedido e as etapas.`;
    }
    catch (erro)
    {
      aviso = `Não consegui ler o print: ${String(erro)}`;
    }
    finally
    {
      progresso = null;
    }
  }

  const anexosCard: AnexosCard = {
    colar: (codigo, e) =>
    {
      const colado = lerColagem(e);
      if (!colado) return;
      if (colado.tipo === 'texto')
      {
        registrarCaptura(colado.texto, `Texto do ${codigo}`, undefined, codigo);
        aviso = `Texto preso ao ${codigo}. Confira o pedido e as etapas.`;
      }
      else void lerPrintNoCard(codigo, colado.imagem);
    },
    soltar: (codigo, e) =>
    {
      const imagem = [...(e.dataTransfer?.files ?? [])].find((f) => f.type.startsWith('image/'));
      if (imagem) void lerPrintNoCard(codigo, imagem);
    },
    escolher: (codigo, imagem) => void lerPrintNoCard(codigo, imagem),
    listar: (codigo) => capturas.filter((c) => c.cardPaiManual === codigo).map((c) => ({ id: c.id, nome: c.nome, imagemDataUrl: c.imagemDataUrl, trouxe: c.trouxe })),
    remover: (id) => removerCaptura(id),
    progresso: () => progresso,
  };

  // roda o OCR outra vez sobre a imagem guardada, sem precisar enviar de novo
  async function relerImagem(id: string)
  {
    const cap = capturas.find((c) => c.id === id);
    if (!cap?.imagemDataUrl) return;
    aviso = 'Lendo a imagem de novo...';
    progresso = 0;
    try
    {
      const blob = await (await fetch(cap.imagemDataUrl)).blob();
      const texto = await lerImagem(blob, (p) => (progresso = p), pastaAtual || dados.prefixo);
      cap.texto = aplicarRegrasDescarte(texto, dados.regrasDescarte);
      cap.origem = detectarOrigem(texto);
      capturas = [...capturas];
      recalcular();
      aviso = 'Imagem lida de novo. Confira abaixo.';
    }
    catch (erro)
    {
      aviso = `Não consegui ler a imagem de novo: ${String(erro)}`;
    }
    finally
    {
      progresso = null;
    }
  }

  function removerCaptura(id: string)
  {
    capturas = capturas.filter((c) => c.id !== id);
    if (capturaModalId === id) capturaModalId = null;
    recalcular();
    // a tarefa aberta na inspeção só fecha se tiver sumido junto com o print que a trouxe
    if (cardSelecionadoCodigo && !cardsLidos.some((c) => c.codigo === cardSelecionadoCodigo))
    {
      cardSelecionadoCodigo = null;
      modalCardAberto = false;
    }
  }

  async function lerImagens(imagens: Blob[])
  {
    try
    {
      for (const [i, imagem] of imagens.entries())
      {
        const nome = imagem instanceof File && imagem.name ? imagem.name.replace(/\.[^.]+$/, '') : `Print ${capturas.length + 1}`;
        aviso = `Lendo a imagem ${i + 1} de ${imagens.length}. Na primeira vez baixa o idioma, pode demorar.`;
        progresso = 0;
        const [texto, miniatura] = await Promise.all([lerImagem(imagem, (p) => (progresso = p), pastaAtual || dados.prefixo), miniaturaDataUrl(imagem).catch(() => undefined)]);
        registrarCaptura(texto, nome, miniatura);
      }
      aviso = `${imagens.length === 1 ? 'Imagem lida' : `${imagens.length} imagens lidas`}. Confira abaixo e comente cada print. Pode colar o próximo.`;
    }
    catch (erro)
    {
      aviso = `Não consegui ler a imagem: ${String(erro)}`;
    }
    finally
    {
      progresso = null;
    }
  }

  async function aoColar(e: ClipboardEvent)
  {
    const colado = lerColagem(e);
    if (!colado) return;
    e.preventDefault();
    if (colado.tipo === 'texto')
    {
      registrarCaptura(colado.texto, `Texto ${capturas.length + 1}`);
      caixa = '';
      return;
    }
    await lerImagens([colado.imagem]);
  }

  function receberArquivos(arquivos: File[], codigo?: string)
  {
    const imagens = arquivos.filter((f) => f.type.startsWith('image/'));
    const csvs = arquivos.filter((f) => f.type === 'text/csv' || f.name.toLowerCase().endsWith('.csv'));
    if (codigo)
    {
      for (const imagem of imagens) void lerPrintNoCard(codigo, imagem);
      return;
    }
    if (imagens.length) void lerImagens(imagens);
    for (const arquivo of csvs) void arquivo.text().then((texto) => registrarCaptura(texto, `CSV ${arquivo.name}`, undefined, undefined, true));
  }

  function aoSoltar(e: DragEvent)
  {
    const arquivos = [...(e.dataTransfer?.files ?? [])];
    if (!arquivos.length) return;
    e.preventDefault();
    receberArquivos(arquivos);
  }

  function digitando(alvo: EventTarget | null)
  {
    const el = alvo instanceof HTMLElement ? alvo : null;
    if (!el) return false;
    return el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || !!el.closest('input, textarea, [contenteditable="true"]');
  }

  function colarGlobal(evento: ClipboardEvent)
  {
    if (digitando(evento.target)) return;
    const colado = lerColagem(evento);
    if (!colado) return;
    evento.preventDefault();
    const codigo = (modalCardAberto || arvoreAberta) ? cardSelecionado?.codigo : undefined;
    if (codigo)
    {
      if (colado.tipo === 'imagem') void lerPrintNoCard(codigo, colado.imagem);
      else registrarCaptura(colado.texto, `Texto do ${codigo}`, undefined, codigo);
      return;
    }
    if (colado.tipo === 'texto') registrarCaptura(colado.texto, `Texto ${capturas.length + 1}`);
    else void lerImagens([colado.imagem]);
  }

  let arrastandoJanela = $state(false);
  let profundidadeArraste = 0;

  function arrasteDeArquivo(evento: DragEvent)
  {
    return [...(evento.dataTransfer?.types ?? [])].includes('Files');
  }

  function entrarJanela(evento: DragEvent)
  {
    if (!arrasteDeArquivo(evento)) return;
    evento.preventDefault();
    profundidadeArraste += 1;
    arrastandoJanela = true;
  }

  function sobreJanela(evento: DragEvent)
  {
    if (!arrasteDeArquivo(evento)) return;
    evento.preventDefault();
  }

  function sairJanela()
  {
    profundidadeArraste = Math.max(0, profundidadeArraste - 1);
    if (profundidadeArraste === 0) arrastandoJanela = false;
  }

  function soltarJanela(evento: DragEvent)
  {
    if (!arrasteDeArquivo(evento)) return;
    evento.preventDefault();
    profundidadeArraste = 0;
    arrastandoJanela = false;
    const arquivos = [...(evento.dataTransfer?.files ?? [])];
    const codigo = (modalCardAberto || arvoreAberta) ? cardSelecionado?.codigo : undefined;
    receberArquivos(arquivos, codigo);
  }

  // guarda o que está sendo estruturado, para não perder se a página fechar antes de guardar o registro
  $effect(() =>
  {
    const agora = { capturas: $state.snapshot(capturas), ajustes: $state.snapshot(ajustes), motivo, dataRegistro, pasta: pastaAtual, caixa };
    const vazio = !agora.capturas.length && !motivo.trim();
    // com a tela vazia e um rascunho à espera, não apaga o que ainda pode ser retomado
    if (vazio && rascunho) return;
    const espera = setTimeout(() => (vazio ? apagarRascunho() : salvarRascunho(agora)), 500);
    return () => clearTimeout(espera);
  });

  function continuarRascunho()
  {
    const r = rascunho;
    if (!r) return;
    rascunho = null;
    pastaAtual = r.pasta;
    dataRegistro = r.dataRegistro;
    motivo = r.motivo;
    caixa = r.caixa;
    ajustes = r.ajustes;
    capturas = r.capturas;
    recalcular();
    aviso = 'Voltei para onde você parou. Confira os prints e guarde o registro.';
  }

  function descartarRascunho()
  {
    apagarRascunho();
    rascunho = null;
  }

  function limpar()
  {
    caixa = '';
    capturas = [];
    totaisLidos = {};
    cardsBase = [];
    cardsLidos = [];
    ajustes = {};
    ondasLidas = [];
    motivo = '';
    textoFinal = '';
    editouTexto = false;
    cardSelecionadoCodigo = null;
  }

  function salvarRegistro(emitir = false)
  {
    const descobertas = pessoasDoProjeto(dados.pessoas, cardsLidos, pastaAtual);
    for (const p of descobertas)
    {
      if (!dados.pessoas.some((x) => x.id === p.id))
      {
        dados.pessoas = [...dados.pessoas, p];
      }
    }

    if (!dados.projetos) dados.projetos = ['DEV'];
    if (!dados.projetos.includes(pastaAtual)) dados.projetos = [...dados.projetos, pastaAtual];

    const registro: RegistroPainel = {
      id: idCurto(),
      pasta: pastaAtual,
      data: dataRegistro,
      criadoEm: agoraLocal(),
      motivo: motivo.trim(),
      resumo: unido.resumo,
      texto: textoFinal.trim(),
      capturas: $state.snapshot(capturas) as CapturaLida[],
      cards: cardsLidos.map((c) => c.codigo),
      snapshots: $state.snapshot(cardsLidos) as CardSnapshot[],
    };
    dados.registros = [...dados.registros, registro];
    if (chavesLidas.length || cardsLidos.length || ondasLidas.length)
    {
      const foto = dados.fotos.find((f) => f.data === dataRegistro && (f.pasta ?? dados.prefixo) === pastaAtual) ?? { ...fotoVazia(dataRegistro), pasta: pastaAtual };
      const nova = mesclarNaFoto(foto, $state.snapshot(metricasEnvio.totais), $state.snapshot(cardsLidos), $state.snapshot(ondasLidas), { pasta: pastaAtual });
      dados.fotos = [...dados.fotos.filter((f) => f !== foto), nova].sort((a, b) => a.data.localeCompare(b.data));
    }
    salvar($state.snapshot(dados));
    limpar();
    apagarRascunho();
    if (emitir)
    {
      emitirRelatorio([registro.id]);
      return;
    }
    aviso = `Guardado no diário do projeto ${pastaAtual} (${dataMedia(registro.data)}).`;
    painelMovel = 'diario';
  }

  function emitirRelatorio(ids: string[])
  {
    const rs = dados.registros.filter((r) => ids.includes(r.id));
    if (!rs.length) return;
    const datas = rs.map((r) => r.data).sort();
    const de = datas[0]!;
    const semana = segundaDaSemana(de);
    const notas = dados.relatorios[semana] ?? {};
    dados.relatorios[semana] = {
      ...notas,
      resumo: notas.resumo?.trim() || rs.map((r) => r.motivo || r.texto).filter(Boolean).join('\n\n') || undefined,
    };
    dados.ultimoModelo = 'diretoria';
    salvar($state.snapshot(dados));
    goto(`/relatorio?semana=${semana}`);
  }

  function apagarRegistro(id: string)
  {
    const r = dados.registros.find((x) => x.id === id);
    if (!r || !confirm(`Apagar o registro de ${dataMedia(r.data)}${r.motivo ? ` (${r.motivo})` : ''}?`)) return;
    dados.registros = dados.registros.filter((x) => x.id !== id);
    marcados = marcados.filter((m) => m !== id);
  }

  function alternarMarca(id: string)
  {
    marcados = marcados.includes(id) ? marcados.filter((m) => m !== id) : [...marcados, id];
  }

  function criarPasta()
  {
    const nome = novaPasta.trim().toUpperCase();
    if (!nome) return;
    const atuais = dados.projetos ?? ['DEV'];
    if (!atuais.includes(nome))
    {
      dados.projetos = [...atuais, nome];
    }
    pastaAtual = nome;
    novaPasta = '';
    salvar($state.snapshot(dados));
    aviso = `Projeto ${nome} criado e salvo na organização.`;
  }

  function digitarTotal(chave: ChaveTotal, valor: string)
  {
    const numero = valor === '' ? undefined : Number(valor);
    const nova: Snapshot = { ...fotoNumeros, pasta: pastaAtual, totais: { ...fotoNumeros.totais, [chave]: numero } };
    if (numero === undefined) delete nova.totais[chave];
    dados.fotos = [...dados.fotos.filter((f) => !(f.data === dataNumeros && (f.pasta ?? dados.prefixo) === pastaAtual)), nova].sort((a, b) => a.data.localeCompare(b.data));
  }

  async function aoImportar(e: Event)
  {
    const arquivo = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!arquivo) return;
    dados = await importarJson(arquivo);
    salvar($state.snapshot(dados));
    aviso = 'Dados importados.';
  }
</script>

<svelte:window
  onpaste={colarGlobal}
  ondragenter={entrarJanela}
  ondragover={sobreJanela}
  ondragleave={sairJanela}
  ondrop={soltarJanela}
/>

{#if arrastandoJanela}
  <div class="overlay-soltar">Solte o CSV ou print aqui para importar</div>
{/if}

<main class="diario-pagina">
  <header>
    <div>
      <h1>Diário do painel</h1>
      <p class="dica sub">Solte o arquivo, revise as demandas e feche o registro à direita.</p>
    </div>
  </header>

  {#if pessoaDaSemana}
    <p class="aviso">Os prints que você colar agora são de <b>{dados.pessoas.find((p) => p.id === pessoaDaSemana)?.nome ?? pessoaDaSemana}</b> e entram no registro de {dataRegistro.split('-').reverse().join('/')}{semanaPedida ? `, na semana de ${semanaPedida.split('-').reverse().join('/')}` : ''}. Escreva o que a pessoa vai fazer e por quê em cada print e salve o registro.</p>
  {/if}
  {#if aviso}<p class="aviso">{aviso}</p>{/if}

  <section class="carga-equipe" aria-label="Carga horária semanal da equipe">
    <h2>Carga horária semanal</h2>
    {#if pessoasDaPasta.length}
      <ul>
        {#each pessoasDaPasta as pessoa (pessoa.id)}
          <li>
            <span>{pessoa.nome}</span>
            <label>
              <input type="number" min="4" max="120" value={pessoa.capacidadeHorasSemana || 40} aria-label="Horas semanais de {pessoa.nome}" onchange={(e) => atualizarCapacidadePessoa(pessoa.id, e.currentTarget.value)} />
              h
            </label>
          </li>
        {/each}
      </ul>
    {:else}
      <p>Nenhuma pessoa neste projeto. Abra o contexto para incluir a equipe.</p>
    {/if}
  </section>

  <BancadaDiario bind:movel={painelMovel} temArquivos={capturas.length > 0} {leitura}>
    {#snippet contexto()}
      <ColunaContexto
        bind:pastaAtual
        {pastas}
        bind:novaPasta
        {criarPasta}
        pessoas={pessoasDaPasta}
        bind:pessoaFocada={pessoaExpandidaEnvio}
        bind:novaPessoa={novaPessoaNome}
        adicionarPessoa={() => adicionarPessoaNaPasta()}
        removerPessoa={(p) => solicitarRemocaoPessoa(p, 'projeto')}
        aoCapacidade={atualizarCapacidadePessoa}
        abrirEquipe={() => (modalGerenciarPessoas = true)}
        regras={dados.regrasDescarte ?? []}
        aoAdicionarRegras={adicionarRegras}
        aoRemoverRegra={removerRegra}
        aoLimparRegras={limparRegras}
      />
    {/snippet}
    {#snippet entrada()}
    {#if rascunho && capturas.length === 0 && !motivo.trim()}
      <RetomarRascunho {rascunho} aoContinuar={continuarRascunho} aoDescartar={descartarRascunho} />
    {/if}
    {#if triagemAberta && cardsLidos.length}
      <ModalTriagem
        cards={cardsLidos}
        hoje={dataRegistro}
        semana={`${dataCurta(segundaDaSemana(dataRegistro))} a ${dataCurta(somarDias(segundaDaSemana(dataRegistro), 4))}`}
        anotacoes={dados.anotacoesDemandas ?? {}}
        aoFechar={() => (triagemAberta = false)}
        aoConfirmar={confirmarTriagem}
      />
    {/if}
    {#if cardsLidos.length && !triagemAberta}
      <button type="button" class="link" onclick={() => (triagemAberta = true)}>Reabrir triagem do CSV</button>
    {/if}
    {#if capturas.length === 0}
      <ZonaCaptura
        {progresso}
        aoImagens={lerImagens}
        aoCsv={async (arquivo) => registrarCaptura(await arquivo.text(), `CSV ${arquivo.name}`, undefined, undefined, true)}
      />
    {:else}
      <section class="zona-envio compacta">
        <div class="barra-compacta-conteudo">
          <p class="status-txt"><span class="maquina">{capturas.length}</span> {capturas.length === 1 ? 'arquivo' : 'arquivos'}</p>
          <label class="botao mini adicionar">
            + Adicionar arquivo
            <input type="file" accept="image/*,.csv,text/csv" multiple hidden onchange={(e) => { const input = e.currentTarget; receberArquivos([...(input.files ?? [])]); input.value = ''; }} />
          </label>
          <span class="atalho-colagem">ou <kbd>Ctrl</kbd><kbd>V</kbd></span>
          {#if progresso !== null}<progress value={progresso}></progress>{/if}
        </div>
      </section>
    {/if}

    {#if capturas.length}
      <AlertasFluxo {dados} cards={cardsLidos} pessoas={pessoasDaPasta} data={dataRegistro} />
      <ListaDemandas
        cards={cardsLidos}
        pessoas={dados.pessoas}
        {leitura}
        aoCampo={atualizarCampoCard}
        aoHoras={atualizarHorasCard}
        aoDescricaoEtapa={(codigo, ordem, descricao) => atualizarDescricaoEtapa(codigo, ordem, descricao)}
        aoRemover={removerCardDaLista}
      />
      <details class="tecnico">
        <summary>Leitura técnica do arquivo</summary>
        {#each capturas as cap, idx (cap.id)}
          <CapturaItem {cap} indice={idx} {cardsLidos} {nomesOrigemPadrao} origensPersonalizadas={dados.origensPersonalizadas} {obterNomeOrigem} aoAmpliar={() => (capturaModalId = cap.id)} aoRecalcular={recalcular} aoRemover={() => removerCaptura(cap.id)} aoCriarOpcao={(nome) => criarOpcaoOrigem(cap.id, nome)} aoDescartarTexto={(l) => adicionarRegras([l])} pessoas={dados.pessoas} aoRelerImagem={() => relerImagem(cap.id)} abertaInicialmente={false} acoes={acoesCards} anexos={anexosCard} aoAbrirCard={irParaTarefa} semFecho />
        {/each}
        {#if cardsLidos.length}
          <details class="conferir" id="arvore-envio" bind:open={arvoreAberta}>
            <summary><ChevronIcon /><span>Tarefas por pessoa ({cardsLidos.length})</span></summary>
            <ArvoreEnvio {cardsLidos} {pessoasDaPasta} {pastaAtual} {dataRegistro} {analiseEnvio} gantt={ganttEnvio} acoes={acoesCards} anexos={anexosCard} bind:ordenacaoTarefas={dados.ordemTarefas} bind:selecionadoCodigo={cardSelecionadoCodigo} bind:pessoaExpandidaEnvio aoAmpliarModal={() => (modalCardAberto = true)} />
          </details>
        {/if}
        <details class="conferir">
          <summary><ChevronIcon /><span>Indicadores calculados</span></summary>
          <PainelMetricasAutomaticas metricas={metricasEnvio} aoSelecionarCard={(cod) => (cardSelecionadoCodigo = cod)} />
          {#if cardsLidos.length}
            <TabelaCards cards={cardsLidos} pessoas={pessoasDaPasta} aoEditar={atualizarCampoCard} aoRemover={removerCardDaLista} />
          {/if}
        </details>
      </details>
    {:else}
      <details class="tecnico">
        <summary>Outras formas de capturar</summary>
        <CapturaUmClique receber={(texto, url) => { painelMovel = 'entrada'; registrarCaptura(texto, 'Painel em 1 clique'); aviso = `Página do painel recebida (${url}). Confira a leitura e salve o registro.`; }} />
      </details>
    {/if}

    {/snippet}
    {#snippet fechar()}
    {#if capturaFoco}
      <FechoRegistro
        projeto={pastaAtual}
        bind:motivo
        bind:data={dataRegistro}
        texto={textoFinal}
        {editouTexto}
        {podeSalvar}
        resumo={resumoFecho}
        arquivos={capturas.map((c) => ({ id: c.id, nome: c.nome.split(' · ')[0] ?? c.nome }))}
        arquivoId={capturaFoco.id}
        aoTrocarArquivo={(id) => (capturaFocoId = id)}
        pessoaId={capturaFoco.pessoaId ?? ''}
        pessoas={dados.pessoas}
        aoPessoa={(id) => { capturaFoco.pessoaId = id || undefined; recalcular(); }}
        comentario={capturaFoco.comentario ?? ''}
        aoComentario={(texto) => { capturaFoco.comentario = texto; }}
        sugestoes={capturaFoco.sugestoes}
        aoAplicarSugestao={() => { capturaFoco.comentario = [capturaFoco.comentario, ...capturaFoco.sugestoes].filter(Boolean).join(' '); }}
        oQueVaiFazer={capturaFoco.oQueVaiFazer ?? ''}
        aoOQueVaiFazer={(texto) => { capturaFoco.oQueVaiFazer = texto || undefined; }}
        porque={capturaFoco.porque ?? ''}
        aoPorque={(texto) => { capturaFoco.porque = texto || undefined; }}
        aoRefazer={() => (editouTexto = false)}
        aoEditarTexto={(texto) => { textoFinal = texto; editouTexto = true; }}
        aoSalvar={salvarRegistro}
        aoLimpar={limpar}
      />
    {/if}
    {/snippet}
    {#snippet diario()}
    <section class="lista-diario">
      <ListaRegistros
        projeto={pastaAtual}
        bind:busca
        registros={registrosFiltrados}
        {marcados}
        aoAlternarMarca={alternarMarca}
        aoLimparMarcados={() => (marcados = [])}
        aoEmitir={emitirRelatorio}
        aoApagar={apagarRegistro}
        cardsDe={(registro) =>
        {
          if (registro.snapshots?.length) return registro.snapshots;
          const foto = dados.fotos.find((f) => f.data === registro.data && (f.pasta ?? dados.prefixo) === registro.pasta);
          const porCodigo = new Map((foto?.cards ?? []).map((c) => [c.codigo, c]));
          return registro.cards.flatMap((codigo) => porCodigo.get(codigo) ?? []);
        }}
        aoEditarCard={(registro, card) =>
        {
          const foto = dados.fotos.find((f) => f.data === registro.data && (f.pasta ?? dados.prefixo) === registro.pasta);
          const alvo = foto?.cards.find((c) => c.codigo === card.codigo);
          if (alvo && alvo !== card)
          {
            alvo.titulo = card.titulo;
            alvo.assunto = card.assunto;
            alvo.descricaoCompleta = card.descricaoCompleta;
            alvo.porque = card.porque;
          }
          const copia = registro.snapshots?.find((c) => c.codigo === card.codigo);
          if (copia && copia !== card)
          {
            copia.titulo = card.titulo;
            copia.assunto = card.assunto;
            copia.descricaoCompleta = card.descricaoCompleta;
            copia.porque = card.porque;
          }
        }}
      />

    <details class="avancado">
      <summary><ChevronIcon /> Números do dia</summary>
      <p class="dica">O sistema calcula automaticamente o em risco, a média, o tempo e as etapas conforme você acrescenta prints ou marca etapas concluídas abaixo.</p>
      <label>Dia <select bind:value={dataNumeros}>
        {#each [...new Set([dataNumeros, ...fotosDaPasta.map((f) => f.data)])].sort().reverse() as d (d)}<option value={d}>{dataMedia(d)}</option>{/each}
      </select></label>

      {#if metricasPastaDia.serieGraficoLinha.length > 0}
        <PainelMetricasAutomaticas
          metricas={metricasPastaDia}
          tituloGrafico={`Gráfico em linha (${dataMedia(dataNumeros)}): Tempo estipulado vs Tempo rodando/realizado`}
        />

        <h3>Checklist automático de etapas por demanda ({metricasPastaDia.cardsPorPrioridade.length})</h3>
        <div class="grade-checklist-dia">
          {#each metricasPastaDia.cardsPorPrioridade as c (c.codigo)}
            <div class="card-checklist-dia">
              <div class="linha-entre">
                <span>
                  <b class="maquina">{c.codigo}</b>
                  {#if c.prioridadeCard}<span class="pilula prio-{c.prioridadeCard.toLowerCase()}">{c.prioridadeCard}</span>{/if}
                  <span class="badge-status-card">{c.statusCard ?? c.situacao ?? 'Ativo'}</span>
                </span>
                <span class="fontes-vetor">~{c.horasEstimadas ?? 4}h · {c.etapasConcluidas ?? 0}/{c.etapas?.length ?? 3} feitas</span>
              </div>
              <div class="assunto-tarefa">{c.assunto || c.titulo}</div>
              <ul class="etapas-filhas-interativas">
                {#each c.etapas ?? [] as et (et.ordem)}
                  <li class:etapa-concluida={et.situacao === 'concluida'}>
                    <label class="check-etapa-linha">
                      <input
                        type="checkbox"
                        checked={et.situacao === 'concluida'}
                        onchange={() => alternarEtapaCard(c.codigo, et.ordem, true)}
                      />
                      <span><b>{et.ordem}. {et.nome}</b></span>
                    </label>
                    {#if et.descricao}
                      <input
                        class="input-desc-etapa"
                        value={et.descricao}
                        onchange={(e) => atualizarDescricaoEtapa(c.codigo, et.ordem, e.currentTarget.value, true)}
                      />
                    {/if}
                  </li>
                {/each}
              </ul>
            </div>
          {/each}
        </div>
      {/if}

      {#each gruposTotais as g (g.titulo)}
        <fieldset class:secundario={g.secundario}>
          <legend>{g.titulo}</legend>
          <div class="grade">
            {#each g.chaves as chave (chave)}
              <label>{nomesTotais[chave]} <input type="number" class="curto" value={fotoNumeros.totais[chave] ?? metricasPastaDia.totais[chave] ?? ''} onchange={(e) => digitarTotal(chave, e.currentTarget.value)} /></label>
            {/each}
          </div>
        </fieldset>
      {/each}
      {#if indiceFotoNumeros >= 0 && fotoNumeros.cards.length}
        <h3>Tabela completa de cards deste dia ({fotoNumeros.cards.length})</h3>
        <TabelaCards bind:cards={dados.fotos[indiceFotoNumeros]!.cards} pessoas={dados.pessoas} />
      {/if}
      <div class="linha">
        <label>Prefixo dos cards <input class="curto" bind:value={dados.prefixo} /></label>
        <button onclick={() => exportarJson($state.snapshot(dados))}>Exportar JSON</button>
        <label class="botao">Importar JSON <input type="file" accept="application/json" onchange={aoImportar} hidden /></label>
      </div>
    </details>
    </section>
    {/snippet}
    {#snippet telemetria(dados)}
      <TelemetriaDiario
        arquivos={capturas.length}
        conferidos={comentados}
        coberturaPct={coberturaMedia}
        leitura={dados}
      />
    {/snippet}
    {#snippet grafico(dados)}
      <GraficoLeitura leitura={dados} />
    {/snippet}
  </BancadaDiario>

  {#if indiceCapturaModal >= 0 && capturas[indiceCapturaModal]}
    <ModalCapturaAmpliada
      bind:captura={capturas[indiceCapturaModal]!}
      aoFechar={() => (capturaModalId = null)}
      aoReprocessar={recalcular}
      aoInspecionarCard={(cod) => {
        cardSelecionadoCodigo = cod;
        capturaModalId = null;
        modalCardAberto = true;
      }}
    />
  {/if}

  {#if modalCardAberto && cardSelecionado}
    <div class="modal-backdrop" role="presentation" onclick={() => (modalCardAberto = false)}>
      <div
        class="modal-janela modal-medio"
        role="dialog"
        aria-modal="true"
        tabindex="-1"
        onclick={(e) => e.stopPropagation()}
        onkeydown={(e) => e.key === 'Escape' && (modalCardAberto = false)}
      >
        <InspetorTarefaCard
          card={cardSelecionado}
          todosCards={cardsLidos}
          pessoas={pessoasDaPasta}
          {pastaAtual}
          modo="modal"
          aoAtualizarCampo={atualizarCampoCard}
          aoAtualizarHoras={atualizarHorasCard}
          aoAlternarEtapa={(cod, ord) => alternarEtapaCard(cod, ord)}
          aoAtualizarSituacaoEtapa={atualizarSituacaoEtapa}
          aoAtualizarDescricaoEtapa={(cod, ord, desc) => atualizarDescricaoEtapa(cod, ord, desc)}
          aoAdicionarEtapa={adicionarEtapaManual}
          aoRemoverEtapa={removerEtapaCard}
          aoVincularRelacionado={vincularCardRelacionado}
          aoDesvincularRelacionado={desvincularCardRelacionado}
          aoSelecionarOutroCard={(cod) => (cardSelecionadoCodigo = cod)}
          aoFechar={() => (modalCardAberto = false)}
          aoAmpliarPrint={(id) => (capturaModalId = id)}
          anexos={anexosCard}
        />
      </div>
    </div>
  {/if}

  <ModalGerenciarEquipe
    {pastaAtual}
    {dataRegistro}
    {analiseEnvio}
    todasPessoas={dados.pessoas}
    fotos={dados.fotos}
    registros={dados.registros}
    modalGerenciarAberto={modalGerenciarPessoas}
    confirmacaoRemover={confirmacaoRemoverPessoa}
    aoFecharGerenciar={() => (modalGerenciarPessoas = false)}
    aoAtualizarCapacidade={atualizarCapacidadePessoa}
    aoSolicitarRemocao={solicitarRemocaoPessoa}
    aoConfirmarRemocao={confirmarRemocaoPessoa}
    aoCancelarRemocao={() => (confirmacaoRemoverPessoa = null)}
    aoReativarPessoa={(nome) => adicionarPessoaNaPasta(nome)}
    aoAtualizarAusencias={atualizarAusencias}
  />
</main>

<style>
  header, .linha, .topo-controles, .chips { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
  header { justify-content: space-between; margin-bottom: 12px; }
  .carga-equipe
  {
    display: grid;
    gap: 8px;
    margin: 0 0 12px;
    padding: 10px 12px;
    border: 1px solid var(--l-divisor);
    border-radius: var(--raio);
    background: var(--s-painel);
  }
  .carga-equipe h2 { margin: 0; font-size: 0.84rem; }
  .carga-equipe p { margin: 0; color: var(--t-3); font-size: 0.78rem; }
  .carga-equipe ul { list-style: none; display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; }
  .carga-equipe li { display: flex; align-items: center; gap: 8px; color: var(--t-2); font-size: 0.78rem; }
  .carga-equipe input { width: 58px; min-height: 32px; padding: 2px 6px; text-align: right; }
  h1 { margin: 0; }
  .sub { margin: 2px 0 0; max-width: 60ch; }
  .linha-entre { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; }
  textarea { width: 100%; background: var(--s-campo); font-size: 0.875rem; margin: 8px 0; border: 1px solid var(--l-controle); resize: none; }

  .zona-envio { display: grid; gap: 8px; margin-bottom: 16px; }
  .conferencia h2 { margin: 0; font-size: 1rem; }
  .zona-compacta { border: 1px solid var(--l-controle); text-align: left; padding: 12px; min-height: 72px; margin: 0; border-radius: var(--raio-controle); font-size: 0.875rem; background: var(--s-campo); }
  .botoes-upload { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 4px; }

  .zona-envio.compacta { padding-bottom: 8px; border-bottom: 1px solid var(--l-divisor); }
  .barra-compacta-conteudo { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; }
  .status-txt { margin: 0; font-size: 0.8125rem; color: var(--t-2); }
  .acoes-upload-rapido { display: flex; flex-wrap: nowrap; align-items: center; gap: 8px; flex: 1; min-width: 0; justify-content: flex-end; }
  .adicionar { cursor: pointer; }
  .atalho-colagem { display: inline-flex; align-items: center; gap: 4px; color: var(--t-3); font-size: 0.75rem; }
  .atalho-colagem kbd { padding: 1px 5px; border: 1px solid var(--l-controle); border-radius: 3px; background: var(--s-elevada); font-family: var(--fonte-mono); font-size: 0.68rem; }
  .overlay-soltar
  {
    position: fixed;
    z-index: 80;
    inset: var(--header-altura) 12px var(--status-altura);
    display: grid;
    place-items: center;
    border: 1.5px solid var(--marca);
    border-radius: var(--raio);
    background: color-mix(in srgb, var(--s-canvas) 82%, transparent);
    color: var(--t-1);
    font-size: 1.05rem;
    pointer-events: none;
  }


  .conferencia { display: grid; gap: 10px; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--l-divisor); }
  .tecnico { margin-top: 16px; color: var(--t-3); font-size: 0.8rem; }
  .tecnico > summary { cursor: pointer; margin-bottom: 8px; }
  .conferir > summary { display: flex; align-items: flex-start; gap: 8px; list-style: none; }
  .conferir > summary::-webkit-details-marker, .conferir > summary::marker { display: none; content: ''; }
  .conferir[open] > summary :global(svg) { transform: rotate(90deg); }
  .conferir > summary :global(svg) { margin-top: 2px; }

  .lista-diario { display: grid; align-content: start; gap: 12px; min-height: 100%; }



  .grade-checklist-dia { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 10px; margin: 10px 0; }
  .card-checklist-dia { background: var(--superficie); border: 1px solid var(--borda); border-radius: 8px; padding: 10px; display: flex; flex-direction: column; gap: 6px; }
  .assunto-tarefa { color: var(--texto); line-height: 1.35; font-weight: 500; }
  .fontes-vetor { font-family: var(--fonte-maquina); font-size: 0.72rem; color: var(--suave); }
  .badge-status-card { font-family: var(--fonte-maquina); font-size: 0.7rem; padding: 1px 6px; border-radius: 4px; background: var(--superficie-2); border: 1px solid var(--borda); color: var(--suave); margin-left: 4px; }
  .pilula.prio-crítica, .pilula.prio-critica, .pilula.prio-urgente { background: var(--vermelho-fundo); color: var(--vermelho); }
  .pilula.prio-alta { background: var(--amarelo-fundo); color: var(--amarelo); }
  .pilula.prio-baixa { background: var(--superficie-2); color: var(--suave); }
  .etapas-filhas-interativas { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; font-size: 0.78rem; }
  .etapas-filhas-interativas li { padding: 4px 6px; border-radius: 4px; background: var(--superficie); border: 1px solid var(--borda); }
  .etapas-filhas-interativas li.etapa-concluida { opacity: 0.75; border-left: 3px solid var(--verde); }
  .check-etapa-linha { display: flex; align-items: center; gap: 6px; cursor: var(--cursor-clique); }
  .input-desc-etapa { width: calc(100% - 22px); margin: 3px 0 0 22px; font-size: 0.74rem; padding: 2px 6px; }

  .modal-backdrop { position: fixed; inset: 0; background: rgba(8, 12, 20, 0.76); backdrop-filter: blur(3px); z-index: 900; display: grid; place-items: center; padding: 18px; overflow-y: auto; }
  .modal-janela { background: var(--superficie); border: 1px solid var(--borda-forte); border-radius: var(--raio); padding: 18px; width: 100%; max-height: 92vh; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; box-shadow: 0 18px 50px rgba(0, 0, 0, 0.45); }
  .modal-medio { max-width: 780px; }


  .mini { font-size: 0.78rem; display: flex; gap: 6px; align-items: center; }
  .chips { margin: 8px 0; }
  .pilula.novo { background: var(--verde-fundo); color: var(--verde); }
  .pilula.repetido { background: var(--amarelo-fundo); color: var(--amarelo); }
  .alerta { color: var(--vermelho); font-size: 0.86rem; margin: 4px 0; }
  .conferir, .avancado { margin-top: 10px; }
  .avancado { padding: 12px 16px; }
  .avancado > summary { display: flex; align-items: center; gap: 8px; list-style: none; }
  .avancado > summary::-webkit-details-marker, .avancado > summary::marker { display: none; content: ''; }
  .avancado[open] > summary :global(svg) { transform: rotate(90deg); }
  summary { cursor: var(--cursor-clique); color: var(--t-1); font-weight: 500; margin: 8px 0; }
  .grade { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 8px 20px; margin: 10px 0; }
  .grade label { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  fieldset { border: 1px solid var(--borda); border-radius: 10px; margin: 10px 0; padding: 4px 14px 8px; }
  legend { font-family: var(--fonte-maquina); font-weight: 700; padding: 0 6px; }
  .secundario { background: var(--superficie-2); }
  .curto { width: 100px; }
  .link { border: none; background: none; padding: 0; margin-left: 6px; text-decoration: underline; font-size: 0.84rem; }
  .perigo { color: var(--vermelho); }
  .aviso { margin: 10px 0; }
</style>
