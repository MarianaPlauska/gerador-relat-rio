import type { LinhaHistorico } from '@supervisao/core';

export type RegimeRecesso = 'recesso_24_31' | 'vesperas_24_31' | 'so_natal';

export interface CenarioMonteCarlo
{
  id: string;
  rotulo: string;
  subtitulo: string;
  diasUteis: number;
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

export interface ResultadoPrevisaoOndas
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
  littleSistema: PontoLittle[];
  littleTotal: PontoLittle[];
}

const FERIADOS_FIXOS_BR = new Set([
  '01-01', // Confraternização Universal
  '04-21', // Tiradentes
  '05-01', // Dia do Trabalho
  '09-07', // Independência
  '10-12', // N. Sra. Aparecida
  '11-02', // Finados
  '11-15', // Proclamação da República
  '11-20', // Consciência Negra
  '12-25', // Natal
]);

const FERIADOS_RJ = new Set([
  '01-20', // São Sebastião (Rio de Janeiro)
  '04-23', // São Jorge (RJ)
]);

const pad2 = (n: number) => String(n).padStart(2, '0');
const isoDe = (ano: number, mes: number, dia: number) => `${ano}-${pad2(mes)}-${pad2(dia)}`;

function somarDiasIso(iso: string, dias: number): string
{
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return isoDe(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

// Algoritmo de Meeus/Jones/Butcher para Páscoa (Carnaval, Sexta-feira Santa e Corpus Christi)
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
    somarDiasIso(pascoa, -48), // Segunda de Carnaval
    somarDiasIso(pascoa, -47), // Terça de Carnaval
    somarDiasIso(pascoa, -2),  // Sexta-feira Santa
    somarDiasIso(pascoa, 60),  // Corpus Christi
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

// PRNG determinístico Mulberry32 para estabilidade visual entre re-renders
function criarRng(semente: number): () => number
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

export function simularMonteCarlo(
  diasUteis: number,
  vazaoSemanalAmostras: number[],
  opcoes: {
    iteracoes?: number;
    fatorRitmo?: number;
    semente?: number;
  } = {},
): { p85: number; p50: number; p15: number }
{
  if (diasUteis <= 0) return { p85: 0, p50: 0, p15: 0 };
  const amostras = vazaoSemanalAmostras.length ? vazaoSemanalAmostras : [2, 3, 4, 5, 6, 7];
  const iteracoes = opcoes.iteracoes ?? 10_000;
  const fator = opcoes.fatorRitmo ?? 1;
  const rand = criarRng(opcoes.semente ?? (20261208 + diasUteis * 97));
  const resultados = new Int32Array(iteracoes);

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
  }

  resultados.sort();
  return {
    p85: resultados[Math.floor(iteracoes * 0.15)] ?? 0,
    p50: resultados[Math.floor(iteracoes * 0.50)] ?? 0,
    p15: resultados[Math.floor(iteracoes * 0.85)] ?? 0,
  };
}

function amostrasVazaoSistema(historico: LinhaHistorico[]): { sistema: number[]; total: number[]; semanasReais: number }
{
  const saidasReais = historico
    .map((h) => h.saidas)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);

  if (saidasReais.length >= 3)
  {
    // Evoluções estruturais representam ~42% da fila total (descontando chamados rápidos de suporte)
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
    { wip: devs, rotulo: `WIP ${devs}`, subtitulo: '1/dev', destaque: 'normal' },
    { wip: metaWip, rotulo: `WIP ${metaWip}`, subtitulo: `Meta: ${wipMaxPorDev}/dev`, destaque: 'meta' },
    { wip: devs * 4, rotulo: `WIP ${devs * 4}`, subtitulo: '4/dev', destaque: 'normal' },
    { wip: 20, rotulo: 'WIP 20', subtitulo: 'Fila alta', destaque: 'normal' },
  ];

  const atual = Math.max(1, Math.round(wipAtualFila));
  const existente = candidatos.find((c) => c.wip === atual);
  if (existente && existente.destaque === 'normal')
  {
    existente.destaque = 'atual';
    existente.subtitulo = 'Fila aberta atual';
  }
  else if (!existente)
  {
    candidatos.push({ wip: atual, rotulo: `WIP ${atual}`, subtitulo: 'Fila aberta atual', destaque: 'atual' });
  }

  return candidatos
    .sort((a, b) => a.wip - b.wip)
    .map((c) => ({
      id: `wip-${c.wip}`,
      wip: c.wip,
      rotulo: c.rotulo,
      subtitulo: c.subtitulo,
      cicloDias: Math.round((c.wip / taxa) * 10) / 10,
      destaque: c.destaque,
    }));
}

function ultimoDiaMes(ano: number, mes: number): string
{
  const d = new Date(Date.UTC(ano, mes, 0, 12));
  return isoDe(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function montarPrevisaoOndas(opcoes: {
  semana: string;
  historico: LinhaHistorico[];
  capacidadeTotal: number;
  numDevs: number;
  bufferPct: number;
  wipMax: number;
  wipAtualFila: number;
  regimeRecesso: RegimeRecesso;
  incluirFeriadoRj: boolean;
}): ResultadoPrevisaoOndas
{
  const { semana, historico, capacidadeTotal, numDevs, bufferPct, wipMax, wipAtualFila, regimeRecesso, incluirFeriadoRj } = opcoes;
  const capTotal = Math.round(capacidadeTotal * 10) / 10;
  const margemSuporte = Math.round(capTotal * (bufferPct / 100) * 10) / 10;
  const capacidadePlanejavel = Math.round((capTotal - margemSuporte) * 10) / 10;

  const { sistema, total, semanasReais } = amostrasVazaoSistema(historico);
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

  const c1 = simularMonteCarlo(duRecesso, sistema, { fatorRitmo: 1, semente: 101 });
  const c2 = simularMonteCarlo(duVesperas, sistema, { fatorRitmo: 0.85, semente: 202 });
  const c3 = simularMonteCarlo(duNacional, sistema, { fatorRitmo: 0.9, semente: 303 });
  const c4 = simularMonteCarlo(duProxRj, sistema, { fatorRitmo: 1, semente: 404 });
  const c5 = simularMonteCarlo(duProxNac, sistema, { fatorRitmo: 1, semente: 505 });

  const cenarios: CenarioMonteCarlo[] = [
    {
      id: 'recesso_24_31',
      rotulo: `${labelAtual}: Recesso 24-31`,
      subtitulo: `${duRecesso} d.u.`,
      diasUteis: duRecesso,
      ...c1,
      ativo: regimeRecesso === 'recesso_24_31',
    },
    {
      id: 'vesperas_24_31',
      rotulo: `${labelAtual}: Vésperas 24 e 31`,
      subtitulo: `${duVesperas} d.u., 85% ritmo`,
      diasUteis: duVesperas,
      ...c2,
      ativo: regimeRecesso === 'vesperas_24_31',
    },
    {
      id: 'so_natal',
      rotulo: `${labelAtual}: Só feriado 25/12`,
      subtitulo: `${duNacional} d.u., 90% ritmo`,
      diasUteis: duNacional,
      ...c3,
      ativo: regimeRecesso === 'so_natal',
    },
    {
      id: 'prox_rj',
      rotulo: `${labelProx}: Calendário RJ c/ 20/01`,
      subtitulo: `${duProxRj} d.u.`,
      diasUteis: duProxRj,
      ...c4,
      ativo: incluirFeriadoRj,
    },
    {
      id: 'prox_nacional',
      rotulo: `${labelProx}: Calendário Nacional`,
      subtitulo: `${duProxNac} d.u.`,
      diasUteis: duProxNac,
      ...c5,
      ativo: !incluirFeriadoRj,
    },
  ];

  const cenarioAtivo = cenarios.find((c) => c.id === regimeRecesso) ?? cenarios[0]!;
  const littleSistema = calcularLeiDeLittle(vazaoDiariaSistema, numDevs, wipMax, wipAtualFila);
  const littleTotal = calcularLeiDeLittle(vazaoDiariaTotal, numDevs, wipMax, wipAtualFila);

  return {
    capacidadeTotal: capTotal,
    capacidadePlanejavel,
    margemSuporte,
    numDevs: Math.max(1, numDevs),
    vazaoDiariaSistema,
    vazaoDiariaTotal,
    baseHistoricaSemanas: semanasReais,
    cenarios,
    cenarioAtivo,
    littleSistema,
    littleTotal,
  };
}
