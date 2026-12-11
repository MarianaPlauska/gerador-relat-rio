import { describe, expect, it } from 'vitest';
import { auditarLeiDeLittle, type EntradaAuditoriaLittle } from './auditoriaLittle.ts';

const devKitu: EntradaAuditoriaLittle = {
  chegadasPorSemana: 11,
  saidasPorSemana: 6,
  encerrados: 311,
  cancelados: 4,
  wipPorJanela: [27, 32],
  idadesWipDias: [40, 30, 30, 5, 5, 5, 5, 5],
  p85IdadeHistoricaDias: 27,
  classesServico: [
    { nome: 'Suporte Kitu', p50Horas: 2.85, itensNaFila: 6 },
    { nome: 'Kitu Sistema', p50Horas: 21.98, itensNaFila: 26 },
  ],
  filaSegmentada: false,
};

describe('auditoriaLittle', () =>
{
  it('mede as 5 premissas na base DEV/KITU e bloqueia a previsão linear', () =>
  {
    const r = auditarLeiDeLittle(devKitu);
    const por = Object.fromEntries(r.premissas.map((p) => [p.id, p]));
    expect(por.P1!.medido).toBe(45.5);
    expect(por.P1!.atendida).toBe(false);
    expect(por.P2!.medido).toBe(1.3);
    expect(por.P2!.atendida).toBe(true);
    expect(por.P3!.medido).toBe(18.5);
    expect(por.P3!.atendida).toBe(false);
    expect(por.P4!.medido).toBe(37.5);
    expect(por.P4!.atendida).toBe(false);
    expect(por.P5!.atendida).toBe(false);
    expect(r.scoreEstabilidade).toBe(1);
    expect(r.bloquearPrevisaoLinear).toBe(true);
    expect(r.modelosAcionados).toContain('markov');
  });

  it('fluxo estável e segmentado libera a previsão linear', () =>
  {
    const r = auditarLeiDeLittle({
      ...devKitu,
      chegadasPorSemana: 6,
      wipPorJanela: [20, 21],
      idadesWipDias: [5, 6, 7, 8, 30],
      filaSegmentada: true,
    });
    expect(r.scoreEstabilidade).toBe(4);
    expect(r.bloquearPrevisaoLinear).toBe(false);
    expect(r.modelosAcionados).toEqual([]);
    expect(r.tempoCicloLittleDias).toBe(17.1);
  });
});
