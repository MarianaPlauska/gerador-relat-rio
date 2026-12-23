import { somarDias, type CardSnapshot, type Snapshot } from '@supervisao/core';
import type { Dados, GovernancaSemana, NotasRelatorio } from '../armazenamento.ts';
import { classificarDemanda } from '../governanca/classificacao.ts';
import { ESTADOS_TRANSIENTES, compararFluxos, type ComparativoFluxo } from '../inteligencia/markovAbsorvente.ts';
import { contagensDoLog, type MudancaStatus } from '../inteligencia/transicoesReais.ts';
import { LIMIARES_LITTLE, auditarLeiDeLittle, type ResultadoAuditoriaLittle } from '../inteligencia/auditoriaLittle.ts';
import
{
  atualizarBetaBinomial,
  atualizarGammaPoisson,
  chanceAoMenos,
  diasUteisDaJanela,
  simularPreditivaEntregas,
} from '../inteligencia/bayesiano.ts';
import { PARAMETROS_FILA_PADRAO, calcularPontoFila, type PontoFilaPreemptiva } from '../inteligencia/filaPreemptiva.ts';
import type { RegistroMemoriaSemana } from '../previsao/memoriaHistorica.ts';
import { nomeDoDono } from '../visao.ts';

export type SinalSemana = 'no_trilho' | 'travado' | 'estagnacao' | 'fora_do_plano';
export type OrigemBloqueio = 'confirmado' | 'inferido';

export interface ItemSinalSemana
{
  codigo: string;
  titulo: string;
  responsavel: string;
  sinal: SinalSemana;
  motivo: string;
  bloqueio?: OrigemBloqueio;
}

export interface TextosSemana
{
  resumo: string;
  oQueAndou: string;
  bloqueios: string;
  chance: string;
}

export interface CoberturaSemana
{
  semanas: number;
  score: number;
  suficiente: boolean;
  selo: string;
  detalhe: string;
}

export interface AnaliseSemanal
{
  segunda: string;
  projeto: string;
  diasUteisRestantes: number;
  entregasAbertas: number;
  chanceFecharPct: number;
  cobertura: CoberturaSemana;
  auditoria: ResultadoAuditoriaLittle;
  qualidade: { taxaRetorno: number; amostraEntregas: number; amostraRetornos: number };
  suporte: { chamados: number; ponto: PontoFilaPreemptiva; texto: string };
  markov: { origem: 'historico_diario' | 'referencia'; tempoRestante: { estado: string; dias: number }[]; texto: string };
  contagens: Record<SinalSemana, number>;
  itens: ItemSinalSemana[];
  textos: TextosSemana;
}

export interface EntradaAnaliseSemanal
{
  dados: Dados;
  projeto: string;
  segunda: string;
  fotoAtual?: Snapshot | undefined;
  fotoAnterior?: Snapshot | undefined;
  gov: GovernancaSemana;
  historico: RegistroMemoriaSemana[];
  hoje: string;
}

const norm = (texto?: string) =>
  (texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const dataIso = (valor?: string) => (valor && /^\d{4}-\d{2}-\d{2}/.test(valor) ? valor.slice(0, 10) : '');
const arred1 = (n: number) => Math.round(n * 10) / 10;
const finito = (n: number, queda = 0) => (Number.isFinite(n) ? n : queda);
const juntar = (partes: string[]) => partes.map((p) => p.trim()).filter(Boolean).join(' · ');

function percentil(valores: number[], p: number): number | undefined
{
  if (!valores.length || p <= 0) return undefined;
  const ordem = [...valores].sort((a, b) => a - b);
  const indice = Math.min(ordem.length - 1, Math.max(0, Math.ceil(p * ordem.length) - 1));
  const valor = ordem[indice];
  return valor !== undefined && Number.isFinite(valor) ? valor : undefined;
}

function mediana(valores: number[]): number | undefined
{
  return percentil(valores, 0.5);
}

function statusDe(card: CardSnapshot): string
{
  return norm(card.statusCard);
}

function foraDaMeta(gov: GovernancaSemana, codigo: string): boolean
{
  return gov.acoesQuarta?.[codigo]?.status === 'adiado' || !!gov.saiuDaMeta?.[codigo];
}

function cancelado(card: CardSnapshot): boolean
{
  return /cancel/.test(statusDe(card));
}

function resolvido(card: CardSnapshot): boolean
{
  if (cancelado(card)) return false;
  return card.situacao === 'concluido' || /resolvido|conclu/.test(statusDe(card));
}

function tituloDe(card: CardSnapshot): string
{
  return (card.titulo || card.assunto || card.codigo).trim();
}

function diasEntre(inicio: string, fim: string): number
{
  if (!dataIso(inicio) || !dataIso(fim) || fim < inicio) return 0;
  return diasUteisDaJanela(inicio, fim, { incluirFeriadoRj: true });
}

interface AmostraIdade
{
  p85?: number | undefined;
  amostra: number;
}

function amostraIdadeHistorica(dados: Dados, projeto: string, fotoAtual?: Snapshot): AmostraIdade
{
  const alvo = projeto.trim().toUpperCase();
  const fotos = [...dados.fotos, ...(fotoAtual ? [fotoAtual] : [])];
  const porCodigo = new Map<string, number>();
  for (const foto of fotos)
  {
    const pasta = (foto.pasta ?? dados.prefixo ?? 'DEV').toUpperCase();
    if (pasta !== alvo) continue;
    for (const card of foto.cards ?? [])
    {
      if (!resolvido(card)) continue;
      const horas = card.horasAteConcluir;
      if (typeof horas !== 'number' || !Number.isFinite(horas) || horas <= 0) continue;
      porCodigo.set(card.codigo.trim().toUpperCase(), horas / 24);
    }
  }
  const dias = [...porCodigo.values()];
  return { p85: dias.length >= 4 ? percentil(dias, 0.85) : undefined, amostra: dias.length };
}

function idadeAberta(card: CardSnapshot, hoje: string): number | undefined
{
  const inicio = dataIso(card.abertura) || dataIso(card.inicio);
  if (!inicio) return undefined;
  const dias = diasEntre(inicio, hoje);
  return dias > 0 ? dias : undefined;
}

function linhaExtrato(gov: GovernancaSemana, codigo: string)
{
  const alvo = codigo.trim().toUpperCase();
  return (gov.extrato?.linhas ?? []).find((linha) => linha.codigo.trim().toUpperCase() === alvo);
}

function contarAdiamentos(card: CardSnapshot, gov: GovernancaSemana): number
{
  const codigo = card.codigo;
  const extrato = dataIso(linhaExtrato(gov, codigo)?.prazo);
  const assumido = dataIso(gov.prazoAssumido?.[codigo]);
  const reneg = gov.renegociacoes?.[codigo];
  const novo = dataIso(reneg?.prazoNovo);
  const original = dataIso(reneg?.prazoOriginal);
  const previsao = dataIso(card.previsao) || dataIso(card.vencimento);
  let total = 0;
  if (extrato && assumido && assumido > extrato) total += 1;
  const baseReneg = original || assumido || extrato;
  if (novo && baseReneg && novo > baseReneg) total += 1;
  else if (novo && !baseReneg) total += 1;
  const ultimo = novo || assumido || extrato;
  if (ultimo && previsao && previsao > ultimo) total += 1;
  if (gov.acoesQuarta?.[codigo]?.status === 'adiado') total += 1;
  return total;
}

function mesmaEtapa(antes: CardSnapshot, agora: CardSnapshot): boolean
{
  const etapaAntes = (antes.etapaAtual ?? '').trim();
  const etapaAgora = (agora.etapaAtual ?? '').trim();
  if (!etapaAntes || !etapaAgora || norm(etapaAntes) !== norm(etapaAgora)) return false;
  const feitasAntes = antes.etapasConcluidas ?? 0;
  const feitasAgora = agora.etapasConcluidas ?? 0;
  return feitasAgora <= feitasAntes;
}

function diasParado(card: CardSnapshot, anterior: CardSnapshot | undefined, fotoAtual: Snapshot | undefined, fotoAnterior: Snapshot | undefined): number
{
  const painel = card.etapaAtualRodandoHaDias ?? 0;
  if (!anterior || !fotoAtual || !fotoAnterior || !mesmaEtapa(anterior, card)) return painel > 0 && !anterior ? painel : 0;
  const entreFotos = diasEntre(fotoAnterior.data, fotoAtual.data);
  return Math.max(entreFotos, painel);
}

function bloqueioDe(card: CardSnapshot, gov: GovernancaSemana): { origem: OrigemBloqueio; motivo: string } | undefined
{
  const codigo = card.codigo;
  const causa = norm(gov.causaPorItem?.[codigo]);
  const fechamento = gov.fechamento?.[codigo]?.motivo;
  const dependencia = (gov.dependenciaPorItem?.[codigo] ?? '').trim();
  const comCliente = card.comQuem === 'com_o_cliente' || card.comQuem === 'com_times_internos';
  if (fechamento === 'bloqueio_externo' || /terceiro|bloqueio/.test(causa) || dependencia || comCliente)
  {
    const detalhe = dependencia
      ? `depende de ${dependencia}`
      : comCliente
        ? 'com quem está fora do time'
        : fechamento === 'bloqueio_externo'
          ? 'bloqueio externo no fechamento'
          : 'causa registrada como terceiro';
    return { origem: 'confirmado', motivo: `Bloqueio confirmado: ${detalhe}` };
  }
  const texto = norm(`${card.statusCard ?? ''} ${card.etapaAtual ?? ''} ${card.situacao ?? ''}`);
  if (/aguard/.test(texto) || card.etapaAtualStatus === 'parada_na_fila')
  {
    return { origem: 'inferido', motivo: 'Bloqueio inferido: status aguardando, sem causa registrada' };
  }
  return undefined;
}

function motivosEstagnacao(
  card: CardSnapshot,
  anterior: CardSnapshot | undefined,
  fotoAtual: Snapshot | undefined,
  fotoAnterior: Snapshot | undefined,
  gov: GovernancaSemana,
  idade: AmostraIdade,
  hoje: string,
): string[]
{
  const motivos: string[] = [];
  const aberta = resolvido(card) ? undefined : idadeAberta(card, hoje);
  if (aberta !== undefined && idade.p85 !== undefined && idade.p85 > 0 && aberta > idade.p85)
  {
    motivos.push(`Idade aberta de ${aberta} d.u., acima do P85 de ${arred1(idade.p85).toLocaleString('pt-BR')} d.u.`);
  }
  const parado = diasParado(card, anterior, fotoAtual, fotoAnterior);
  if (!resolvido(card) && parado > 0 && anterior && mesmaEtapa(anterior, card))
  {
    motivos.push(`Parado há ${parado} d.u. na mesma etapa`);
  }
  const adiamentos = contarAdiamentos(card, gov);
  if (adiamentos > 1) motivos.push(`${adiamentos} adiamentos`);
  if (card.reaberto) motivos.push('Reaberta');
  else if (gov.fechamento?.[card.codigo]?.voltouPr) motivos.push('Retorno em PR');
  return motivos;
}

function prazoAssumido(card: CardSnapshot, gov: GovernancaSemana): string
{
  return dataIso(gov.prazoAssumido?.[card.codigo])
    || dataIso(gov.renegociacoes?.[card.codigo]?.prazoNovo)
    || dataIso(card.vencimento)
    || dataIso(card.previsao)
    || dataIso(linhaExtrato(gov, card.codigo)?.prazo);
}

function noPrazo(card: CardSnapshot, gov: GovernancaSemana, hoje: string): boolean
{
  const prazo = prazoAssumido(card, gov);
  if (!prazo) return true;
  if (resolvido(card)) return (dataIso(card.concluidoEm) || hoje) <= prazo;
  return prazo >= hoje;
}

function excedente(card: CardSnapshot, gov: GovernancaSemana): boolean
{
  const linhas = gov.extrato?.linhas ?? [];
  if (!linhas.length) return false;
  const alvo = card.codigo.trim().toUpperCase();
  return !linhas.some((linha) => linha.codigo.trim().toUpperCase() === alvo);
}

function classificarCard(
  card: CardSnapshot,
  anterior: CardSnapshot | undefined,
  entrada: EntradaAnaliseSemanal,
  idade: AmostraIdade,
): ItemSinalSemana | undefined
{
  if (cancelado(card)) return undefined;
  const fechou = resolvido(card);
  const bloqueio = bloqueioDe(card, entrada.gov);
  const estagnacao = motivosEstagnacao(card, anterior, entrada.fotoAtual, entrada.fotoAnterior, entrada.gov, idade, entrada.hoje);
  const atrasou = fechou && !noPrazo(card, entrada.gov, entrada.hoje);
  if (!fechou && !noPrazo(card, entrada.gov, entrada.hoje)) estagnacao.push('Prazo assumido vencido');
  const base = {
    codigo: card.codigo,
    titulo: tituloDe(card),
    responsavel: nomeDoDono(card, entrada.dados.pessoas) || 'Sem responsável',
  };
  if (fechou && !atrasou && !estagnacao.length) return { ...base, sinal: 'no_trilho', motivo: 'Fechou no prazo' };
  if (!fechou && bloqueio) return { ...base, sinal: 'travado', motivo: bloqueio.motivo, bloqueio: bloqueio.origem };
  if (estagnacao.length || atrasou)
  {
    const motivos = [...estagnacao];
    if (atrasou) motivos.push('Concluída depois do prazo assumido');
    return { ...base, sinal: 'estagnacao', motivo: juntar(motivos) };
  }
  if (!fechou && excedente(card, entrada.gov))
  {
    return { ...base, sinal: 'fora_do_plano', motivo: 'Entrou depois do congelamento de segunda' };
  }
  return { ...base, sinal: 'no_trilho', motivo: fechou ? 'Fechou no prazo' : 'Dentro do prazo assumido, sem retorno em PR' };
}

function estadoMarkov(card: CardSnapshot): number
{
  if (cancelado(card)) return 5;
  if (resolvido(card)) return 4;
  const texto = norm(`${card.statusCard ?? ''} ${card.etapaAtual ?? ''} ${card.situacao ?? ''}`);
  if (/aguard/.test(texto) || card.etapaAtualStatus === 'parada_na_fila') return 3;
  if (/planej/.test(texto) || card.situacao === 'a_iniciar') return 1;
  if (/andamento|execu/.test(texto) || card.situacao === 'em_execucao' || card.etapaAtualStatus === 'rodando') return 2;
  return 0;
}

function transicoesDiarias(dados: Dados, projeto: string): number[][] | undefined
{
  const alvo = projeto.trim().toUpperCase();
  const fotos = dados.fotos
    .filter((foto) => (foto.pasta ?? dados.prefixo ?? 'DEV').toUpperCase() === alvo && (foto.cards?.length ?? 0) > 0)
    .sort((a, b) => a.data.localeCompare(b.data));
  const contagens = Array.from({ length: 4 }, () => [0, 0, 0, 0, 0, 0]);
  for (let i = 1; i < fotos.length; i++)
  {
    const antes = fotos[i - 1]!;
    const agora = fotos[i]!;
    if (diasEntre(antes.data, agora.data) !== 1) continue;
    const posterior = new Map((agora.cards ?? []).map((card) => [card.codigo.trim().toUpperCase(), card]));
    for (const card of antes.cards ?? [])
    {
      const seguinte = posterior.get(card.codigo.trim().toUpperCase());
      if (!seguinte) continue;
      const origem = estadoMarkov(card);
      if (origem > 3) continue;
      const destino = estadoMarkov(seguinte);
      contagens[origem]![destino] = (contagens[origem]![destino] ?? 0) + 1;
    }
  }
  if (contagens.some((linha) => linha.reduce((s, v) => s + v, 0) <= 0)) return undefined;
  return contagens;
}

// as mudanças de status gravadas no Orbis valem mais que a comparação entre fotos, quando já são 30 ou mais
function transicoesDoLog(dados: Dados, projeto: string): number[][] | undefined
{
  const log = (dados as Dados & { transicoes?: MudancaStatus[] }).transicoes ?? [];
  if (!log.length) return undefined;
  const alvo = projeto.trim().toUpperCase();
  const codigos = new Set(dados.fotos
    .filter((foto) => (foto.pasta ?? dados.prefixo ?? 'DEV').toUpperCase() === alvo)
    .flatMap((foto) => (foto.cards ?? []).map((card) => card.codigo)));
  const estado = (status: string) => estadoMarkov({ codigo: '', responsaveis: [], origens: [], statusCard: status });
  return contagensDoLog(log.filter((t) => codigos.has(t.codigo)), estado, new Date().toISOString());
}

function fluxoMarkov(dados: Dados, projeto: string, abertas: CardSnapshot[]): AnaliseSemanal['markov']
{
  let fluxo: ComparativoFluxo;
  try
  {
    const transicoes = transicoesDoLog(dados, projeto) ?? transicoesDiarias(dados, projeto);
    fluxo = transicoes ? compararFluxos({ transicoesDiarias: transicoes }) : compararFluxos();
  }
  catch
  {
    fluxo = compararFluxos();
  }
  const presentes = new Set(abertas.map(estadoMarkov));
  const tempoRestante = ESTADOS_TRANSIENTES
    .map((estado, indice) => ({ estado, dias: arred1(finito(fluxo.atual.tempoEsperado[indice] ?? 0)) }))
    .filter((_, indice) => presentes.has(indice));
  const referencia = fluxo.origemAtual === 'referencia';
  const lista = tempoRestante.length
    ? tempoRestante.map((linha) => `${linha.estado} ${linha.dias} d.u.`).join(', ')
    : 'nenhum item aberto para estimar';
  const aviso = referencia
    ? 'Usa a matriz de referência porque não há transições diárias suficientes.'
    : 'Calibrado pelas transições diárias observadas.';
  return {
    origem: fluxo.origemAtual,
    tempoRestante,
    texto: `Tempo restante por estado: ${lista}. ${aviso}`,
  };
}

function coberturaDe(auditoria: ResultadoAuditoriaLittle, semanas: number, idade: AmostraIdade): CoberturaSemana
{
  const amostraCurta = semanas < 3 || idade.amostra < 4;
  const suficiente = !amostraCurta && auditoria.scoreEstabilidade >= LIMIARES_LITTLE.scoreMinimo;
  const falhas = auditoria.premissas.filter((premissa) => !premissa.atendida).map((premissa) => `${premissa.id} ${premissa.detalhe}`);
  const partes = [`Estabilidade da fila ${auditoria.scoreEstabilidade}/5`];
  if (amostraCurta) partes.push(`Amostra de ${semanas} ${semanas === 1 ? 'semana' : 'semanas'} e ${idade.amostra} ciclos até concluir`);
  if (idade.amostra < 4) partes.push('P85 de idade sem base histórica suficiente, premissa não mascarada');
  if (auditoria.scoreEstabilidade < LIMIARES_LITTLE.scoreMinimo) partes.push('previsão linear fica de fora');
  if (falhas.length) partes.push(falhas.join(' '));
  return {
    semanas,
    score: auditoria.scoreEstabilidade,
    suficiente,
    selo: suficiente ? `${auditoria.scoreEstabilidade}/5` : `${auditoria.scoreEstabilidade}/5 · amostra curta`,
    detalhe: partes.join('. ') + '.',
  };
}

const LIMITE_PROBLEMAS_TEXTO = 8;

function textosDe(analise: Omit<AnaliseSemanal, 'textos'>): TextosSemana
{
  const fechou = analise.itens.filter((item) => item.sinal === 'no_trilho' && item.motivo === 'Fechou no prazo');
  const problemas = analise.itens.filter((item) => (item.sinal === 'travado' || item.sinal === 'estagnacao') && !item.motivo.includes('Concluída depois do prazo'));
  const resumo = analise.entregasAbertas === 0
    ? `Nenhuma entrega aberta nesta semana. ${analise.cobertura.detalhe}`
    : `${analise.chanceFecharPct}% de chance de fechar a semana. Restam ${analise.entregasAbertas} ${analise.entregasAbertas === 1 ? 'entrega' : 'entregas'} em ${analise.diasUteisRestantes} d.u.`;
  const oQueAndou = fechou.length
    ? encurtarFechadas(`Fechou no prazo: ${fechou.map((item) => item.codigo).join(', ')}.`)
    : 'Nenhuma entrega fechou no prazo nesta foto.';
  const bloqueios = problemas.length
    ? [
        ...problemas.slice(0, LIMITE_PROBLEMAS_TEXTO).map((item) => `- ${item.codigo}: ${item.motivo}`),
        ...(problemas.length > LIMITE_PROBLEMAS_TEXTO ? [`- Mais ${problemas.length - LIMITE_PROBLEMAS_TEXTO}: ${problemas.slice(LIMITE_PROBLEMAS_TEXTO).map((item) => item.codigo).join(', ')}`] : []),
      ].join('\n')
    : 'Nenhum bloqueio externo nem alerta de estagnação nesta foto.';
  const retorno = analise.qualidade.amostraEntregas + analise.qualidade.amostraRetornos === 0
    ? 'Retorno sem amostra nesta foto.'
    : `Retorno ${Math.round(analise.qualidade.taxaRetorno * 100)}% em ${analise.qualidade.amostraEntregas} entregas (${analise.qualidade.amostraRetornos} retornos).`;
  const chance = [
    `${analise.chanceFecharPct}% de chance de fechar a semana. Restam ${analise.entregasAbertas} ${analise.entregasAbertas === 1 ? 'entrega' : 'entregas'} em ${analise.diasUteisRestantes} d.u.`,
    retorno,
    analise.suporte.texto,
    analise.markov.texto,
    analise.entregasAbertas > 0 ? analise.cobertura.detalhe : '',
  ].filter(Boolean).join(' ');
  return { resumo, oQueAndou, bloqueios, chance: arrumarNumeros(chance) };
}

export function analisarSemana(entrada: EntradaAnaliseSemanal): AnaliseSemanal
{
  const segunda = dataIso(entrada.segunda) || entrada.segunda;
  const sexta = somarDias(segunda, 4);
  const hoje = dataIso(entrada.hoje) || segunda;
  const inicioRestante = hoje > sexta ? sexta : hoje < segunda ? segunda : hoje;
  const diasUteisRestantes = hoje > sexta ? 0 : diasEntre(inicioRestante, sexta);
  const cards = (entrada.fotoAtual?.cards ?? []).filter((card) => !foraDaMeta(entrada.gov, card.codigo));
  const anteriores = new Map((entrada.fotoAnterior?.cards ?? []).map((card) => [card.codigo.trim().toUpperCase(), card]));
  const idade = amostraIdadeHistorica(entrada.dados, entrada.projeto, entrada.fotoAtual);
  const itens = cards
    .map((card) => classificarCard(card, anteriores.get(card.codigo.trim().toUpperCase()), entrada, idade))
    .filter((item): item is ItemSinalSemana => !!item);
  const contagens: Record<SinalSemana, number> = { no_trilho: 0, travado: 0, estagnacao: 0, fora_do_plano: 0 };
  for (const item of itens) contagens[item.sinal] += 1;

  const abertas = cards.filter((card) => !resolvido(card) && !cancelado(card));
  const entregasAbertas = abertas.length;
  const concluidas = cards.filter(resolvido);
  const canceladas = cards.filter(cancelado);
  const historico = [...entrada.historico].sort((a, b) => a.semana.localeCompare(b.semana));
  const vazao = historico.map((registro) => registro.vazaoReal).filter((valor) => Number.isFinite(valor) && valor >= 0);
  const wipSerie = historico.map((registro) => registro.wipMedio).filter((valor) => Number.isFinite(valor));
  if (!wipSerie.length) wipSerie.push(entregasAbertas);
  const chegadas = entrada.gov.entradasSemana ?? Math.max(0, cards.filter((card) => !anteriores.has(card.codigo.trim().toUpperCase())).length);
  const saidas = entrada.gov.saidasSemana ?? concluidas.length;
  const idades = abertas
    .map((card) => idadeAberta(card, hoje))
    .filter((dias): dias is number => dias !== undefined);
  const porClasse = (categoria: 'suporte' | 'sistema') =>
  {
    const horas = concluidas
      .filter((card) => classificarDemanda(card) === categoria)
      .map((card) => card.horasAteConcluir)
      .filter((horasCard): horasCard is number => typeof horasCard === 'number' && horasCard > 0);
    const amostra = mediana(horas);
    return {
      nome: categoria === 'suporte' ? 'Suporte' : 'Sistema',
      p50Horas: amostra && amostra > 0 ? arred1(amostra) : categoria === 'suporte' ? PARAMETROS_FILA_PADRAO.duracaoSuporteHoras : PARAMETROS_FILA_PADRAO.duracaoSistemaHoras,
      itensNaFila: abertas.filter((card) => classificarDemanda(card) === categoria).length,
    };
  };
  const auditoria = auditarLeiDeLittle({
    chegadasPorSemana: finito(chegadas),
    saidasPorSemana: finito(saidas),
    encerrados: concluidas.length + canceladas.length,
    cancelados: canceladas.length,
    wipPorJanela: wipSerie,
    idadesWipDias: idades,
    p85IdadeHistoricaDias: idade.p85 && idade.p85 > 0 ? idade.p85 : Number.POSITIVE_INFINITY,
    classesServico: [porClasse('suporte'), porClasse('sistema')],
    filaSegmentada: true,
  });
  const cobertura = coberturaDe(auditoria, historico.length, idade);

  const posterior = atualizarGammaPoisson(1, 1, vazao);
  let chanceFecharPct = 100;
  if (entregasAbertas > 0 && diasUteisRestantes <= 0) chanceFecharPct = 0;
  else if (entregasAbertas > 0)
  {
    const preditiva = simularPreditivaEntregas(posterior, diasUteisRestantes, { semente: 20261213 });
    const amostras = preditiva.amostras > 0 ? preditiva.amostras : 1;
    const bruta = finito(chanceAoMenos({ ...preditiva, amostras }, entregasAbertas));
    chanceFecharPct = Math.max(0, Math.min(100, Math.round(bruta * 100)));
  }

  const retornos = cards.filter((card) => card.reaberto || entrada.gov.fechamento?.[card.codigo]?.voltouPr).length;
  const qualidade = concluidas.length + retornos === 0
    ? { taxaRetorno: 0, amostraEntregas: 0, amostraRetornos: 0 }
    : {
      taxaRetorno: finito(atualizarBetaBinomial(1, 1, retornos, concluidas.length).taxaMedia),
      amostraEntregas: concluidas.length,
      amostraRetornos: retornos,
    };

  const chamadosCards = cards.filter((card) => classificarDemanda(card) === 'suporte').length;
  const chamadosReneg = Object.values(entrada.gov.renegociacoes ?? {}).reduce((soma, item) => soma + (item.chamadosCriticos || 0), 0);
  const chamados = Math.max(chamadosCards, chamadosReneg);
  const capacidade = entrada.dados.pessoas
    .filter((pessoa) => !pessoa.removidaDaOrganizacao)
    .reduce((soma, pessoa) => soma + (pessoa.capacidadeHorasSemana || 0), 0);
  const horasSemana = Math.max(8, capacidade || PARAMETROS_FILA_PADRAO.horasSemana);
  const evolucoes = abertas.filter((card) => classificarDemanda(card) === 'sistema' && !excedente(card, entrada.gov)).length;
  const parametros = {
    ...PARAMETROS_FILA_PADRAO,
    horasSemana,
    horasPorDiaUtil: horasSemana / 5,
    evolucoesSemana: evolucoes,
    duracaoSistemaHoras: porClasse('sistema').p50Horas,
    duracaoSuporteHoras: porClasse('suporte').p50Horas,
  };
  const semSuporte = calcularPontoFila(0, parametros);
  const ponto = calcularPontoFila(chamados, parametros);
  const suporteTexto = chamados === 0
    ? 'Nenhum chamado de suporte registrado nesta semana.'
    : ponto.instavel
      ? `${chamados} chamados de suporte deixam a evolução de sistema instável. Perda de contexto: ${finito(ponto.perdaContextoHorasSemana)}h.`
      : `${chamados} chamados de suporte. A evolução de sistema passa de ${finito(semSuporte.tempoSistemaDiasUteis)} para ${finito(ponto.tempoSistemaDiasUteis)} d.u. Perda de contexto: ${finito(ponto.perdaContextoHorasSemana)}h.`;

  const markov = fluxoMarkov(entrada.dados, entrada.projeto, abertas);
  const parcial = {
    segunda,
    projeto: entrada.projeto.trim().toUpperCase() || 'DEV',
    diasUteisRestantes,
    entregasAbertas,
    chanceFecharPct,
    cobertura,
    auditoria,
    qualidade,
    suporte: { chamados, ponto, texto: suporteTexto },
    markov,
    contagens,
    itens,
  };
  return { ...parcial, textos: textosDe(parcial) };
}

export interface PulsoEditavel extends TextosSemana
{
  origem: 'deterministico' | 'ia';
}

export function pulsoDe(analise: AnaliseSemanal, origem: PulsoEditavel['origem'] = 'deterministico'): PulsoEditavel
{
  return { ...analise.textos, origem };
}

export function aplicarPulso(notas: NotasRelatorio | undefined, pulso: PulsoEditavel): NotasRelatorio
{
  return {
    ...notas,
    pulso,
    resumo: notas?.resumo?.trim() ? notas.resumo : pulso.resumo,
    destaques: notas?.destaques?.trim() ? notas.destaques : pulso.oQueAndou,
    decisoes: notas?.decisoes?.trim() ? notas.decisoes : pulso.bloqueios,
  };
}

// 13.5h vira 13,5h e "d.u.." vira "d.u."
export const arrumarNumeros = (texto: string): string =>
  texto.replace(/(\d)\.(\d)(?!\d)/g, '$1,$2').replace(/([^.])\.\.(?!\.)/g, '$1.');

// Lista longa de códigos não se lê: mostra a quantidade e os primeiros
export function encurtarFechadas(texto: string): string
{
  return texto.replace(/Fechou no prazo: ([A-Z][A-Z0-9]*-\d+(?:, [A-Z][A-Z0-9]*-\d+)*)\./g, (original, lista: string) =>
  {
    const codigos = lista.split(', ');
    return codigos.length > 8 ? `${codigos.length} demandas fecharam no prazo, entre elas ${codigos.slice(0, 5).join(', ')}.` : original;
  });
}

// Notas gravadas antes guardavam os bloqueios num parágrafo só, inclusive de demandas já concluídas
export function bloqueiosEmTextoCorrido(texto: string | undefined): boolean
{
  return !!texto && !texto.includes('\n') && (texto.match(/[A-Z][A-Z0-9]*-\d+ (?:Idade aberta de|Parado há)/g)?.length ?? 0) >= 2;
}

// Tira do texto do diário a lista automática da importação e mantém só o que a pessoa escreveu
export function semListaImportada(texto: string | undefined): string
{
  return (texto ?? '').split(/\n{2,}/).flatMap((bloco) =>
  {
    const linhas = bloco.split('\n');
    if (!/^\d+\)\s.+\s-\s/.test(linhas[0]?.trim() ?? '')) return [bloco.trim()];
    const escritas = linhas.flatMap((linha) => linha.match(/^- (?:Comentário|O que vai fazer|Por quê): (.+)$/)?.[1] ?? []);
    return escritas.length ? [escritas.join('\n')] : [];
  }).filter(Boolean).join('\n\n');
}

export async function redigirResumoSegunda(analise: AnaliseSemanal): Promise<TextosSemana>
{
  try
  {
    const resposta = await fetch('/api/redigir-executivo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        modo: 'resumo_segunda',
        textos: analise.textos,
        chanceFecharPct: analise.chanceFecharPct,
        entregasAbertas: analise.entregasAbertas,
        diasUteisRestantes: analise.diasUteisRestantes,
        itens: analise.itens.slice(0, 24),
      }),
    });
    if (!resposta.ok) return analise.textos;
    const corpo = await resposta.json() as Partial<TextosSemana>;
    if (typeof corpo.resumo !== 'string' || typeof corpo.oQueAndou !== 'string' || typeof corpo.bloqueios !== 'string' || typeof corpo.chance !== 'string')
    {
      return analise.textos;
    }
    return {
      resumo: corpo.resumo,
      oQueAndou: corpo.oQueAndou,
      bloqueios: corpo.bloqueios,
      chance: corpo.chance,
    };
  }
  catch
  {
    return analise.textos;
  }
}
