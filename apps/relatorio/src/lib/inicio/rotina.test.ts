import { describe, expect, it } from 'vitest';
import type { CardSnapshot, Snapshot } from '@supervisao/core';
import type { Dados } from '../armazenamento.ts';
import { cobrancas, diaDaRotina, planoDeSegunda, rotinaDoDia } from './rotina.ts';

const card = (codigo: string, extra: Partial<CardSnapshot> = {}): CardSnapshot => ({ codigo, responsaveis: [], origens: ['card'], ...extra });
const foto = (cards: CardSnapshot[]): Snapshot => ({ data: '2026-12-21', pasta: 'DEV', totais: {}, cards });
const dados = (cards: CardSnapshot[]) => ({
  prefixo: 'DEV',
  registros: [],
  relatorios: {},
  pessoas: [{ id: 'rodrigo', nome: 'Rodrigo Cinelli', capacidadeHorasSemana: 40 }, { id: 'ana', nome: 'Ana Souza', capacidadeHorasSemana: 30 }],
  fotos: [foto(cards)],
}) as unknown as Dados;

describe('rotina do dia', () =>
{
  it('reconhece segunda, quarta e sexta', () =>
  {
    expect(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-25'].map(diaDaRotina)).toEqual(['segunda', undefined, 'quarta', 'sexta']);
  });

  it('quarta cobra só quem tem item vencendo, vencido, em risco ou parado', () =>
  {
    const d = dados([
      card('DEV-1', { titulo: 'Login', responsavelEtapaAtual: 'rodrigo', vencimento: '2026-12-24' }),
      card('DEV-2', { titulo: 'Exportar', responsavelEtapaAtual: 'rodrigo', ritmoPainel: 'em_risco' }),
      card('DEV-3', { titulo: 'Tranquilo', responsavelEtapaAtual: 'ana', vencimento: '2027-01-30', ritmoPainel: 'no_ritmo' }),
      card('DEV-4', { titulo: 'Feito', responsavelEtapaAtual: 'ana', vencimento: '2026-12-01', situacao: 'concluido' }),
    ]);
    const saida = cobrancas(d, 'DEV', '2026-12-23');
    expect(saida).toHaveLength(1);
    expect(saida[0]).toMatchObject({ canal: 'teams', chave: 'rodrigo', titulo: 'Cobrança para Rodrigo Cinelli (2)', resumo: '2 itens' });
    expect(saida[0]!.texto).toBe('Oi, Rodrigo. Como estão estes itens?\n- DEV-1 Login: vence 24/12\n- DEV-2 Exportar: em risco no ritmo\nSe algo travou, me diz o que falta que eu ajudo a destravar.');
    expect(cobrancas(d, 'DEV', '2026-12-28')[0]!.resumo).toBe('2 itens, 1 vencido');
    expect(rotinaDoDia(d, 'DEV', '2026-12-22', '2026-12-21')).toEqual([]);
  });

  it('segunda monta o e-mail do plano por pessoa com os vencidos à parte e assinatura', () =>
  {
    const d = dados([
      card('DEV-1', { titulo: 'Login', responsavelEtapaAtual: 'rodrigo', vencimento: '2026-12-23' }),
      card('DEV-2', { titulo: 'Atrasado', responsavelEtapaAtual: 'ana', vencimento: '2026-12-10' }),
    ]);
    const r = planoDeSegunda(d, 'DEV', '2026-12-21');
    expect(r).toMatchObject({ canal: 'email', chave: 'gestor', assunto: 'Plano da semana 21/12 DEV' });
    expect(r!.texto).toContain('Rodrigo Cinelli\n- DEV-1 Login: prazo 23/12');
    expect(r!.texto).toContain('Já vencidas e em tratamento: DEV-2.');
    expect(r!.texto.endsWith('Mariana Coutinho')).toBe(true);
    expect(r!.texto).not.toMatch(/—/);
  });
});
