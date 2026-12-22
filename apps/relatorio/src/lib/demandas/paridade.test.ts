import { describe, expect, it } from 'vitest';
import type { CardSnapshot, Snapshot } from '@supervisao/core';
import { contagensDoLog, type MudancaStatus } from '../inteligencia/transicoesReais.ts';
import { comentarDemanda, criarDemanda, garantirNativas, type DadosOrbis } from './crudDemandas.ts';

const card = (codigo: string, extra: Partial<CardSnapshot> = {}): CardSnapshot => ({ codigo, responsaveis: [], origens: ['card'], ...extra });
const foto = (data: string, cards: CardSnapshot[]): Snapshot => ({ data, pasta: 'DEV', totais: {}, cards });
const dados = (fotos: Snapshot[]) => ({ prefixo: 'DEV', registros: [], pessoas: [], fotos }) as unknown as DadosOrbis;

describe('cards do Orbis convivendo com o AVANT', () =>
{
  it('importar uma foto nova devolve o card ORB na última versão e não mexe de novo', () =>
  {
    const d = dados([foto('2026-12-15', [card('DEV-010')])]);
    criarDemanda(d, { titulo: 'Exportar CSV', etapaAtual: 'Testes' }, 'Mariana', '2026-12-15T10:00');
    d.fotos = [...d.fotos, foto('2026-12-22', [card('DEV-010'), card('DEV-011')])];
    expect(garantirNativas(d)).toBe(true);
    expect(d.fotos[1]!.cards.map((c) => [c.codigo, c.etapaAtual])).toEqual([['DEV-010', undefined], ['DEV-011', undefined], ['ORB-001', 'Testes']]);
    expect(garantirNativas(d)).toBe(false);
  });

  it('dados sem cards nativos não mudam', () =>
  {
    const d = dados([foto('2026-12-15', [card('DEV-010')])]);
    expect(garantirNativas(d)).toBe(false);
  });

  it('nota de retrabalho marca o card como reaberto e nota comum não', () =>
  {
    const d = dados([foto('2026-12-15', [card('DEV-010'), card('DEV-011')])]);
    comentarDemanda(d, 'DEV-010', 'PR voltou', 'Mariana', '2026-12-22T09:00', true, 'DEV');
    comentarDemanda(d, 'DEV-011', 'Ok', 'Mariana', '2026-12-22T09:00');
    expect(d.fotos[0]!.cards.map((c) => !!c.reaberto)).toEqual([true, false]);
    expect(d.demandasExtras?.['DEV-010']?.notas).toEqual([{ texto: 'PR voltou', em: '2026-12-22T09:00', por: 'Mariana', retrabalho: true }]);
  });
});

describe('Markov com o log real', () =>
{
  const estado = (s: string) => ({ Novo: 0, Planejado: 1, 'Em andamento': 2, Aguardando: 3, Resolvido: 4, Cancelado: 5 }[s] ?? 0);
  const ciclo = (codigo: string): MudancaStatus[] => [
    { codigo, campo: 'status', para: 'Novo', em: '2026-12-01T09:00' },
    { codigo, campo: 'status', para: 'Planejado', em: '2026-12-03T09:00' },
    { codigo, campo: 'status', para: 'Em andamento', em: '2026-12-04T09:00' },
    { codigo, campo: 'status', para: 'Aguardando', em: '2026-12-06T09:00' },
    { codigo, campo: 'status', para: 'Resolvido', em: '2026-12-07T09:00' },
  ];

  it('abaixo de 30 mudanças fica com a referência', () =>
  {
    expect(contagensDoLog(ciclo('A'), estado, '2026-12-22')).toBeUndefined();
  });

  it('conta permanência por dia e uma saída por mudança', () =>
  {
    const log = Array.from({ length: 6 }, (_, i) => ciclo(`C${i}`)).flat();
    expect(contagensDoLog(log, estado, '2026-12-22')).toEqual([
      [6, 6, 0, 0, 0, 0],
      [0, 0, 6, 0, 0, 0],
      [0, 0, 6, 6, 0, 0],
      [0, 0, 0, 0, 6, 0],
    ]);
  });
});
