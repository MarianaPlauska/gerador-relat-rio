import { describe, expect, it } from 'vitest';
import { dataDePartida, periodoDoDossie, periodosSugeridos, rotuloDoPeriodo } from './periodoDossie.ts';

describe('periodoDoDossie', () =>
{
  it('mantém as janelas do fechamento de dezembro com base em 10/12', () =>
  {
    const p = periodoDoDossie({ dataReferencia: '2026-12-10' });
    expect([p.janelas.DEZ.inicio, p.janelas.DEZ.fim]).toEqual(['2026-12-14', '2026-12-23']);
    expect([p.janelas.VIRADA.inicio, p.janelas.VIRADA.fim]).toEqual(['2026-12-28', '2027-01-08']);
    expect(p.janelas.Q1.fim).toBe('2027-03-31');
    expect(p.selo).toBe('DEZ/26');
  });

  it('depois do dia 23 nenhuma janela começa antes da data de partida', () =>
  {
    const p = periodoDoDossie({ dataReferencia: '2026-12-30', parametros: { periodoFim: '2027-03-31' } });
    expect([p.janelas.DEZ.inicio, p.janelas.DEZ.fim]).toEqual(['2026-12-30', '2026-12-31']);
    expect(p.janelas.VIRADA.inicio).toBe('2027-01-01');
    expect(p.limite).toBe('2027-03-31');
  });

  it('usa os meses do período fora de dezembro', () =>
  {
    const p = periodoDoDossie({ dataReferencia: '2027-01-01', parametros: { periodoFim: '2027-03-31' } });
    expect([p.atual, p.seguinte]).toEqual(['janeiro', 'fevereiro']);
    expect([p.janelas.VIRADA.inicio, p.janelas.MEIO_JAN.fim, p.janelas.Q1.fim]).toEqual(['2027-02-01', '2027-02-28', '2027-03-31']);
  });

  it('sugere a virada do ano em dezembro e também em janeiro', () =>
  {
    expect(periodosSugeridos('2026-12-30')[0]).toMatchObject({ de: '2026-12', ate: '2027-03' });
    expect(periodosSugeridos('2027-01-15')[0]).toMatchObject({ de: '2026-12', ate: '2027-03' });
    expect(periodosSugeridos('2026-12-30').at(-1)).toMatchObject({ rotulo: '1º trimestre de 2027', de: '2027-01', ate: '2027-03' });
  });

  it('parte de hoje só quando hoje está dentro do período', () =>
  {
    expect(dataDePartida('2026-12', '2027-03', '2026-12-30')).toBe('2026-12-30');
    expect(dataDePartida('2027-01', '2027-03', '2026-12-30')).toBe('2027-01-01');
    expect(rotuloDoPeriodo('2026-12', '2027-03')).toBe('Dez/26 a Mar/27');
  });
});
