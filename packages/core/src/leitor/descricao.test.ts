import { describe, expect, it } from 'vitest';
import { pessoasExemplo } from '../exemplo';
import { lerCsvDemandas } from './csv';
import { fluxoDaFila, lerSinaisDaDescricao } from './descricao';
import type { CardSnapshot } from '../tipos';

const descricao = `Compromisso: disponível a partir de DEZ/26 — data fixada em 30/11/26
⚑ Votação eletrônica não consta no texto do compromisso`;

describe('sinais na descrição do CSV', () =>
{
  it('tira a data fixada, a bandeira e o porquê', () =>
  {
    const sinais = lerSinaisDaDescricao(descricao, 'Kitu Sistema');
    expect(sinais.prazo).toBe('2026-11-30');
    expect(sinais.dataFixada).toBe(true);
    expect(sinais.flags).toEqual(expect.arrayContaining(['Bandeira', 'Compromisso']));
    expect(sinais.porque.length).toBeGreaterThan(20);
  });

  it('marca em risco por bandeira e por prazo em 48h', () =>
  {
    const csv = `ID,Time,Abertura,Solicitante,Tipo,Descricao,Status,Prioridade,Responsavel,Conclusao,Horas,Solucao,Satisfacao
DEV-040,DEV,01/11/2026 09:00,,Kitu Sistema,"${descricao.replaceAll('"', '""')}",Em andamento,Normal,Mariana Coutinho,,,,
DEV-041,DEV,01/11/2026 09:00,,Kitu Sistema,Ajuste simples,Em andamento,Crítica,Rodrigo Cinelli,,,,
`;
    const { cards } = lerCsvDemandas(csv, { prefixo: 'DEV', pessoas: pessoasExemplo, hoje: '2026-11-29' });
    const quarenta = cards.find((c) => c.codigo === 'DEV-040')!;
    expect(quarenta.previsao).toBe('2026-11-30');
    expect(quarenta.porque).toContain('Compromisso');
    expect(quarenta.ritmoPainel).toBe('em_risco');
    expect(quarenta.motivosRisco).toEqual(expect.arrayContaining(['Prazo ate 48h', 'Bandeira', 'Compromisso']));
    expect(cards.find((c) => c.codigo === 'DEV-041')?.motivosRisco).toContain('Prioridade crítica');
  });

  it('conta entradas, saídas e saldo contra o snapshot anterior', () =>
  {
    const card = (codigo: string, status = 'Em andamento'): CardSnapshot => ({ codigo, statusCard: status, responsaveis: [], origens: ['demandas'] });
    const fluxo = fluxoDaFila(
      [card('DEV-1'), card('DEV-2', 'Resolvido'), card('DEV-4')],
      [card('DEV-1'), card('DEV-2'), card('DEV-3')],
    );
    expect(fluxo).toEqual({ entradas: 1, saidas: 2, saldo: 2 });
  });
});
