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

export interface MatrizesCadeia
{
  Q: Matriz;
  R: Matriz;
}

export interface ComparativoFluxo
{
  atual: ResultadoCadeiaAbsorvente;
  controlado: ResultadoCadeiaAbsorvente;
  reducaoPct: number[];
  origemAtual: 'historico_diario' | 'referencia';
}

// Calibragem de referencia (passo de 1 dia util), usada enquanto nao ha log diario de transicoes.
export const MATRIZES_REFERENCIA_ATUAL: MatrizesCadeia = {
  Q: [
    [0.72, 0.18, 0.07, 0.02],
    [0.0, 0.84, 0.12, 0.03],
    [0.0, 0.02, 0.66, 0.11],
    [0.0, 0.05, 0.15, 0.77],
  ],
  R: [
    [0.005, 0.005],
    [0.005, 0.005],
    [0.205, 0.005],
    [0.015, 0.015],
  ],
};

// Fluxo controlado: no maximo 2 tarefas por pessoa e destrave ativo de bloqueios.
export const MATRIZES_REFERENCIA_CONTROLADO: MatrizesCadeia = {
  Q: [
    [0.55, 0.25, 0.17, 0.02],
    [0.0, 0.68, 0.29, 0.02],
    [0.0, 0.01, 0.65, 0.06],
    [0.0, 0.04, 0.3, 0.64],
  ],
  R: [
    [0.005, 0.005],
    [0.005, 0.005],
    [0.275, 0.005],
    [0.01, 0.01],
  ],
};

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

// contagens[i][j]: dias observados saindo do estado transiente i para o estado j
// (0..3 transientes, 4 Concluido, 5 Cancelado), incluindo a permanencia (i -> i).
export function calibrarPorTransicoes(contagens: number[][]): MatrizesCadeia
{
  const Q: Matriz = [];
  const R: Matriz = [];
  for (let i = 0; i < ESTADOS_TRANSIENTES.length; i++)
  {
    const linha = contagens[i] ?? [];
    const total = linha.reduce((s, v) => s + v, 0);
    if (total <= 0) throw new Error(`Sem transições observadas para ${ESTADOS_TRANSIENTES[i]}`);
    Q.push(linha.slice(0, 4).map((v) => v / total));
    R.push(linha.slice(4, 6).map((v) => v / total));
  }
  return { Q, R };
}

export function compararFluxos(
  opcoes: { transicoesDiarias?: number[][]; controlado?: MatrizesCadeia } = {},
): ComparativoFluxo
{
  const base = opcoes.transicoesDiarias ? calibrarPorTransicoes(opcoes.transicoesDiarias) : MATRIZES_REFERENCIA_ATUAL;
  const alvo = opcoes.controlado ?? MATRIZES_REFERENCIA_CONTROLADO;
  const atual = resolverCadeiaAbsorvente(base.Q, base.R);
  const controlado = resolverCadeiaAbsorvente(alvo.Q, alvo.R);
  return {
    atual,
    controlado,
    reducaoPct: atual.tempoEsperado.map((t, i) => (t > 0 ? arred2(((t - controlado.tempoEsperado[i]!) / t) * 100) : 0)),
    origemAtual: opcoes.transicoesDiarias ? 'historico_diario' : 'referencia',
  };
}
