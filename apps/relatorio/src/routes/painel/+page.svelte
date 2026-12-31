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
  import { semNivelComoPrioridade } from '#lib/painel/nivelDoPainel.ts';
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
  import GraficoLeitura from '#lib/painel/diario/GraficoLeitura.svelte';
  import { semListaImportada } from '#lib/semana/analiseSemanal.ts';
  import ListaDemandas from '#lib/painel/diario/ListaDemandas.svelte';
  import AlertasFluxo from '#lib/fluxo/AlertasFluxo.svelte';
  import ToastSalvo from '#lib/dossie/ToastSalvo.svelte';
  import { cargaDaLeitura, demandaNaCarga } from '#lib/painel/diario/leitura.ts';
  import Button from '#lib/ui/Button.svelte';
  import ZonaCaptura from '#lib/painel/diario/ZonaCaptura.svelte';
  import ExpandableRow from '#lib/ui/ExpandableRow.svelte';
  import TabelaCards from '#lib/TabelaCards.svelte';
  import { dataCurta, dataMedia, periodoDaSemana } from '#lib/semana.ts';
  import { chaveDoRelatorio } from '#lib/modelos.ts';
  import ModalTriagem from '#lib/painel/ModalTriagem.svelte';
  import type { AnotacaoDemanda } from '#lib/triagem.ts';
  import { comPrazoDoAvant } from '#lib/prazoAvant.ts';

  type ChaveTotal = keyof TotaisPainel;

  const gruposTotais: { titulo: string; chaves: ChaveTotal[] }[] = [
    { titulo: 'Cronograma', chaves: ['itensCronograma', 'concluidos', 'concluidosPct', 'vencem15Dias', 'atrasadosVencimento'] },
    { titulo: 'Em andamento e ritmo', chaves: ['demandasEmAndamento', 'etapaRodando', 'ritmoNoRitmo', 'ritmoEmRisco', 'ritmoAtrasadas'] },
    { titulo: 'Prazo e eficiência', chaves: ['dentroDoPrazoPct', 'metaPct', 'concluidasNoPeriodo', 'eficiencia', 'eficienciaPrazo', 'eficienciaVazao', 'eficienciaQualidade'] },
    { titulo: 'Etapas e tempo', chaves: ['etapasConcluidas', 'etapasConcluidasVariacao', 'tempoMedianoEtapaMin', 'ociosoPct', 'ociosoHoras', 'tempoLimpoMedianaH', 'tempoLimpoVariacaoH', 'tempoLimpoMediaDias'] },
    {
      titulo: 'Outros números (opcional)',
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
  let painelMovel = $state<'entrada' | 'fechar' | 'diario' | 'grafico'>('entrada');
  let contextoAberto = $state(false);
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
    `${cardsLidos.filter(demandaNaCarga).length} abertas de ${cardsLidos.length} ${cardsLidos.length === 1 ? 'demanda' : 'demandas'} · ${metricasEnvio.totais.ritmoEmRisco ?? 0} em risco`,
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
    // quem só apareceu no arquivo ainda não está no cadastro: entra junto com a carga, senão o número se perde
    const pessoa = dados.pessoas.find((p) => p.id === pessoaId) ?? pessoasDaPasta.find((p) => p.id === pessoaId);
    if (!pessoa) return;
    const lista = dados.pessoas.some((p) => p.id === pessoaId) ? dados.pessoas : [...dados.pessoas, pessoa];
    dados.pessoas = lista.map((p) => (p.id === pessoaId ? { ...p, capacidadeHorasSemana: num } : p));
    salvar($state.snapshot(dados));
    avisarCurto(`${pessoa.nome}: ${num.toLocaleString('pt-BR')}h por semana. Salvo.`);
  }

  let avisoCurto = $state('');
  let relogioAviso: ReturnType<typeof setTimeout> | undefined;
  function avisarCurto(texto: string)
  {
    avisoCurto = texto;
    clearTimeout(relogioAviso);
    relogioAviso = setTimeout(() => { avisoCurto = ''; }, 3000);
  }

  // ao sair do campo com um valor que não vale, volta o que está salvo em vez de mostrar um número que não foi gravado
  function conferirCarga(campo: HTMLInputElement, pessoa: Pessoa)
  {
    const num = Number(campo.value);
    if (campo.value && num >= 4 && num <= 120) return;
    campo.value = String(pessoa.capacidadeHorasSemana || 40);
    avisarCurto('A carga vai de 4 a 120 horas por semana.');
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
      cards: (csv ? comPrazoDoAvant(csv.cards, { hoje: dataRegistro, pessoas: dados.pessoas }) : semNivelComoPrioridade(conteudo, pastaAtual, lerCards(conteudo, { prefixo: pastaAtual, pessoas: dados.pessoas, origem, hoje: dataRegistro, regrasDescarte: dados.regrasDescarte, codigosConhecidos })))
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

  function salvarRegistro(destino: 'diario' | 'relatorio' | 'dossie' = 'diario')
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
    if (destino === 'relatorio')
    {
      emitirRelatorio([registro.id]);
      return;
    }
    if (destino === 'dossie')
    {
      montarDossie([registro.id]);
      return;
    }
    aviso = '';
    avisarCurto(`Registro de ${dataMedia(registro.data)} guardado.`);
  }

  function montarDossie(ids: string[])
  {
    const datas = dados.registros.filter((r) => ids.includes(r.id)).map((r) => r.data);
    goto(`/dossie?${new URLSearchParams({ novo: '1', projeto: pastaAtual, leituras: [...new Set(datas)].join(',') })}`);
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
      resumo: notas.resumo?.trim() || rs.map((r) => r.motivo || semListaImportada(r.texto)).filter(Boolean).join('\n\n') || undefined,
    };
    dados.ultimoModelo = 'diretoria';
    salvar($state.snapshot(dados));
    goto(`/relatorio?semana=${semana}`);
  }

  function salvarEdicao(registro: RegistroPainel, totais: TotaisPainel)
  {
    dados.registros = dados.registros.map((item) => (item.id === registro.id ? registro : item));
    const atual = dados.fotos.find((f) => f.data === registro.data && (f.pasta ?? dados.prefixo) === registro.pasta);
    const nova: Snapshot = {
      ...(atual ?? { ...fotoVazia(registro.data), pasta: registro.pasta }),
      pasta: registro.pasta,
      totais,
      cards: registro.snapshots ?? atual?.cards ?? [],
    };
    dados.fotos = [
      ...dados.fotos.filter((f) => !(f.data === registro.data && (f.pasta ?? dados.prefixo) === registro.pasta)),
      nova,
    ].sort((a, b) => a.data.localeCompare(b.data));
    salvar($state.snapshot(dados));
    avisarCurto(`Registro de ${dataMedia(registro.data)} atualizado.`);
  }

  // leituras do painel que só existem por causa destes registros: nenhum outro registro do mesmo dia e projeto fica
  function leiturasSoDeles(ids: string[]): Snapshot[]
  {
    const doDia = (f: Snapshot) => dados.registros.filter((r) => r.data === f.data && r.pasta === (f.pasta ?? dados.prefixo));
    return dados.fotos.filter((f) => doDia(f).length && doDia(f).every((r) => ids.includes(r.id)));
  }

  function apagarRegistros(ids: string[], comLeitura: boolean)
  {
    const leituras = comLeitura ? leiturasSoDeles(ids) : [];
    dados.fotos = dados.fotos.filter((f) => !leituras.includes(f));
    dados.registros = dados.registros.filter((r) => !ids.includes(r.id));
    marcados = marcados.filter((m) => !ids.includes(m));
    avisarCurto(ids.length === 1 ? 'Registro apagado.' : `${ids.length} registros apagados.`);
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

{#snippet umClique()}
  <CapturaUmClique receber={(texto, url) => { painelMovel = 'entrada'; registrarCaptura(texto, 'Painel em 1 clique'); aviso = `Página do painel recebida (${url}). Confira a leitura e gere o relatório.`; }} />
{/snippet}

<main class="diario-pagina">
  <header>
    <h1>Diário do painel</h1>
    <div class="projeto">
      <label for="projeto-diario">Projeto</label>
      <select id="projeto-diario" class="ui-control" bind:value={pastaAtual} onchange={() => { if (capturas.length) recalcular(); }}>
        {#each pastas as p (p)}<option value={p}>{p}</option>{/each}
      </select>
      <Button variant="ghost" onclick={() => (contextoAberto = true)}>Equipe e novo projeto</Button>
    </div>
  </header>

  {#if pessoaDaSemana}
    <p class="aviso">Os prints que você colar agora são de <b>{dados.pessoas.find((p) => p.id === pessoaDaSemana)?.nome ?? pessoaDaSemana}</b> e entram no registro de {dataRegistro.split('-').reverse().join('/')}{semanaPedida ? `, na semana de ${semanaPedida.split('-').reverse().join('/')}` : ''}. Escreva o que a pessoa vai fazer e por quê em cada print e salve o registro.</p>
  {/if}
  {#if aviso}<p class="aviso">{aviso}</p>{/if}

  <ToastSalvo texto={avisoCurto} />

  <BancadaDiario bind:movel={painelMovel} bind:gaveta={contextoAberto} temArquivos={capturas.length > 0} {leitura}>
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
    {#if capturas.length === 0}
      <ZonaCaptura
        {progresso}
        aoArquivos={(arquivos) => receberArquivos(arquivos)}
        aoColar={(evento) => void aoColar(evento)}
        aoTexto={(texto) => registrarCaptura(texto, `Texto ${capturas.length + 1}`)}
      />
    {:else}
      <div class="arquivo">
        <p class="status-txt">{capturas.length === 1 ? capturas[0]!.nome.split(' · ')[0] : `${capturas.length} arquivos`}</p>
        <label class="acao">
          Adicionar arquivo ou Ctrl+V
          <input type="file" accept="image/*,.csv,text/csv" multiple hidden onchange={(e) => { const input = e.currentTarget; receberArquivos([...(input.files ?? [])]); input.value = ''; }} />
        </label>
        {#if cardsLidos.length}
          <button type="button" class="acao" onclick={() => (triagemAberta = true)}>Comentar uma a uma</button>
        {/if}
        {#if progresso !== null}<progress value={progresso}></progress>{/if}
      </div>
    {/if}

    {#if capturas.length}
      <AlertasFluxo parte="alertas" {dados} cards={cardsLidos} pessoas={pessoasDaPasta} data={dataRegistro} />
      <ListaDemandas
        cards={cardsLidos}
        pessoas={pessoasDaPasta}
        {leitura}
        aoCampo={atualizarCampoCard}
        aoHoras={atualizarHorasCard}
        aoDescricaoEtapa={(codigo, ordem, descricao) => atualizarDescricaoEtapa(codigo, ordem, descricao)}
        aoRemover={removerCardDaLista}
      />
      <details class="tecnico">
        <summary>Conferir a leitura do arquivo</summary>
        {#if coberturaMedia !== null}<p>O sistema entendeu {coberturaMedia}% das linhas enviadas.</p>{/if}
        <AlertasFluxo parte="prazos" {dados} cards={cardsLidos} pessoas={pessoasDaPasta} data={dataRegistro} />
        {#each capturas as cap, idx (cap.id)}
          <CapturaItem {cap} indice={idx} {cardsLidos} {nomesOrigemPadrao} origensPersonalizadas={dados.origensPersonalizadas} {obterNomeOrigem} aoAmpliar={() => (capturaModalId = cap.id)} aoRecalcular={recalcular} aoRemover={() => removerCaptura(cap.id)} aoCriarOpcao={(nome) => criarOpcaoOrigem(cap.id, nome)} aoDescartarTexto={(l) => adicionarRegras([l])} pessoas={dados.pessoas} aoRelerImagem={() => relerImagem(cap.id)} abertaInicialmente={false} acoes={acoesCards} anexos={anexosCard} aoAbrirCard={irParaTarefa} semFecho />
        {/each}
        {#if cardsLidos.length}
          <ExpandableRow title={`Tarefas por pessoa (${cardsLidos.length})`} bind:open={arvoreAberta}>
            <ArvoreEnvio {cardsLidos} {pessoasDaPasta} {pastaAtual} {dataRegistro} {analiseEnvio} gantt={ganttEnvio} acoes={acoesCards} anexos={anexosCard} bind:ordenacaoTarefas={dados.ordemTarefas} bind:selecionadoCodigo={cardSelecionadoCodigo} bind:pessoaExpandidaEnvio aoAmpliarModal={() => (modalCardAberto = true)} />
          </ExpandableRow>
        {/if}
        <ExpandableRow title="Indicadores calculados">
          <PainelMetricasAutomaticas metricas={metricasEnvio} aoSelecionarCard={(cod) => (cardSelecionadoCodigo = cod)} />
          {#if cardsLidos.length}
            <TabelaCards cards={cardsLidos} pessoas={pessoasDaPasta} aoEditar={atualizarCampoCard} aoRemover={removerCardDaLista} />
          {/if}
        </ExpandableRow>
        {@render umClique()}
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
        pessoas={pessoasDaPasta}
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
      <ListaRegistros
        projeto={pastaAtual}
        podeGerar={capturas.length === 0}
        bind:busca
        registros={registrosFiltrados}
        {marcados}
        aoAlternarMarca={alternarMarca}
        aoLimparMarcados={() => (marcados = [])}
        aoEmitir={emitirRelatorio}
        aoMontarDossie={montarDossie}
        aoApagar={apagarRegistros}
        demandasSoDeles={(ids) => leiturasSoDeles(ids).reduce((soma, f) => soma + f.cards.length, 0)}
        cardsDe={(registro) =>
        {
          if (registro.snapshots?.length) return registro.snapshots;
          const foto = dados.fotos.find((f) => f.data === registro.data && (f.pasta ?? dados.prefixo) === registro.pasta);
          const porCodigo = new Map((foto?.cards ?? []).map((c) => [c.codigo, c]));
          return registro.cards.flatMap((codigo) => porCodigo.get(codigo) ?? []);
        }}
        totaisDe={(registro) =>
        {
          const foto = dados.fotos.find((f) => f.data === registro.data && (f.pasta ?? dados.prefixo) === registro.pasta);
          return { ...(foto?.totais ?? {}) };
        }}
        aoSalvar={salvarEdicao}
      />
    {/snippet}
    {#snippet extras()}
    <ExpandableRow title="Carga semanal da equipe" meta={`${pessoasDaPasta.length} ${pessoasDaPasta.length === 1 ? 'pessoa' : 'pessoas'}, ${pessoasDaPasta.reduce((soma, p) => soma + (p.capacidadeHorasSemana || 40), 0).toLocaleString('pt-BR')}h`}>
      {#if pessoasDaPasta.length}
        <ul class="carga-equipe">
          {#each [...pessoasDaPasta].sort((a, b) => a.nome.localeCompare(b.nome, 'pt')) as pessoa (pessoa.id)}
            <li>
              <span>{pessoa.nome}</span>
              <label>
                <input type="number" min="4" max="120" value={pessoa.capacidadeHorasSemana || 40} aria-label="Horas semanais de {pessoa.nome}" oninput={(e) => atualizarCapacidadePessoa(pessoa.id, e.currentTarget.value)} onblur={(e) => conferirCarga(e.currentTarget, pessoa)} />
                h
              </label>
            </li>
          {/each}
        </ul>
      {:else}
        <p>Nenhuma pessoa neste projeto. Abra "Equipe e novo projeto" para incluir.</p>
      {/if}
    </ExpandableRow>
    <ExpandableRow title="Números do dia">
      <p class="dica">Os números são calculados pelas demandas lidas. Mude aqui só o que veio diferente do painel.</p>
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
        <fieldset>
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
    </ExpandableRow>
    {@render umClique()}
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
  header,
  .linha,
  .topo-controles,
  .chips
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-12);
  }
  header
  {
    justify-content: space-between;
    margin-bottom: var(--space-12);
  }
  .projeto
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-8);
    color: var(--color-muted);
    font-size: var(--font-size-ui);
  }
  .projeto label { margin: 0; }
  .projeto select { width: auto; min-width: 128px; }
  h1
  {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    color: var(--color-ink);
  }
  .status-txt,
  .tecnico,
  .alerta,
  .aviso
  {
    margin: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }
  .carga-equipe
  {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 0 var(--space-32);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .carga-equipe li
  {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-8);
    padding: var(--space-4) 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .carga-equipe input,
  .curto
  {
    width: 100px;
    min-height: var(--space-32);
    padding: 0 var(--space-8);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    background: var(--color-field);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    text-align: right;
  }
  .carga-equipe input { width: var(--space-64); min-height: var(--size-control); }
  @media (width <= 640px)
  {
    .carga-equipe input { min-height: var(--space-40); }
  }
  .linha-entre,
  .arquivo,
  .botoes-upload,
  .acoes-upload-rapido,
  .mini,
  .check-etapa-linha,
  .grade label
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-8);
  }
  .linha-entre { justify-content: space-between; }
  .arquivo { gap: var(--space-8) var(--space-24); }
  .arquivo .status-txt { flex: 1 1 200px; overflow-wrap: anywhere; }
  @media (width <= 1100px)
  {
    .arquivo .status-txt { flex-basis: 100%; }
  }
  .acao
  {
    display: inline-flex;
    align-items: center;
    min-height: var(--size-control);
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    font-weight: 500;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .acao:hover:not(:disabled) { background: transparent; color: var(--color-accent); }
  .input-desc-etapa
  {
    width: 100%;
    margin: var(--space-8) 0;
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    background: var(--color-field);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }
  .zona-envio { display: grid; gap: var(--space-8); margin-bottom: var(--space-16); }
  .zona-compacta
  {
    margin: 0;
    min-height: var(--space-64);
    padding: var(--space-12);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    background: var(--color-field);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    text-align: left;
  }
  .overlay-soltar
  {
    position: fixed;
    z-index: var(--z-overlay);
    inset: var(--header-altura) var(--space-12) var(--status-altura);
    display: grid;
    place-items: center;
    border: 1px solid var(--color-accent);
    border-radius: var(--radius-panel);
    background: color-mix(in oklch, var(--color-canvas) 82%, transparent);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-md);
    pointer-events: none;
  }
  .tecnico { margin-top: var(--space-24); border-top: 1px solid var(--color-line); }
  .tecnico > summary { margin-bottom: var(--space-8); cursor: pointer; }
  .grade-checklist-dia,
  .grade
  {
    display: grid;
    gap: var(--space-12);
    margin: var(--space-12) 0;
  }
  .grade-checklist-dia { grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); }
  .grade { grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: var(--space-8) var(--space-32); }
  .grade label { flex-wrap: nowrap; justify-content: space-between; }
  .grade .curto { flex: none; }
  .card-checklist-dia,
  .etapas-filhas-interativas li
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
    padding: var(--space-12) 0;
    border-top: 1px solid var(--color-line);
  }
  .assunto-tarefa
  {
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    font-weight: 600;
  }
  .fontes-vetor,
  .badge-status-card
  {
    color: var(--color-muted);
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
  }
  .badge-status-card
  {
    margin-left: var(--space-4);
    padding: 0 var(--space-4);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    background: var(--bg-elevated);
  }
  .pilula.prio-crítica,
  .pilula.prio-critica,
  .pilula.prio-urgente,
  .alerta,
  .perigo
  {
    color: var(--color-danger);
  }
  .pilula.prio-crítica,
  .pilula.prio-critica,
  .pilula.prio-urgente
  {
    background: var(--erro-fundo);
  }
  .pilula.prio-alta
  {
    background: var(--alerta-fundo);
    color: var(--color-warn);
  }
  .pilula.prio-baixa
  {
    background: var(--bg-elevated);
    color: var(--color-muted);
  }
  .pilula.novo
  {
    background: var(--ok-fundo);
    color: var(--color-ok);
  }
  .pilula.repetido
  {
    background: var(--alerta-fundo);
    color: var(--color-warn);
  }
  .etapas-filhas-interativas
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
    margin: 0;
    padding: 0;
    list-style: none;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .etapas-filhas-interativas li.etapa-concluida
  {
    border-left: var(--size-filete) solid var(--color-ok);
  }
  .modal-backdrop
  {
    position: fixed;
    z-index: var(--z-modal);
    inset: 0;
    display: grid;
    place-items: center;
    padding: var(--space-16);
    overflow-y: auto;
    background: color-mix(in oklch, var(--color-ink) 46%, transparent);
  }
  .modal-janela
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-16);
    width: 100%;
    max-height: 92vh;
    padding: var(--space-16);
    overflow-y: auto;
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-panel);
    background: var(--color-surface);
    box-shadow: var(--shadow-drawer);
    color: var(--color-ink);
  }
  .modal-medio { max-width: 780px; }
  .chips { margin: var(--space-8) 0; }
  summary
  {
    margin: var(--space-8) 0;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    font-weight: 600;
    cursor: pointer;
  }
  fieldset
  {
    margin: var(--space-24) 0;
    padding: 0;
    border: 0;
  }
  legend
  {
    padding: 0;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    font-weight: 600;
  }
  .link
  {
    margin-left: var(--space-8);
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--color-accent);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    text-decoration: underline;
  }
  .aviso { margin: 0 0 var(--space-16); padding: 0; background: none; color: var(--color-ink); }
</style>
