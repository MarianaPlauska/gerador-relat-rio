export interface ParametrosFilaPreemptiva
{
  horasSemana: number;
  horasPorDiaUtil: number;
  evolucoesSemana: number;
  duracaoSistemaHoras: number;
  cv2Sistema: number;
  duracaoSuporteHoras: number;
  cv2Suporte: number;
  penalidadeContextoHoras: number;
  limiarInflexao: number;
}

export const PARAMETROS_FILA_PADRAO: ParametrosFilaPreemptiva = {
  horasSemana: 40,
  horasPorDiaUtil: 8,
  evolucoesSemana: 2,
  duracaoSistemaHoras: 10,
  cv2Sistema: 1,
  duracaoSuporteHoras: 1.5,
  cv2Suporte: 1.2,
  penalidadeContextoHoras: 0.45,
  limiarInflexao: 6,
};

export interface PontoFilaPreemptiva
{
  chamadosSemana: number;
  rhoSuporte: number;
  rhoTotal: number;
  tempoSistemaHoras: number;
  tempoSistemaDiasUteis: number;
  perdaContextoHorasSemana: number;
  pontoInflexao: boolean;
  instavel: boolean;
}

export const CHAMADOS_PADRAO = [0, 2, 4, 6, 8, 9];

const arred1 = (n: number) => Math.round(n * 10) / 10;
const arred3 = (n: number) => Math.round(n * 1000) / 1000;

// M/G/1 de duas classes, preemptive-resume: E[T2] = E[S2]/(1-r1) + (l1 E[S1e^2] + l2 E[S2^2]) / (2 (1-r1)(1-r1-r2)).
export function calcularPontoFila(chamadosSemana: number, p: ParametrosFilaPreemptiva = PARAMETROS_FILA_PADRAO): PontoFilaPreemptiva
{
  // A penalidade de contexto soma um valor fixo: E[S1e^2] = Var(S1) + (E[S1] + delta)^2.
  const s1 = p.duracaoSuporteHoras + p.penalidadeContextoHoras;
  const s1Quad = p.cv2Suporte * p.duracaoSuporteHoras ** 2 + s1 ** 2;
  const s2 = p.duracaoSistemaHoras;
  const s2Quad = (1 + p.cv2Sistema) * s2 ** 2;
  const lambda1 = chamadosSemana / p.horasSemana;
  const lambda2 = p.evolucoesSemana / p.horasSemana;
  const rho1 = lambda1 * s1;
  const rho2 = lambda2 * s2;
  const rhoTotal = rho1 + rho2;
  const instavel = rhoTotal >= 0.99;

  const tempo = instavel
    ? Number.POSITIVE_INFINITY
    : s2 / (1 - rho1) + (lambda1 * s1Quad + lambda2 * s2Quad) / (2 * (1 - rho1) * (1 - rhoTotal));

  return {
    chamadosSemana,
    rhoSuporte: arred3(rho1),
    rhoTotal: arred3(rhoTotal),
    tempoSistemaHoras: instavel ? tempo : arred1(tempo),
    tempoSistemaDiasUteis: instavel ? tempo : arred1(tempo / p.horasPorDiaUtil),
    perdaContextoHorasSemana: arred1(chamadosSemana * p.penalidadeContextoHoras),
    pontoInflexao: chamadosSemana >= p.limiarInflexao,
    instavel,
  };
}

export function calcularCurvaFila(
  chamados: number[] = CHAMADOS_PADRAO,
  p: ParametrosFilaPreemptiva = PARAMETROS_FILA_PADRAO,
): PontoFilaPreemptiva[]
{
  return chamados.map((c) => calcularPontoFila(c, p));
}
