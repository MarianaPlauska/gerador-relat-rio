import { describe, expect, it } from 'vitest';
import {
  atualizarBetaBinomial,
  atualizarGammaPoisson,
  betaRegularizada,
  chanceAoMenos,
  compararEmpiricoBayesiano,
  diasUteisDaJanela,
  gammaRegularizada,
  simularPreditivaEntregas,
} from './bayesiano.ts';

describe('bayesiano', () =>
{
  it('funções especiais batem com valores de referência', () =>
  {
    expect(gammaRegularizada(1, 1)).toBeCloseTo(1 - Math.exp(-1), 10);
    expect(gammaRegularizada(5, 50)).toBeCloseTo(1, 10);
    expect(betaRegularizada(2, 3, 0.4)).toBeCloseTo(0.5248, 4);
    expect(betaRegularizada(1, 1, 0.3)).toBeCloseTo(0.3, 10);
  });

  it('Gamma-Poisson: Gamma(9, 2) com [4, 5, 3, 6, 4, 5] vira Gamma(36, 8)', () =>
  {
    const g = atualizarGammaPoisson(9, 2, [4, 5, 3, 6, 4, 5]);
    expect(g).toEqual({ alfa: 36, beta: 8, media: 4.5, ic90: [3.34, 5.8] });
  });

  it('preditiva em 8 dias úteis no calendário BR/RJ é determinística e mais prudente que o bootstrap', () =>
  {
    const dias = diasUteisDaJanela('2026-12-14', '2026-12-23', { regime: 'recesso_24_31' });
    expect(dias).toBe(8);
    expect(diasUteisDaJanela('2027-01-04', '2027-01-22')).toBe(14);

    const g = atualizarGammaPoisson(9, 2, [4, 5, 3, 6, 4, 5]);
    const a = simularPreditivaEntregas(g, dias);
    const b = simularPreditivaEntregas(g, dias);
    expect(a).toEqual(b);
    expect(a.p95).toBeLessThanOrEqual(a.p85);
    expect(a.p85).toBeLessThanOrEqual(a.p50);
    expect(a.p85).toBe(4);
    expect(chanceAoMenos(a, 0)).toBe(1);
    expect(chanceAoMenos(a, 6)).toBeGreaterThan(0.6);
    expect(chanceAoMenos(a, 6)).toBeLessThan(0.8);

    const c = compararEmpiricoBayesiano([4, 5, 3, 6, 4, 5], g, dias, 6);
    expect(c.p85Empirico).toBe(6);
    expect(c.bayesianoPct).toBeLessThan(c.empiricoPct);
  });

  it('Beta-Binomial: 15 retornos em 56 entregas', () =>
  {
    const r = atualizarBetaBinomial(2, 8, 15, 56, 0.99);
    expect([r.a, r.b]).toEqual([17, 49]);
    expect(r.taxaMedia).toBe(0.258);
    expect(r.ic90).toEqual([0.174, 0.35]);
    expect(r.qualidadeReal).toBe(0.742);
    expect(r.distanciaPontos).toBeCloseTo(24.76, 2);
  });
});
