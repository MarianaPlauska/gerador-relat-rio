import { describe, expect, it } from 'vitest';
import { compararFluxos, identidade, inverter, multiplicar, resolverCadeiaAbsorvente } from './markovAbsorvente.ts';

const perto = (a: number[][], b: number[][]) =>
  a.forEach((linha, i) => linha.forEach((v, j) => expect(v).toBeCloseTo(b[i]![j]!, 9)));

describe('markovAbsorvente', () =>
{
  it('inverte uma matriz 4x4 (A x A^-1 = I)', () =>
  {
    const A = [
      [4, 1, 0, 2],
      [1, 3, 1, 0],
      [0, 2, 5, 1],
      [1, 0, 1, 6],
    ];
    perto(multiplicar(A, inverter(A)), identidade(4));
    expect(() => inverter([[1, 2], [2, 4]])).toThrow();
  });

  it('confere N, t, desvio e B num caso com resposta conhecida', () =>
  {
    const r = resolverCadeiaAbsorvente([[0.5]], [[0.4, 0.1]]);
    expect(r.N[0]![0]).toBeCloseTo(2, 12);
    expect(r.tempoEsperado[0]).toBeCloseTo(2, 12);
    expect(r.desvioPadrao[0]).toBeCloseTo(Math.sqrt(2), 12);
    expect(r.B[0]![0]).toBeCloseTo(0.8, 12);
    expect(r.B[0]![1]).toBeCloseTo(0.2, 12);
  });

  it('fluxo controlado reduz o tempo até conclusão em todos os estados', () =>
  {
    const c = compararFluxos(
      { abertos: { novo: 17, planejado: 44, andamento: 4, aguardando: 4 }, saidasPorDia: 1.2, taxaCancelamento: 4 / 311 },
      { devs: 3, wipMaximoPorDev: 2, diasMaximoBloqueio: 3 },
    );
    for (const linha of [...c.atual.B, ...c.controlado.B]) expect(linha[0]! + linha[1]!).toBeCloseTo(1, 9);
    c.atual.tempoEsperado.forEach((t, i) => expect(c.controlado.tempoEsperado[i]!).toBeLessThan(t));
    expect(c.reducaoPct.every((p) => p > 0)).toBe(true);
    expect(c.atual.tempoEsperado[0]!).toBeGreaterThan(c.atual.tempoEsperado[2]!);
  });
});
