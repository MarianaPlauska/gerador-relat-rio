import { describe, expect, it } from 'vitest';
import { calcularCurvaFila, calcularPontoFila, PARAMETROS_FILA_PADRAO } from './filaPreemptiva.ts';

describe('filaPreemptiva', () =>
{
  it('curva não linear de 0 a 9 chamados por semana', () =>
  {
    const curva = calcularCurvaFila();
    expect(curva.map((p) => p.chamadosSemana)).toEqual([0, 2, 4, 6, 8, 9]);
    expect(curva.map((p) => p.tempoSistemaDiasUteis)).toEqual([2.5, 3.2, 4.3, 6.4, 12.6, 23.1]);
    expect(curva[5]!.rhoTotal).toBeCloseTo(0.939, 3);
    expect(curva.map((p) => p.perdaContextoHorasSemana)).toEqual([0, 0.9, 1.8, 2.7, 3.6, 4.1]);
    expect(curva.filter((p) => p.pontoInflexao).map((p) => p.chamadosSemana)).toEqual([6, 8, 9]);
    expect(curva.some((p) => p.instavel)).toBe(false);
  });

  it('sinaliza regime instável quando a ocupação chega a 99%', () =>
  {
    const p = calcularPontoFila(12, PARAMETROS_FILA_PADRAO);
    expect(p.instavel).toBe(true);
    expect(p.tempoSistemaDiasUteis).toBe(Number.POSITIVE_INFINITY);
  });
});
