import { describe, expect, it } from 'vitest';
import { dataDePartida, lerPeriodoEscrito, periodoDoDossie, periodosSugeridos, rotuloDoPeriodo } from './periodoDossie.ts';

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

describe('lerPeriodoEscrito', () =>
{
  const HOJE = '2026-12-30';
  const meses = (texto: string, hoje = HOJE) =>
  {
    const p = lerPeriodoEscrito(texto, hoje);
    return p && `${p.de} ${p.ate}`;
  };
  const dias = (texto: string, hoje = HOJE) =>
  {
    const p = lerPeriodoEscrito(texto, hoje);
    return p && `${p.inicio} ${p.fim}`;
  };

  it.each([
    ['dez a mar', '2026-12 2027-03'],
    ['Dezembro até março de 2027', '2026-12 2027-03'],
    ['Dez/26 a Mar/27', '2026-12 2027-03'],
    ['dez-mar', '2026-12 2027-03'],
    ['dez/26-03/27', '2026-12 2027-03'],
    ['12/2026 a 03/2027', '2026-12 2027-03'],
    ['12/26 a 3/27', '2026-12 2027-03'],
    ['dezembro de 2026 a março', '2026-12 2027-03'],
    ['janeiro a março', '2027-01 2027-03'],
    ['janeiro, fevereiro e março de 2027', '2027-01 2027-03'],
    ['janeiro', '2027-01 2027-01'],
    ['dezembro', '2026-12 2026-12'],
    ['fev 27', '2027-02 2027-02'],
    ['1º trimestre de 2027', '2027-01 2027-03'],
    ['1º trimestre de 2027 (atual)', '2027-01 2027-03'],
    ['primeiro tri', '2027-01 2027-03'],
    ['2º semestre 2027', '2027-07 2027-12'],
    ['Fechamento de dezembro ao 1º trimestre de 2027', '2026-12 2027-03'],
    ['este mês', '2026-12 2026-12'],
    ['próximo mês', '2027-01 2027-01'],
    ['de hoje a março', '2026-12 2027-03'],
    ['2027', '2027-01 2027-12'],
    ['jan a mar, em 2028', '2028-01 2028-03'],
  ])('lê "%s"', (texto, esperado) => expect(meses(texto)).toBe(esperado));

  it.each([
    ['15/01 a 28/02', '2027-01-15 2027-02-28'],
    ['15/12/2026 a 31/03/2027', '2026-12-15 2027-03-31'],
    ['2026-12-15 a 2027-01-20', '2026-12-15 2027-01-20'],
    ['15 de janeiro a 28 de fevereiro', '2027-01-15 2027-02-28'],
    ['15 jan, 28 fev', '2027-01-15 2027-02-28'],
    ['de hoje a março', '2026-12-30 2027-03-31'],
    ['dez a mar', '2026-12-01 2027-03-31'],
  ])('respeita os dias de "%s"', (texto, esperado) => expect(dias(texto)).toBe(esperado));

  it.each(['', 'semana', 'outro mais agora', '10 dias', '45/99', '31/02 a 15/03', 'mar/27 a dez/26', '202'])('não inventa período para "%s"', (texto) =>
    expect(lerPeriodoEscrito(texto, HOJE)).toBeUndefined());

  it('sem ano, usa o período mais próximo que ainda não terminou', () =>
  {
    expect(meses('dez a mar', '2027-01-15')).toBe('2026-12 2027-03');
    expect(meses('jan a dez')).toBe('2026-01 2026-12');
    expect(meses('out')).toBe('2027-10 2027-10');
  });

  it('volta igual quando lê o rótulo de cada sugestão', () =>
  {
    for (const s of periodosSugeridos(HOJE)) expect(meses(rotuloDoPeriodo(s.de, s.ate))).toBe(`${s.de} ${s.ate}`);
  });

  it('a conta respeita o dia de início escrito', () =>
  {
    expect(dataDePartida('2027-01', '2027-02', HOJE, '2027-01-15', '2027-02-28')).toBe('2027-01-15');
    expect(dataDePartida('2026-12', '2027-03', HOJE, '2026-12-01', '2027-03-31')).toBe(HOJE);
    expect(dataDePartida('2026-10', '2026-11', HOJE, '2026-10-05', '2026-11-20')).toBe('2026-11-01');
  });
});
