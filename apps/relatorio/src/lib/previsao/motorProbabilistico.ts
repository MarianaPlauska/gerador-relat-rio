import { estaConcluido, type CardSnapshot, type LinhaHistorico } from '@supervisao/core';
import { classificarDemanda } from '../governanca/classificacao.ts';
import { horasDaDemanda } from '../visao.ts';
import { resumirMemoriaAcumulada, type RegistroMemoriaSemana, type ResumoMemoriaAcumulada } from './memoriaHistorica.ts';

export type RegimeRecesso = 'recesso_24_31' | 'vesperas_24_31' | 'so_natal';

export interface CenarioMonteCarlo
{
  id: string;
  rotulo: string;
  subtitulo: string;
  diasUteis: number;
  p90: number;
  p85: number;
  p50: number;
  p15: number;
  ativo: boolean;
}

export interface PontoLittle
{
  id: string;
  wip: number;
  rotulo: string;
  subtitulo: string;
  cicloDias: number;
  destaque: 'meta' | 'atual' | 'normal';
}

export interface ImpactoWipLittle
{
  wipAtual: number;
  wipMeta: number;
  wipMaior: number;
  cicloAtualDias: number;
  cicloMetaDias: number;
  cicloMaiorDias: number;
  ganhoReduzirDias: number;
  custoAumentarDias: number;
  explicacao: string;
}

export interface RiscoTipoMarkov
{
  tipo: 'sistema' | 'ajustes' | 'suporte';
  label: string;
  probAtrasoPct: number;
  quantidade: number;
}

export interface RiscoModuloMarkov
{
  modulo: string;
  probAtrasoPct: number;
  ocorrencias: number;
}

export interface ResultadoMarkov
{
  probNoPrazoPct: number;
  probAtrasoPct: number;
  probEstouroPct: number;
  transicaoRiscoDiarioPct: number;
  transicaoAtrasoDiarioPct: number;
  transicaoAndamentoParaAtrasoPct: number;
  transicaoExcedenteParaAtrasoPct: number;
  transicaoRiscoParaBloqueioPct: number;
  fatorPressao: number;
  porTipo: RiscoTipoMarkov[];
  porModulo: RiscoModuloMarkov[];
  tipoMaiorRisco: string;
  explicacao: string;
}

export interface RiscoMarkovCard
{
  probAtrasoPct: number;
  nivel: 'baixo' | 'medio' | 'alto';
  sinais: string[];
  explicacao: string;
}

export interface ExplicacaoSimplesMotor
{
  monteCarlo: string;
  leiDeLittle: string;
  cadeiaMarkov: string;
}

export interface ResultadoMotorProbabilistico
{
  capacidadeTotal: number;
  capacidadePlanejavel: number;
  margemSuporte: number;
  numDevs: number;
  vazaoDiariaSistema: number;
  vazaoDiariaTotal: number;
  baseHistoricaSemanas: number;
  cenarios: CenarioMonteCarlo[];
  cenarioAtivo: CenarioMonteCarlo;
  chanceEscopoPct: number;
  littleSistema: PontoLittle[];
  littleTotal: PontoLittle[];
  impactoWip: ImpactoWipLittle;
  markov: ResultadoMarkov;
  explicacao: ExplicacaoSimplesMotor;
  memoriaResumo: ResumoMemoriaAcumulada;
}

export type ResultadoPrevisaoOndas = ResultadoMotorProbabilistico;

const FERIADOS_FIXOS_BR = new Set([
  '01-01',
  '04-21',
  '05-01',
  '09-07',
  '10-12',
  '11-02',
  '11-15',
  '11-20',
  '12-25',
]);

const FERIADOS_RJ = new Set([
  '01-20',
  '04-23',
]);

const pad2 = (n: number) => String(n).padStart(2, '0');
const isoDe = (ano: number, mes: number, dia: number) => `${ano}-${pad2(mes)}-${pad2(dia)}`;
const arred1 = (n: number) => Math.round(n * 10) / 10;
const limitar = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

function somarDiasIso(iso: string, dias: number): string
{
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return isoDe(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

function pascoaDoAno(ano: number): string
{
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return isoDe(ano, mes, dia);
}

function feriadosMoveis(ano: number): Set<string>
{
  const pascoa = pascoaDoAno(ano);
  return new Set([
    somarDiasIso(pascoa, -48),
    somarDiasIso(pascoa, -47),
    somarDiasIso(pascoa, -2),
    somarDiasIso(pascoa, 60),
  ]);
}

export function contarDiasUteis(
  inicioIso: string,
  fimIso: string,
  opcoes: {
    incluirFeriadoRj?: boolean;
    recessoInicio?: string | undefined;
    recessoFim?: string | undefined;
    diasExcluidos?: string[] | undefined;
  } = {},
): number
{
  if (fimIso < inicioIso) return 0;
  const excluidos = new Set(opcoes.diasExcluidos ?? []);
  const cacheMoveis = new Map<number, Set<string>>();
  let atual = inicioIso;
  let total = 0;

  while (atual <= fimIso)
  {
    const d = new Date(`${atual}T12:00:00Z`);
    const diaSemana = d.getUTCDay();
    if (diaSemana !== 0 && diaSemana !== 6)
    {
      const ano = d.getUTCFullYear();
      const mmdd = atual.slice(5, 10);
      let moveis = cacheMoveis.get(ano);
      if (!moveis)
      {
        moveis = feriadosMoveis(ano);
        cacheMoveis.set(ano, moveis);
      }
      const noRecesso = !!opcoes.recessoInicio && !!opcoes.recessoFim
        && atual >= opcoes.recessoInicio && atual <= opcoes.recessoFim;
      const ehFeriado = FERIADOS_FIXOS_BR.has(mmdd)
        || moveis.has(atual)
        || (!!opcoes.incluirFeriadoRj && FERIADOS_RJ.has(mmdd))
        || excluidos.has(atual)
        || noRecesso;
      if (!ehFeriado) total += 1;
    }
    atual = somarDiasIso(atual, 1);
  }
  return total;
}

export function criarRng(semente: number): () => number
{
  let a = semente >>> 0;
  return () =>
  {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type ResultadoMonteCarlo = { p90: number; p85: number; p50: number; p15: number; chanceEscopoPct: number };

// Mesma semente e mesmos argumentos dão sempre o mesmo resultado, então a simulação roda uma vez só
const memoMonteCarlo = new Map<string, ResultadoMonteCarlo>();

export function simularMonteCarlo(
  diasUteis: number,
  vazaoSemanalAmostras: number[],
  opcoes: {
    iteracoes?: number;
    fatorRitmo?: number;
    semente?: number;
    escopoAlvo?: number;
  } = {},
): ResultadoMonteCarlo
{
  if (diasUteis <= 0) return { p90: 0, p85: 0, p50: 0, p15: 0, chanceEscopoPct: 0 };
  const amostras = vazaoSemanalAmostras.length ? vazaoSemanalAmostras : [2, 3, 4, 5, 6, 7];
  const iteracoes = opcoes.iteracoes ?? 10_000;
  const fator = opcoes.fatorRitmo ?? 1;
  const alvo = opcoes.escopoAlvo ?? 0;
  const rand = criarRng(opcoes.semente ?? (20261208 + diasUteis * 97));
  const chave = [diasUteis, iteracoes, fator, alvo, opcoes.semente, amostras.join(',')].join('|');
  const pronto = memoMonteCarlo.get(chave);
  if (pronto) return { ...pronto };
  const resultados = new Int32Array(iteracoes);
  let atingiuAlvo = 0;

  for (let i = 0; i < iteracoes; i++)
  {
    let soma = 0;
    for (let d = 0; d < diasUteis; d++)
    {
      const semanal = amostras[Math.floor(rand() * amostras.length)]! * fator;
      const mediaDia = semanal / 5;
      const base = Math.floor(mediaDia);
      const frac = mediaDia - base;
      soma += base + (rand() < frac ? 1 : 0);
    }
    resultados[i] = soma;
    if (alvo > 0 && soma >= alvo) atingiuAlvo += 1;
  }

  resultados.sort();
  const resultado: ResultadoMonteCarlo = {
    p90: resultados[Math.floor(iteracoes * 0.10)] ?? 0,
    p85: resultados[Math.floor(iteracoes * 0.15)] ?? 0,
    p50: resultados[Math.floor(iteracoes * 0.50)] ?? 0,
    p15: resultados[Math.floor(iteracoes * 0.85)] ?? 0,
    chanceEscopoPct: alvo > 0 ? Math.round((atingiuAlvo / iteracoes) * 100) : 0,
  };
  if (memoMonteCarlo.size >= 300) memoMonteCarlo.clear();
  memoMonteCarlo.set(chave, resultado);
  return { ...resultado };
}

function amostrasVazaoSistema(
  historico: LinhaHistorico[],
  memoriaVazao: number[] = [],
): { sistema: number[]; total: number[]; semanasReais: number }
{
  const saidasSnapshots = historico
    .map((h) => h.saidas)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
  const saidasReais = [...saidasSnapshots, ...memoriaVazao.filter((v) => Number.isFinite(v) && v > 0)];

  if (saidasReais.length >= 3)
  {
    const sistema = saidasReais.map((s) => Math.max(1, Math.round(s * 0.42)));
    return { sistema, total: saidasReais, semanasReais: saidasReais.length };
  }
  return {
    sistema: [2, 3, 4, 5, 6, 7],
    total: [6, 8, 10, 11, 13, 15],
    semanasReais: saidasReais.length,
  };
}

export function calcularLeiDeLittle(
  vazaoDiaria: number,
  numDevs: number,
  wipMaxPorDev: number,
  wipAtualFila: number,
): PontoLittle[]
{
  const taxa = Math.max(0.15, vazaoDiaria);
  const devs = Math.max(1, numDevs);
  const metaWip = devs * Math.max(1, wipMaxPorDev);
  const candidatos: { wip: number; rotulo: string; subtitulo: string; destaque: PontoLittle['destaque'] }[] = [
    { wip: devs, rotulo: `WIP ${devs}`, subtitulo: '1 por pessoa', destaque: 'normal' },
    { wip: metaWip, rotulo: `WIP ${metaWip}`, subtitulo: `Meta (${wipMaxPorDev}/pessoa)`, destaque: 'meta' },
    { wip: devs * 4, rotulo: `WIP ${devs * 4}`, subtitulo: '4 por pessoa', destaque: 'normal' },
    { wip: 20, rotulo: 'WIP 20', subtitulo: 'Fila alta', destaque: 'normal' },
  ];

  const atual = Math.max(1, Math.round(wipAtualFila));
  const existente = candidatos.find((c) => c.wip === atual);
  if (existente && existente.destaque === 'normal')
  {
    existente.destaque = 'atual';
    existente.subtitulo = 'Fila aberta hoje';
  }
  else if (!existente)
  {
    candidatos.push({ wip: atual, rotulo: `WIP ${atual}`, subtitulo: 'Fila aberta hoje', destaque: 'atual' });
  }

  return candidatos
    .sort((a, b) => a.wip - b.wip)
    .map((c) => ({
      id: `wip-${c.wip}`,
      wip: c.wip,
      rotulo: c.rotulo,
      subtitulo: c.subtitulo,
      cicloDias: arred1(c.wip / taxa),
      destaque: c.destaque,
    }));
}

export function analisarImpactoWip(
  vazaoDiaria: number,
  numDevs: number,
  wipMaxPorDev: number,
  wipAtualFila: number,
): ImpactoWipLittle
{
  const taxa = Math.max(0.15, vazaoDiaria);
  const devs = Math.max(1, numDevs);
  const wipMeta = devs * Math.max(1, wipMaxPorDev);
  const wipAtual = Math.max(1, Math.round(wipAtualFila));
  const wipMaior = wipAtual + devs;

  const cicloAtualDias = arred1(wipAtual / taxa);
  const cicloMetaDias = arred1(wipMeta / taxa);
  const cicloMaiorDias = arred1(wipMaior / taxa);
  const ganhoReduzirDias = arred1(Math.max(0, cicloAtualDias - cicloMetaDias));
  const custoAumentarDias = arred1(Math.max(0, cicloMaiorDias - cicloAtualDias));

  const fmt = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  let explicacao = '';
  if (wipAtual > wipMeta)
  {
    explicacao = `Com ${wipAtual} tarefas abertas ao mesmo tempo, cada entrega leva em média ${fmt(cicloAtualDias)} dias úteis. Reduzir para ${wipMeta} (${wipMaxPorDev} por pessoa) baixa o tempo médio para ${fmt(cicloMetaDias)} dias úteis (ganho de ${fmt(ganhoReduzirDias)} dias).`;
  }
  else
  {
    explicacao = `A fila aberta (${wipAtual} tarefas) está dentro do limite de ${wipMeta}, com média de ${fmt(cicloAtualDias)} dias úteis por entrega. Adicionar mais ${devs} tarefas em paralelo subiria o tempo médio para ${fmt(cicloMaiorDias)} dias úteis.`;
  }

  return {
    wipAtual,
    wipMeta,
    wipMaior,
    cicloAtualDias,
    cicloMetaDias,
    cicloMaiorDias,
    ganhoReduzirDias,
    custoAumentarDias,
    explicacao,
  };
}

type Matriz4 = [
  [number, number, number, number],
  [number, number, number, number],
  [number, number, number, number],
  [number, number, number, number],
];

function multiplicarMatriz(a: Matriz4, b: Matriz4): Matriz4
{
  const res: Matriz4 = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ];
  for (let i = 0; i < 4; i++)
  {
    for (let j = 0; j < 4; j++)
    {
      let soma = 0;
      for (let k = 0; k < 4; k++) soma += a[i]![k]! * b[k]![j]!;
      res[i]![j] = soma;
    }
  }
  return res;
}

function elevarMatriz(base: Matriz4, passos: number): Matriz4
{
  let acc: Matriz4 = [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
  ];
  for (let i = 0; i < passos; i++) acc = multiplicarMatriz(acc, base);
  return acc;
}

function montarMatrizTransicao(taxaBaseDesvio: number, fatorPressao: number): Matriz4
{
  // Estados: 0 = No prazo, 1 = Em risco, 2 = Atrasada, 3 = Estouro de prazo
  const p01 = limitar(0.06 + taxaBaseDesvio * 0.24 * fatorPressao, 0.04, 0.42);
  const p02 = limitar(0.015 + taxaBaseDesvio * 0.09 * fatorPressao, 0.01, 0.20);
  const p00 = Math.max(0.1, 1 - p01 - p02);

  const p10 = limitar(0.20 / Math.max(0.75, fatorPressao), 0.06, 0.30);
  const p12 = limitar(0.14 + taxaBaseDesvio * 0.28 * fatorPressao, 0.10, 0.48);
  const p13 = limitar(0.03 + taxaBaseDesvio * 0.10 * fatorPressao, 0.02, 0.22);
  const p11 = Math.max(0.05, 1 - p10 - p12 - p13);

  const p21 = limitar(0.12 / Math.max(0.8, fatorPressao), 0.04, 0.18);
  const p23 = limitar(0.16 + taxaBaseDesvio * 0.22 * fatorPressao, 0.10, 0.45);
  const p22 = Math.max(0.1, 1 - p21 - p23);

  return [
    [p00, p01, p02, 0],
    [p10, p11, p12, p13],
    [0, p21, p22, p23],
    [0, 0, 0, 1],
  ];
}

export function calcularMarkovAtraso(opcoes: {
  historico: LinhaHistorico[];
  cardsAbertos: CardSnapshot[];
  wipAtual: number;
  wipMeta: number;
  excedenteHoras: number;
  excedenteCards: number;
  capacidadeTotal: number;
  memoriaResumo?: ResumoMemoriaAcumulada;
}): ResultadoMarkov
{
  const { historico, cardsAbertos, wipAtual, wipMeta, excedenteHoras, excedenteCards, capacidadeTotal, memoriaResumo } = opcoes;
  const abertas = cardsAbertos.filter((c) => !estaConcluido(c));

  const comPrazo = historico.filter((h) => h.prazoPct !== undefined);
  const mediaPrazoHist = comPrazo.length
    ? comPrazo.slice(-6).reduce((s, h) => s + (h.prazoPct ?? 80), 0) / Math.min(6, comPrazo.length)
    : 82;
  const taxaAtrasoHist = limitar((100 - mediaPrazoHist) / 100, 0.05, 0.65);

  const atrasadasAbertas = abertas.filter((c) => c.situacao === 'atrasado' || c.ritmoPainel === 'atrasado').length;
  const taxaAtrasoAtual = abertas.length ? atrasadasAbertas / abertas.length : taxaAtrasoHist;
  const ajusteDesvioMemoria = memoriaResumo && memoriaResumo.semanasRegistradas > 0
    ? limitar((memoriaResumo.taxaDesvioHoras - 1) * 0.25, -0.05, 0.15)
    : 0;
  const taxaBaseDesvio = limitar(taxaAtrasoHist * 0.6 + taxaAtrasoAtual * 0.4 + ajusteDesvioMemoria, 0.05, 0.72);

  const razaoWip = wipMeta > 0 ? wipAtual / wipMeta : 1;
  const razaoExcedente = capacidadeTotal > 0 ? excedenteHoras / capacidadeTotal : 0;
  const pressaoWip = Math.max(0, razaoWip - 1) * 0.45;
  const pressaoExcedente = razaoExcedente * 0.85 + Math.min(0.25, excedenteCards * 0.04);
  const fatorPressao = arred1(limitar(0.85 + pressaoWip + pressaoExcedente, 0.8, 2.1));

  const matrizDia = montarMatrizTransicao(taxaBaseDesvio, fatorPressao);
  const matrizSemana = elevarMatriz(matrizDia, 5);
  const linhaInicio = matrizSemana[0]!;
  const linhaRisco = matrizSemana[1]!;

  const probNoPrazoPct = Math.round(linhaInicio[0]! * 100);
  const probEstouroPct = Math.round(linhaInicio[3]! * 100);
  const probAtrasoPct = Math.round(limitar((linhaInicio[2]! + linhaInicio[3]!) * 100, 5, 95));

  const transicaoAndamentoParaAtrasoPct = probAtrasoPct;
  const matrizExcedente = elevarMatriz(montarMatrizTransicao(taxaBaseDesvio, fatorPressao * 1.32), 5);
  const transicaoExcedenteParaAtrasoPct = Math.round(limitar((matrizExcedente[0]![2]! + matrizExcedente[0]![3]!) * 100, 10, 96));
  const transicaoRiscoParaBloqueioPct = Math.round(limitar((linhaRisco[2]! + linhaRisco[3]!) * 100, 10, 96));

  const pesosTipo: Record<'sistema' | 'ajustes' | 'suporte', { label: string; fator: number }> = {
    sistema: { label: 'Sistema', fator: 1.18 },
    ajustes: { label: 'Ajustes', fator: 0.96 },
    suporte: { label: 'Suporte', fator: 0.78 },
  };

  const porTipo: RiscoTipoMarkov[] = (['sistema', 'ajustes', 'suporte'] as const).map((tipo) =>
  {
    const doTipo = abertas.filter((c) => classificarDemanda(c) === tipo);
    const atrasoTipo = doTipo.length
      ? doTipo.filter((c) => c.situacao === 'atrasado' || c.ritmoPainel === 'atrasado' || (c.motivosRisco?.length ?? 0) > 0).length / doTipo.length
      : taxaBaseDesvio;
    const mTipo = elevarMatriz(
      montarMatrizTransicao(taxaBaseDesvio * 0.5 + atrasoTipo * 0.5, fatorPressao * pesosTipo[tipo].fator),
      5,
    );
    const prob = Math.round(limitar((mTipo[0]![2]! + mTipo[0]![3]!) * 100, 5, 95));
    return {
      tipo,
      label: pesosTipo[tipo].label,
      probAtrasoPct: prob,
      quantidade: doTipo.length,
    };
  });

  const porModulo: RiscoModuloMarkov[] = Object.entries(memoriaResumo?.modulosRecorrentes ?? {})
    .filter(([, dadosMod]) => dadosMod.total >= 2)
    .map(([modulo, dadosMod]) =>
    {
      const mMod = elevarMatriz(
        montarMatrizTransicao(taxaBaseDesvio * 0.45 + dadosMod.taxaAtraso * 0.55, fatorPressao),
        5,
      );
      return {
        modulo,
        probAtrasoPct: Math.round(limitar((mMod[0]![2]! + mMod[0]![3]!) * 100, 8, 95)),
        ocorrencias: dadosMod.total,
      };
    })
    .sort((a, b) => b.probAtrasoPct - a.probAtrasoPct || b.ocorrencias - a.ocorrencias)
    .slice(0, 4);

  const ordenados = [...porTipo].sort((a, b) => b.probAtrasoPct - a.probAtrasoPct);
  const tipoMaiorRisco = ordenados[0]?.label ?? 'Sistema';

  const trechoExcedente = excedenteCards > 0
    ? `com ${excedenteCards} ${excedenteCards === 1 ? 'tarefa fora do plano' : 'tarefas fora do plano'}`
    : 'sem tarefas fora do plano';
  const explicacao = `Pelo histórico acumulado e ${trechoExcedente}, uma tarefa em andamento tem ${transicaoAndamentoParaAtrasoPct}% de chance de atrasar e um excedente tem ${transicaoExcedenteParaAtrasoPct}%. ${tipoMaiorRisco} concentra o maior risco (${ordenados[0]?.probAtrasoPct ?? probAtrasoPct}%).`;

  return {
    probNoPrazoPct,
    probAtrasoPct,
    probEstouroPct,
    transicaoRiscoDiarioPct: Math.round(matrizDia[0]![1]! * 100),
    transicaoAtrasoDiarioPct: Math.round(matrizDia[1]![2]! * 100),
    transicaoAndamentoParaAtrasoPct,
    transicaoExcedenteParaAtrasoPct,
    transicaoRiscoParaBloqueioPct,
    fatorPressao,
    porTipo,
    porModulo,
    tipoMaiorRisco,
    explicacao,
  };
}

export function estimarRiscoMarkovCard(
  card: CardSnapshot,
  opcoes: {
    markovProjeto: ResultadoMarkov;
    ehExcedente: boolean;
    prazoApertado: boolean;
    precisaFatiar: boolean;
    dependenciaAberta?: boolean;
    responsavelNome?: string;
    diasFolgaPrazo?: number | undefined;
    memoriaResumo?: ResumoMemoriaAcumulada;
    excedentesSemana?: number;
  },
): RiscoMarkovCard
{
  const tipo = classificarDemanda(card);
  const baseTipo = opcoes.markovProjeto.porTipo.find((t) => t.tipo === tipo)?.probAtrasoPct ?? opcoes.markovProjeto.probAtrasoPct;

  let prob = baseTipo;
  const sinais: string[] = [];

  if (card.situacao === 'atrasado' || card.ritmoPainel === 'atrasado')
  {
    prob += 24;
    sinais.push('já está em atraso');
  }
  else if (card.ritmoPainel === 'em_risco' || card.etapaAtualStatus === 'parada_na_fila')
  {
    prob += 14;
    sinais.push('está parada ou em risco');
  }

  if (opcoes.dependenciaAberta)
  {
    prob += 16;
    sinais.push('dependência aberta');
  }

  if (opcoes.prazoApertado)
  {
    prob += 15;
    sinais.push('prazo antes da previsão');
  }
  else if (opcoes.diasFolgaPrazo !== undefined && opcoes.diasFolgaPrazo <= 1)
  {
    prob += 10;
    sinais.push('folga curta de prazo');
  }
  else if (opcoes.diasFolgaPrazo !== undefined && opcoes.diasFolgaPrazo >= 5)
  {
    prob -= 6;
  }

  if (opcoes.precisaFatiar)
  {
    prob += 12;
    sinais.push('escopo grande para uma semana');
  }
  if (opcoes.ehExcedente)
  {
    prob += 12;
    sinais.push('entrou após o fechamento');
  }
  else if ((opcoes.excedentesSemana ?? 0) >= 3)
  {
    prob += 6;
    sinais.push('semana com muitos excedentes');
  }

  const modChave = (card.sistema ?? '').trim();
  const histModulo = modChave ? opcoes.memoriaResumo?.modulosRecorrentes[modChave] : undefined;
  if (histModulo && histModulo.total >= 2 && histModulo.taxaAtraso >= 0.4)
  {
    prob += 11;
    sinais.push(`módulo ${modChave} com recorrência de atraso`);
  }

  const respChave = (opcoes.responsavelNome ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9/._-]+/g, ' ')
    .trim();
  const histResp = respChave ? opcoes.memoriaResumo?.responsaveisHistorico[respChave] : undefined;
  if (histResp && histResp.total >= 3 && histResp.taxaAtraso >= 0.4)
  {
    prob += 8;
    sinais.push('histórico recente de atraso na fila do responsável');
  }

  if (horasDaDemanda(card) >= 16)
  {
    prob += 8;
    sinais.push('carga alta em horas');
  }

  const probAtrasoPct = Math.round(limitar(prob, 5, 96));
  const nivel: RiscoMarkovCard['nivel'] = probAtrasoPct >= 60 ? 'alto' : probAtrasoPct >= 35 ? 'medio' : 'baixo';

  const explicacao = sinais.length
    ? `Risco de atraso: ${probAtrasoPct}% (${sinais.slice(0, 3).join(', ')}).`
    : `Risco de atraso: ${probAtrasoPct}%, dentro da média histórica de ${tipo}.`;

  return { probAtrasoPct, nivel, sinais, explicacao };
}

function ultimoDiaMes(ano: number, mes: number): string
{
  const d = new Date(Date.UTC(ano, mes, 0, 12));
  return isoDe(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function montarMotorProbabilistico(opcoes: {
  semana: string;
  historico: LinhaHistorico[];
  cardsAbertos?: CardSnapshot[];
  memoria?: RegistroMemoriaSemana[];
  capacidadeTotal: number;
  numDevs: number;
  bufferPct: number;
  wipMax: number;
  wipAtualFila: number;
  excedenteHoras?: number;
  excedenteCards?: number;
  escopoOnda?: number;
  regimeRecesso: RegimeRecesso;
  incluirFeriadoRj: boolean;
}): ResultadoMotorProbabilistico
{
  const {
    semana,
    historico,
    cardsAbertos = [],
    memoria = [],
    capacidadeTotal,
    numDevs,
    bufferPct,
    wipMax,
    wipAtualFila,
    excedenteHoras = 0,
    excedenteCards = 0,
    escopoOnda = 10,
    regimeRecesso,
    incluirFeriadoRj,
  } = opcoes;

  const capTotal = arred1(capacidadeTotal);
  const margemSuporte = arred1(capTotal * (bufferPct / 100));
  const capacidadePlanejavel = arred1(capTotal - margemSuporte);
  const memoriaResumo = resumirMemoriaAcumulada(memoria);

  const { sistema, total, semanasReais } = amostrasVazaoSistema(historico, memoriaResumo.vazaoSemanalHistorica);
  const mediaSemanalSistema = sistema.reduce((s, n) => s + n, 0) / sistema.length;
  const mediaSemanalTotal = total.reduce((s, n) => s + n, 0) / total.length;
  const vazaoDiariaSistema = Math.round((mediaSemanalSistema / 5) * 100) / 100;
  const vazaoDiariaTotal = Math.round((mediaSemanalTotal / 5) * 100) / 100;

  const anoAtual = Number(semana.slice(0, 4)) || 2026;
  const mesAtual = Number(semana.slice(5, 7)) || 12;
  const proximaSegunda = somarDiasIso(semana, 7);
  const fimMesAtual = ultimoDiaMes(anoAtual, mesAtual);
  const inicioJanelaAtual = proximaSegunda <= fimMesAtual ? proximaSegunda : semana;

  const proxMes = mesAtual === 12 ? 1 : mesAtual + 1;
  const proxAno = mesAtual === 12 ? anoAtual + 1 : anoAtual;
  const inicioProxMes = isoDe(proxAno, proxMes, 1);
  const fimProxMes = ultimoDiaMes(proxAno, proxMes);

  const mesesCurto = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const labelAtual = `${mesesCurto[mesAtual - 1]}/${String(anoAtual).slice(2)}`;
  const labelProx = `${mesesCurto[proxMes - 1]}/${String(proxAno).slice(2)}`;

  const duRecesso = contarDiasUteis(inicioJanelaAtual, fimMesAtual, {
    incluirFeriadoRj,
    recessoInicio: `${anoAtual}-12-24`,
    recessoFim: `${anoAtual}-12-31`,
  });
  const duVesperas = contarDiasUteis(inicioJanelaAtual, fimMesAtual, {
    incluirFeriadoRj,
    diasExcluidos: [`${anoAtual}-12-24`, `${anoAtual}-12-31`],
  });
  const duNacional = contarDiasUteis(inicioJanelaAtual, fimMesAtual, { incluirFeriadoRj });
  const duProxRj = contarDiasUteis(inicioProxMes, fimProxMes, { incluirFeriadoRj: true });
  const duProxNac = contarDiasUteis(inicioProxMes, fimProxMes, { incluirFeriadoRj: false });

  const c1 = simularMonteCarlo(duRecesso, sistema, { fatorRitmo: 1, semente: 101, escopoAlvo: escopoOnda });
  const c2 = simularMonteCarlo(duVesperas, sistema, { fatorRitmo: 0.85, semente: 202, escopoAlvo: escopoOnda });
  const c3 = simularMonteCarlo(duNacional, sistema, { fatorRitmo: 0.9, semente: 303, escopoAlvo: escopoOnda });
  const c4 = simularMonteCarlo(duProxRj, sistema, { fatorRitmo: 1, semente: 404, escopoAlvo: escopoOnda });
  const c5 = simularMonteCarlo(duProxNac, sistema, { fatorRitmo: 1, semente: 505, escopoAlvo: escopoOnda });

  const cenarios: CenarioMonteCarlo[] = [
    {
      id: 'recesso_24_31',
      rotulo: `${labelAtual}: Recesso 24-31`,
      subtitulo: `${duRecesso} d.u.`,
      diasUteis: duRecesso,
      p90: c1.p90,
      p85: c1.p85,
      p50: c1.p50,
      p15: c1.p15,
      ativo: regimeRecesso === 'recesso_24_31',
    },
    {
      id: 'vesperas_24_31',
      rotulo: `${labelAtual}: Vésperas 24 e 31`,
      subtitulo: `${duVesperas} d.u., 85% ritmo`,
      diasUteis: duVesperas,
      p90: c2.p90,
      p85: c2.p85,
      p50: c2.p50,
      p15: c2.p15,
      ativo: regimeRecesso === 'vesperas_24_31',
    },
    {
      id: 'so_natal',
      rotulo: `${labelAtual}: Só feriado 25/12`,
      subtitulo: `${duNacional} d.u., 90% ritmo`,
      diasUteis: duNacional,
      p90: c3.p90,
      p85: c3.p85,
      p50: c3.p50,
      p15: c3.p15,
      ativo: regimeRecesso === 'so_natal',
    },
    {
      id: 'prox_rj',
      rotulo: `${labelProx}: Calendário RJ c/ 20/01`,
      subtitulo: `${duProxRj} d.u.`,
      diasUteis: duProxRj,
      p90: c4.p90,
      p85: c4.p85,
      p50: c4.p50,
      p15: c4.p15,
      ativo: incluirFeriadoRj,
    },
    {
      id: 'prox_nacional',
      rotulo: `${labelProx}: Calendário Nacional`,
      subtitulo: `${duProxNac} d.u.`,
      diasUteis: duProxNac,
      p90: c5.p90,
      p85: c5.p85,
      p50: c5.p50,
      p15: c5.p15,
      ativo: !incluirFeriadoRj,
    },
  ];

  const mapaChance: Record<RegimeRecesso, number> = {
    recesso_24_31: c1.chanceEscopoPct,
    vesperas_24_31: c2.chanceEscopoPct,
    so_natal: c3.chanceEscopoPct,
  };

  const cenarioAtivo = cenarios.find((c) => c.id === regimeRecesso) ?? cenarios[0]!;
  const chanceEscopoPct = mapaChance[regimeRecesso] ?? c1.chanceEscopoPct;
  const devs = Math.max(1, numDevs);
  const littleSistema = calcularLeiDeLittle(vazaoDiariaSistema, devs, wipMax, wipAtualFila);
  const littleTotal = calcularLeiDeLittle(vazaoDiariaTotal, devs, wipMax, wipAtualFila);
  const impactoWip = analisarImpactoWip(vazaoDiariaSistema, devs, wipMax, wipAtualFila);

  const markov = calcularMarkovAtraso({
    historico,
    cardsAbertos,
    wipAtual: wipAtualFila,
    wipMeta: devs * Math.max(1, wipMax),
    excedenteHoras,
    excedenteCards,
    capacidadeTotal: capTotal,
    memoriaResumo,
  });

  const cabeNoSeguro = escopoOnda <= cenarioAtivo.p85;
  const textoEscopo = cabeNoSeguro
    ? `O escopo de ${escopoOnda} itens cabe na faixa segura.`
    : `O escopo de ${escopoOnda} itens passa do teto seguro (${cenarioAtivo.p85}); a chance de fechar tudo é de ${chanceEscopoPct}%.`;
  const monteCarlo = `Em ${cenarioAtivo.diasUteis} dias úteis, há 90% de chance de entregar pelo menos ${cenarioAtivo.p90} itens, 85% de entregar ${cenarioAtivo.p85} e 50% de chegar a ${cenarioAtivo.p50}. ${textoEscopo}`;

  return {
    capacidadeTotal: capTotal,
    capacidadePlanejavel,
    margemSuporte,
    numDevs: devs,
    vazaoDiariaSistema,
    vazaoDiariaTotal,
    baseHistoricaSemanas: semanasReais,
    cenarios,
    cenarioAtivo,
    chanceEscopoPct,
    littleSistema,
    littleTotal,
    impactoWip,
    markov,
    explicacao: {
      monteCarlo,
      leiDeLittle: impactoWip.explicacao,
      cadeiaMarkov: markov.explicacao,
    },
    memoriaResumo,
  };
}

export const montarPrevisaoOndas = montarMotorProbabilistico;
