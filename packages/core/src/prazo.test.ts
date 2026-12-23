import { describe, expect, it } from 'vitest';
import { prazoDaFoto } from './prazo';
import { lerSinaisDaDescricao } from './leitor/descricao';
import type { CardSnapshot } from './tipos';

const card = (codigo: string, extra: Partial<CardSnapshot>): CardSnapshot => ({ codigo, responsaveis: [], origens: ['demandas'], ...extra });
const auto = { itensCronograma: 129, ritmoAtrasadas: 0, foraDoPrazo: 0, dentroDoPrazoPct: 100 };

describe('prazo da foto', () =>
{
  it('usa o percentual lido no painel', () =>
  {
    expect(prazoDaFoto({ data: '2026-12-22', cards: [], totais: { dentroDoPrazoPct: 70 } })).toEqual({ pct: 70, vencidas: 0 });
  });

  it('fica sem base quando nenhuma demanda tem prazo', () =>
  {
    expect(prazoDaFoto({ data: '2026-12-22', cards: [card('DEV-1', { statusCard: 'Novo' })], totais: auto })).toEqual({ vencidas: 0 });
  });

  it('conta as entregas do mês e as abertas vencidas', () =>
  {
    const cards = [
      card('DEV-1', { statusCard: 'Resolvido', previsao: '2026-12-10', concluidoEm: '2026-12-10' }),
      card('DEV-2', { statusCard: 'Resolvido', previsao: '2026-12-10', concluidoEm: '2026-12-11' }),
      card('DEV-3', { statusCard: 'Resolvido', previsao: '2026-11-10', concluidoEm: '2026-11-10' }),
      card('DEV-4', { statusCard: 'Novo', previsao: '2026-12-21' }),
      card('DEV-5', { statusCard: 'Novo', previsao: '2026-12-22' }),
    ];
    expect(prazoDaFoto({ data: '2026-12-22', cards, totais: auto })).toEqual({ pct: 33, vencidas: 1 });
  });
});

describe('prazo escrito na descrição', () =>
{
  it('ignora a data da triagem e datas citadas no relato', () =>
  {
    expect(lerSinaisDaDescricao('Triagem (Fulano, 22/12/2026 13:51): corrigir').prazo).toBeUndefined();
    expect(lerSinaisDaDescricao('excluir o agendamento dia 11/11/2026').prazo).toBeUndefined();
  });

  it('lê o prazo declarado mesmo com triagem depois', () =>
  {
    expect(lerSinaisDaDescricao('Prazo de 16/10/26 é premissa. Triagem (Fulano, 22/12/2026 13:51): ok').prazo).toBe('2026-10-16');
  });
});
