import { describe, expect, it } from 'vitest';
import type { SlotDiario } from '../armazenamento.ts';
import {
  celula,
  chanceDeFecharTravados,
  colunaDia,
  diasDaMatriz,
  diasSemFazer,
  perdaDeTroca,
  redistribuirExcedente,
  resumoMatriz,
} from './matrizSemana.ts';

const SEG = '2026-12-14';
const dias = diasDaMatriz(SEG, false);
const douglas = { id: 'douglas', nome: 'Douglas Cerqueira', capacidadeHorasSemana: 30 };

let n = 0;
function slot(campos: Partial<SlotDiario> & { dia: string }): SlotDiario
{
  n++;
  return {
    id: `s${n}`,
    codigo: `DEV-${100 + n}`,
    pessoa: 'douglas',
    origem: 'autoincluido',
    estadoDia: 'acao_do_dia',
    atualizadoEm: '2026-12-14T08:00',
    ...campos,
  };
}

describe('perda de troca', () =>
{
  it('bate com a semana do documento para o Douglas', () =>
  {
    const segunda = Array.from({ length: 6 }, () => slot({ dia: SEG }));
    const c = celula(douglas, SEG, segunda);
    expect(c.planejavelH).toBeCloseTo(4.2);
    expect(c.perda).toBeCloseTo(0.48);
    expect(c.utilH).toBeCloseTo(2.184);
    expect(c.porCardH).toBeCloseTo(0.364);
    expect(c.estouro).toBe(true);
    expect(perdaDeTroca(4)).toBeCloseTo(0.24);
    expect(perdaDeTroca(3)).toBeCloseTo(0.12);
    expect(perdaDeTroca(2)).toBe(0);
    expect(perdaDeTroca(20)).toBe(0.6);
  });

  it('resume a coluna do dia', () =>
  {
    const coluna = colunaDia(SEG, [celula(douglas, SEG, Array.from({ length: 4 }, () => slot({ dia: SEG })))]);
    expect(coluna.cards).toBe(4);
    expect(coluna.perda).toBeCloseTo(0.24);
    expect(coluna.estouro).toBe(true);
  });
});

describe('dias sem fazer', () =>
{
  it('conta dias úteis desde o dia posto, pela data', () =>
  {
    expect(diasSemFazer(slot({ dia: SEG }), '2026-12-16')).toBe(2);
    expect(diasSemFazer(slot({ dia: '2026-12-18' }), '2026-12-21')).toBe(1);
    expect(diasSemFazer(slot({ dia: SEG }), SEG)).toBe(0);
    expect(diasSemFazer(slot({ dia: SEG, estadoDia: 'feita' }), '2026-12-16')).toBe(0);
    expect(diasSemFazer(slot({ dia: '2026-12-17', diaOriginal: SEG, estadoDia: 'prorrogada' }), '2026-12-16')).toBe(2);
  });
});

describe('resumo', () =>
{
  it('separa gestão e autoincluído e marca autoinclusão acima da metade', () =>
  {
    const slots = [
      slot({ dia: SEG, origem: 'gestao', estadoDia: 'feita' }),
      slot({ dia: SEG }),
      slot({ dia: SEG }),
      slot({ dia: SEG, estadoDia: 'cancelada' }),
    ];
    expect(resumoMatriz(slots, '2026-12-16')).toEqual({
      planejado: 3,
      feitos: 1,
      feitoPct: 1 / 3,
      semFazer: 2,
      gestao: 1,
      autoincluido: 2,
      autoincluidoAcimaDaMetade: true,
    });
  });
});

describe('redistribuir excedente', () =>
{
  it('move só o que não é travado, para dia com folga, dentro do prazo', () =>
  {
    const quinta = '2026-12-17';
    const slots = [
      slot({ dia: quinta, origem: 'gestao', codigo: 'DEV-406' }),
      slot({ dia: quinta, origem: 'gestao', codigo: 'DEV-343' }),
      slot({ dia: quinta, codigo: 'DEV-426' }),
    ];
    const movimentos = redistribuirExcedente(slots, [douglas], dias, '2026-12-16');
    expect(movimentos).toHaveLength(1);
    expect(movimentos[0]).toMatchObject({ codigo: 'DEV-426', de: quinta, para: '2026-12-18' });
    expect(movimentos[0]!.motivo).toContain('3 cards');
  });

  it('não move travado, não passa do prazo e não mexe em dia passado', () =>
  {
    const slots = [
      slot({ dia: SEG }), slot({ dia: SEG }), slot({ dia: SEG }),
      slot({ dia: '2026-12-16', origem: 'gestao' }), slot({ dia: '2026-12-16', origem: 'gestao' }), slot({ dia: '2026-12-16', origem: 'gestao' }),
      slot({ dia: '2026-12-16', codigo: 'DEV-PRAZO' }),
    ];
    const movimentos = redistribuirExcedente(slots, [douglas], dias, '2026-12-16', (c) => (c === 'DEV-PRAZO' ? '2026-12-16' : undefined));
    expect(movimentos).toEqual([]);
  });
});

describe('chance de fechar os travados', () =>
{
  it('usa a faixa estimada sem histórico e é reproduzível', () =>
  {
    const slots = [
      ...Array.from({ length: 9 }, () => slot({ dia: '2026-12-16', origem: 'gestao' })),
      ...Array.from({ length: 7 }, () => slot({ dia: '2026-12-16' })),
    ];
    const a = chanceDeFecharTravados(slots, dias, '2026-12-16');
    const b = chanceDeFecharTravados(slots, dias, '2026-12-16');
    expect(a).toEqual(b);
    expect(a.estimativa).toBe(true);
    expect(a.diasRestantes).toBe(3);
    expect(a.travadosAbertos).toBe(9);
    expect(a.chanceTravados).toBeGreaterThan(0.5);
    expect(a.chanceTravados).toBeLessThan(0.65);
    expect(a.chanceTodos).toBe(0);
    expect(a.p50).toBe(9);
  });

  it('usa o ritmo real quando há 2 dias com fechamento', () =>
  {
    const slots = [
      slot({ dia: SEG, estadoDia: 'feita', feitoEm: '2026-12-14T17:00' }),
      slot({ dia: SEG, estadoDia: 'feita', feitoEm: '2026-12-15T17:00' }),
      slot({ dia: '2026-12-16', origem: 'gestao' }),
    ];
    const chance = chanceDeFecharTravados(slots, dias, '2026-12-16');
    expect(chance.estimativa).toBe(false);
    expect(chance.ritmo).toEqual([1, 1]);
    expect(chance.chanceTravados).toBe(1);
  });
});
