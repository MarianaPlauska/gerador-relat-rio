import { describe, expect, it } from 'vitest';
import { calibrarPorTransicoes, compararFluxos, identidade, inverter, multiplicar, resolverCadeiaAbsorvente } from './markovAbsorvente.ts';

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

  it('referência: cerca de 15,8 dias úteis a partir de Novo e 7,9 a partir de Em andamento', () =>
  {
    const c = compararFluxos();
    expect(c.origemAtual).toBe('referencia');
    expect(c.atual.tempoEsperado[0]!).toBeCloseTo(15.8, 1);
    expect(c.atual.tempoEsperado[2]!).toBeCloseTo(7.9, 1);
    for (const linha of [...c.atual.B, ...c.controlado.B]) expect(linha[0]! + linha[1]!).toBeCloseTo(1, 9);
    c.atual.tempoEsperado.forEach((t, i) => expect(c.controlado.tempoEsperado[i]!).toBeLessThan(t));
    expect(Math.min(...c.reducaoPct)).toBeGreaterThan(42);
    expect(Math.max(...c.reducaoPct)).toBeLessThan(50);
  });

  it('calibra pelo histórico diário de transições quando ele existe', () =>
  {
    const contagens = [
      [72, 18, 7, 2, 0.5, 0.5],
      [0, 84, 12, 3, 0.5, 0.5],
      [0, 2, 66, 11, 20.5, 0.5],
      [0, 5, 15, 77, 1.5, 1.5],
    ];
    const m = calibrarPorTransicoes(contagens);
    expect(m.Q[2]![2]).toBeCloseTo(0.66, 9);
    const c = compararFluxos({ transicoesDiarias: contagens });
    expect(c.origemAtual).toBe('historico_diario');
    expect(c.atual.tempoEsperado[0]!).toBeCloseTo(compararFluxos().atual.tempoEsperado[0]!, 9);
    expect(() => calibrarPorTransicoes([[0, 0, 0, 0, 0, 0]])).toThrow();
  });
});
