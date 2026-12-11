export type IdPremissaLittle = 'P1' | 'P2' | 'P3' | 'P4' | 'P5';

export interface ClasseServicoFila
{
  nome: string;
  p50Horas: number;
  itensNaFila: number;
}

export interface EntradaAuditoriaLittle
{
  chegadasPorSemana: number;
  saidasPorSemana: number;
  encerrados: number;
  cancelados: number;
  wipPorJanela: number[];
  idadesWipDias: number[];
  p85IdadeHistoricaDias: number;
  classesServico: ClasseServicoFila[];
  filaSegmentada: boolean;
}

export interface PremissaLittle
{
  id: IdPremissaLittle;
  titulo: string;
  regra: string;
  medido: number;
  limiar: number;
  unidade: '%' | 'x';
  atendida: boolean;
  detalhe: string;
}

export interface ResultadoAuditoriaLittle
{
  premissas: PremissaLittle[];
  scoreEstabilidade: number;
  bloquearPrevisaoLinear: boolean;
  modelosAcionados: Array<'markov' | 'fila_preemptiva' | 'monte_carlo' | 'bayesiano'>;
  tempoCicloLittleDias: number;
}

export const LIMIARES_LITTLE = {
  desequilibrioFluxoPct: 15,
  canceladosPct: 5,
  variacaoWipPct: 10,
  wipAcimaP85Pct: 15,
  razaoMaximaP50Classes: 3,
  scoreMinimo: 4,
} as const;

const arred1 = (n: number) => Math.round(n * 10) / 10;
const fmt = (n: number) => arred1(n).toLocaleString('pt-BR');

export function auditarLeiDeLittle(e: EntradaAuditoriaLittle): ResultadoAuditoriaLittle
{
  const maiorFluxo = Math.max(e.chegadasPorSemana, e.saidasPorSemana);
  const desequilibrio = maiorFluxo > 0 ? (Math.abs(e.chegadasPorSemana - e.saidasPorSemana) / maiorFluxo) * 100 : 0;

  const canceladosPct = e.encerrados > 0 ? (e.cancelados / e.encerrados) * 100 : 0;

  const wipInicial = e.wipPorJanela[0] ?? 0;
  const wipFinal = e.wipPorJanela[e.wipPorJanela.length - 1] ?? wipInicial;
  const variacaoWip = wipInicial > 0 ? (Math.abs(wipFinal - wipInicial) / wipInicial) * 100 : 0;

  const acimaP85 = e.idadesWipDias.filter((d) => d > e.p85IdadeHistoricaDias).length;
  const acimaP85Pct = e.idadesWipDias.length ? (acimaP85 / e.idadesWipDias.length) * 100 : 0;

  const classesAtivas = e.classesServico.filter((c) => c.itensNaFila > 0 && c.p50Horas > 0);
  const p50s = classesAtivas.map((c) => c.p50Horas);
  const razaoP50 = p50s.length >= 2 ? Math.max(...p50s) / Math.min(...p50s) : 1;
  const misturaClasses = !e.filaSegmentada && razaoP50 > LIMIARES_LITTLE.razaoMaximaP50Classes;

  const premissas: PremissaLittle[] = [
    {
      id: 'P1',
      titulo: 'Chegada igual a saída',
      regra: `Desequilíbrio entre entradas e saídas de até ${LIMIARES_LITTLE.desequilibrioFluxoPct}%`,
      medido: arred1(desequilibrio),
      limiar: LIMIARES_LITTLE.desequilibrioFluxoPct,
      unidade: '%',
      atendida: desequilibrio <= LIMIARES_LITTLE.desequilibrioFluxoPct,
      detalhe: `${fmt(e.chegadasPorSemana)} entradas contra ${fmt(e.saidasPorSemana)} saídas por semana (${fmt(desequilibrio)}%).`,
    },
    {
      id: 'P2',
      titulo: 'Conservação dos itens',
      regra: `Cancelados abaixo de ${LIMIARES_LITTLE.canceladosPct}% dos encerrados`,
      medido: arred1(canceladosPct),
      limiar: LIMIARES_LITTLE.canceladosPct,
      unidade: '%',
      atendida: canceladosPct < LIMIARES_LITTLE.canceladosPct,
      detalhe: `${e.cancelados} cancelados em ${e.encerrados} encerrados (${fmt(canceladosPct)}%).`,
    },
    {
      id: 'P3',
      titulo: 'Volume em andamento estável',
      regra: `Variação entre janelas de até ${LIMIARES_LITTLE.variacaoWipPct}%`,
      medido: arred1(variacaoWip),
      limiar: LIMIARES_LITTLE.variacaoWipPct,
      unidade: '%',
      atendida: variacaoWip <= LIMIARES_LITTLE.variacaoWipPct,
      detalhe: `De ${wipInicial} para ${wipFinal} itens em andamento (${fmt(variacaoWip)}%).`,
    },
    {
      id: 'P4',
      titulo: 'Idade dos itens em andamento estável',
      regra: `Até ${LIMIARES_LITTLE.wipAcimaP85Pct}% dos itens acima da idade de referência`,
      medido: arred1(acimaP85Pct),
      limiar: LIMIARES_LITTLE.wipAcimaP85Pct,
      unidade: '%',
      atendida: acimaP85Pct <= LIMIARES_LITTLE.wipAcimaP85Pct,
      detalhe: `${acimaP85} de ${e.idadesWipDias.length} itens passam de ${fmt(e.p85IdadeHistoricaDias)} dias úteis (${fmt(acimaP85Pct)}%).`,
    },
    {
      id: 'P5',
      titulo: 'Unidades consistentes',
      regra: 'Classes de serviço com tempos muito diferentes medidas em filas separadas',
      medido: arred1(razaoP50),
      limiar: LIMIARES_LITTLE.razaoMaximaP50Classes,
      unidade: 'x',
      atendida: !misturaClasses,
      detalhe: misturaClasses
        ? `Mesma fila mistura ${classesAtivas.map((c) => `${c.nome} (mediana ${fmt(c.p50Horas)}h)`).join(' e ')}.`
        : 'Classes de serviço medidas separadamente.',
    },
  ];

  const scoreEstabilidade = premissas.filter((p) => p.atendida).length;
  const bloquearPrevisaoLinear = scoreEstabilidade < LIMIARES_LITTLE.scoreMinimo;
  const wipMedio = e.wipPorJanela.length ? e.wipPorJanela.reduce((s, v) => s + v, 0) / e.wipPorJanela.length : 0;
  const saidasPorDia = e.saidasPorSemana / 5;

  return {
    premissas,
    scoreEstabilidade,
    bloquearPrevisaoLinear,
    modelosAcionados: bloquearPrevisaoLinear ? ['markov', 'fila_preemptiva', 'monte_carlo', 'bayesiano'] : [],
    tempoCicloLittleDias: saidasPorDia > 0 ? arred1(wipMedio / saidasPorDia) : 0,
  };
}
