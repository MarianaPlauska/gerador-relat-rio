import { describe, expect, it } from 'vitest';
import type { CardSnapshot, Snapshot } from '@supervisao/core';
import type { Dados } from '../armazenamento.ts';
import type { DadosOrbis } from '../demandas/crudDemandas.ts';
import { concluidaNaSemana, concluirDemanda, desfazerMudanca, foraDaSemana, moverParaSemana, reabrirDemanda, tirarDaSemana, voltarParaSemana } from './checklistSemana.ts';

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

  it('volta para a semana quem foi tirado ou movido e larga o prazo da outra semana', () =>
  {
    const dados = base();
    tirarDaSemana(dados, S1, ['DEV-1'], EM);
    moverParaSemana(dados, S1, S2, ['DEV-2'], EM);
    voltarParaSemana(dados, S1, ['DEV-2']);
    expect([fora(dados, S1, 'DEV-1'), fora(dados, S1, 'DEV-2')]).toEqual([true, false]);
    expect(dados.governancaSemanal?.[S1]?.prazoAssumido).toEqual({});
  });
});

describe('concluir pelo checklist', () =>
{
  const card = (codigo: string, extra: Partial<CardSnapshot> = {}): CardSnapshot => ({ codigo, responsaveis: ['p1'], origens: [], statusCard: 'Novo', situacao: 'atrasado', ...extra });
  const foto = (data: string, pasta = 'DEV') => ({ data, pasta, cards: [card('DEV-1'), card('DEV-2')] }) as unknown as Snapshot;
  const montar = () => ({ prefixo: 'DEV', governancaSemanal: {}, fotos: [foto('2026-12-28'), foto('2026-12-30'), foto('2026-12-30', 'KITU')] }) as unknown as DadosOrbis;
  const status = (dados: Dados) => dados.fotos.map((f) => f.cards[0]!.statusCard);

  it('conclui o card na foto da semana e nas mais novas do projeto, com registro da mudança', () =>
  {
    const dados = montar();
    concluirDemanda(dados, S1, dados.fotos[0]!, 'DEV-1', 'Mariana', EM);
    expect(status(dados)).toEqual(['Concluído', 'Concluído', 'Novo']);
    expect(dados.fotos[0]!.cards[0]!.concluidoEm).toBe('2026-12-30');
    expect(dados.fotos[0]!.cards[1]!.statusCard).toBe('Novo');
    expect(dados.transicoes).toEqual([{ codigo: 'DEV-1', campo: 'status', de: 'Novo', para: 'Concluído', em: EM, por: 'Mariana' }]);
    expect(concluidaNaSemana(dados.governancaSemanal![S1]!, dados.fotos[0]!.cards[0]!, S1)).toBe(true);
    expect(concluidaNaSemana({}, dados.fotos[0]!.cards[0]!, S2)).toBe(false);
  });

  it('desfazer devolve o card exatamente como estava', () =>
  {
    const dados = montar();
    const desfazer = concluirDemanda(dados, S1, dados.fotos[0]!, 'DEV-1', 'Mariana', EM);
    desfazer();
    expect(dados).toEqual({ ...montar(), transicoes: [], governancaSemanal: { [S1]: { checklistFeito: {} } } });
  });

  it('reabre com o status que tinha antes', () =>
  {
    const dados = montar();
    concluirDemanda(dados, S1, dados.fotos[0]!, 'DEV-1', 'Mariana', EM);
    reabrirDemanda(dados, S1, dados.fotos[0]!, 'DEV-1', 'Mariana', EM);
    expect(status(dados)).toEqual(['Novo', 'Novo', 'Novo']);
    expect(dados.fotos[0]!.cards[0]!.concluidoEm).toBeUndefined();
    expect(dados.governancaSemanal?.[S1]?.checklistFeito).toEqual({});
  });
});
