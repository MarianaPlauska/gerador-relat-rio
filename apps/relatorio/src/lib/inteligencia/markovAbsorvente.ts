export type Matriz = number[][];

export const ESTADOS_TRANSIENTES = ['Novo', 'Planejado', 'Em andamento', 'Aguardando'] as const;
export const ESTADOS_ABSORVENTES = ['Concluído', 'Cancelado'] as const;

export interface ResultadoCadeiaAbsorvente
{
  N: Matriz;
  tempoEsperado: number[];
  desvioPadrao: number[];
  B: Matriz;
}

export interface DistribuicaoFluxo
{
  abertos: { novo: number; planejado: number; andamento: number; aguardando: number };
  saidasPorDia: number;
  taxaCancelamento: number;
  taxaBloqueio?: number;
}

export interface OpcoesFluxoControlado
{
  devs: number;
  wipMaximoPorDev: number;
  diasMaximoBloqueio: number;
}

export interface ComparativoFluxo
{
  atual: ResultadoCadeiaAbsorvente;
  controlado: ResultadoCadeiaAbsorvente;
  reducaoPct: number[];
}

const arred2 = (n: number) => Math.round(n * 100) / 100;

export function identidade(n: number): Matriz
{
  return Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
}

export function multiplicar(a: Matriz, b: Matriz): Matriz
{
  return a.map((linha) => b[0]!.map((_, j) => linha.reduce((s, v, k) => s + v * b[k]![j]!, 0)));
}

// Gauss-Jordan com pivoteamento parcial.
export function inverter(m: Matriz): Matriz
{
  const n = m.length;
  const a = m.map((linha, i) => [...linha, ...identidade(n)[i]!]);
  for (let col = 0; col < n; col++)
  {
    let pivo = col;
    for (let i = col + 1; i < n; i++)
    {
      if (Math.abs(a[i]![col]!) > Math.abs(a[pivo]![col]!)) pivo = i;
    }
    if (Math.abs(a[pivo]![col]!) < 1e-12) throw new Error('Matriz singular');
    [a[col], a[pivo]] = [a[pivo]!, a[col]!];
    const div = a[col]![col]!;
    for (let j = 0; j < 2 * n; j++) a[col]![j]! /= div;
    for (let i = 0; i < n; i++)
    {
      if (i === col) continue;
      const fator = a[i]![col]!;
      for (let j = 0; j < 2 * n; j++) a[i]![j]! -= fator * a[col]![j]!;
    }
  }
  return a.map((linha) => linha.slice(n));
}

export function resolverCadeiaAbsorvente(Q: Matriz, R: Matriz): ResultadoCadeiaAbsorvente
{
  const n = Q.length;
  const I = identidade(n);
  const N = inverter(I.map((linha, i) => linha.map((v, j) => v - Q[i]![j]!)));
  const t = N.map((linha) => linha.reduce((s, v) => s + v, 0));
  const doisNmenosI = N.map((linha, i) => linha.map((v, j) => 2 * v - I[i]![j]!));
  const variancia = doisNmenosI.map((linha, i) => linha.reduce((s, v, j) => s + v * t[j]!, 0) - t[i]! ** 2);
  return {
    N,
    tempoEsperado: t,
    desvioPadrao: variancia.map((v) => Math.sqrt(Math.max(0, v))),
    B: multiplicar(N, R),
  };
}

// Passo diario: q_ii = 1 - 1/W_i, com W_i (permanencia) pela Lei de Little por estado.
export function montarMatrizesDoFluxo(
  permanenciaDias: { novo: number; planejado: number; andamento: number; aguardando: number },
  taxaCancelamento: number,
  taxaBloqueio: number,
): { Q: Matriz; R: Matriz }
{
  const c = Math.min(0.5, Math.max(0, taxaCancelamento));
  const b = Math.min(0.9, Math.max(0, taxaBloqueio));
  const sai = (w: number) => 1 / Math.max(1, w);
  const sN = sai(permanenciaDias.novo);
  const sP = sai(permanenciaDias.planejado);
  const sA = sai(permanenciaDias.andamento);
  const sG = sai(permanenciaDias.aguardando);

  const Q: Matriz = [
    [1 - sN, sN * (1 - c), 0, 0],
    [0, 1 - sP, sP * (1 - c), 0],
    [0, 0, 1 - sA, sA * b],
    [0, 0, sG * (1 - c), 1 - sG],
  ];
  const R: Matriz = [
    [0, sN * c],
    [0, sP * c],
    [sA * (1 - b), 0],
    [0, sG * c],
  ];
  return { Q, R };
}

function permanenciaPorLittle(
  abertos: DistribuicaoFluxo['abertos'],
  saidasPorDia: number,
  taxaBloqueio: number,
): { novo: number; planejado: number; andamento: number; aguardando: number }
{
  const lambda = Math.max(0.01, saidasPorDia);
  const b = Math.min(0.9, Math.max(0.01, taxaBloqueio));
  return {
    novo: abertos.novo / lambda,
    planejado: abertos.planejado / lambda,
    andamento: abertos.andamento / (lambda / (1 - b)),
    aguardando: abertos.aguardando / ((lambda * b) / (1 - b)),
  };
}

export function taxaBloqueioPadrao(abertos: DistribuicaoFluxo['abertos']): number
{
  const emCurso = abertos.andamento + abertos.aguardando;
  return emCurso > 0 ? Math.min(0.6, Math.max(0.05, abertos.aguardando / emCurso)) : 0.05;
}

export function calibrarFluxoAtual(d: DistribuicaoFluxo): ResultadoCadeiaAbsorvente
{
  const b = d.taxaBloqueio ?? taxaBloqueioPadrao(d.abertos);
  const { Q, R } = montarMatrizesDoFluxo(permanenciaPorLittle(d.abertos, d.saidasPorDia, b), d.taxaCancelamento, b);
  return resolverCadeiaAbsorvente(Q, R);
}

// Fluxo controlado: em curso limitado a devs x teto, fila comprometida no mesmo teto
// (o excedente volta ao backlog, fora do sistema) e bloqueio escalado apos N dias uteis.
export function calibrarFluxoControlado(d: DistribuicaoFluxo, o: OpcoesFluxoControlado): ResultadoCadeiaAbsorvente
{
  const b = d.taxaBloqueio ?? taxaBloqueioPadrao(d.abertos);
  const teto = Math.max(1, o.devs * o.wipMaximoPorDev);
  const emCurso = d.abertos.andamento + d.abertos.aguardando;
  const escala = emCurso > teto ? teto / emCurso : 1;
  const abertos = {
    novo: d.abertos.novo,
    planejado: Math.min(d.abertos.planejado, teto),
    andamento: d.abertos.andamento * escala,
    aguardando: d.abertos.aguardando * escala,
  };
  const permanencia = permanenciaPorLittle(abertos, d.saidasPorDia, b);
  permanencia.aguardando = Math.min(permanencia.aguardando, o.diasMaximoBloqueio);
  const { Q, R } = montarMatrizesDoFluxo(permanencia, d.taxaCancelamento, b);
  return resolverCadeiaAbsorvente(Q, R);
}

export function compararFluxos(d: DistribuicaoFluxo, o: OpcoesFluxoControlado): ComparativoFluxo
{
  const atual = calibrarFluxoAtual(d);
  const controlado = calibrarFluxoControlado(d, o);
  return {
    atual,
    controlado,
    reducaoPct: atual.tempoEsperado.map((t, i) => (t > 0 ? arred2(((t - controlado.tempoEsperado[i]!) / t) * 100) : 0)),
  };
}
