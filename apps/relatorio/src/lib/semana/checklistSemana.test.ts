import { describe, expect, it } from 'vitest';
import type { Dados } from '../armazenamento.ts';
import { desfazerMudanca, foraDaSemana, moverParaSemana, tirarDaSemana } from './checklistSemana.ts';

const S1 = '2026-12-28';
const S2 = '2027-01-04';
const S3 = '2027-01-11';
const EM = '2026-12-30T09:00:00';
const base = (governancaSemanal: Dados['governancaSemanal'] = {}) => ({ governancaSemanal }) as Dados;
const fora = (dados: Dados, semana: string, codigo: string) => foraDaSemana(dados.governancaSemanal?.[semana] ?? {}, codigo);

describe('checklist da semana', () =>
{
  it('tira só da semana escolhida e só os códigos pedidos', () =>
  {
    const dados = base();
    tirarDaSemana(dados, S1, ['DEV-1', 'DEV-2'], EM);
    expect([fora(dados, S1, 'DEV-1'), fora(dados, S1, 'DEV-2'), fora(dados, S1, 'DEV-3'), fora(dados, S2, 'DEV-1')]).toEqual([true, true, false, false]);
  });

  it('move pulando a semana do meio e põe o prazo na sexta do destino', () =>
  {
    const dados = base();
    moverParaSemana(dados, S1, S3, ['DEV-1'], EM);
    expect([S1, S2, S3].map((semana) => fora(dados, semana, 'DEV-1'))).toEqual([true, true, false]);
    expect(dados.governancaSemanal?.[S3]?.prazoAssumido?.['DEV-1']).toBe('2027-01-15');
  });

  it('traz de volta para a semana de onde o card tinha saído, sem contar adiamento', () =>
  {
    const dados = base();
    moverParaSemana(dados, S1, S2, ['DEV-1', 'DEV-2'], EM);
    moverParaSemana(dados, S2, S1, ['DEV-1'], EM);
    expect([fora(dados, S1, 'DEV-1'), fora(dados, S2, 'DEV-1'), fora(dados, S1, 'DEV-2')]).toEqual([false, true, true]);
    expect(dados.governancaSemanal?.[S2]?.acoesQuarta?.['DEV-1']).toBeUndefined();
  });

  it('desfaz sem perder o que foi marcado depois', () =>
  {
    const dados = base({ [S1]: { prazoAssumido: { 'DEV-1': '2026-12-31' } } });
    const copia = moverParaSemana(dados, S1, S2, ['DEV-1'], EM);
    dados.governancaSemanal![S1]!.checklistFeito = { 'DEV-9': EM };
    desfazerMudanca(dados, copia);
    expect([fora(dados, S1, 'DEV-1'), fora(dados, S2, 'DEV-1')]).toEqual([false, false]);
    expect(dados.governancaSemanal?.[S1]?.prazoAssumido).toEqual({ 'DEV-1': '2026-12-31' });
    expect(dados.governancaSemanal?.[S2]?.prazoAssumido).toEqual({});
    expect(dados.governancaSemanal?.[S1]?.checklistFeito).toEqual({ 'DEV-9': EM });
  });
});
