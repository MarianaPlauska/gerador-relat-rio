import { describe, expect, it } from 'vitest';
import { juntarCard } from './cards';
import { compararComAnteriores } from './complemento';
import type { CardSnapshot, EtapaCard } from '../tipos';

const etapa = (ordem: number, origem: EtapaCard['origemEtapa']): EtapaCard => ({
  ordem, nome: `Etapa ${ordem}`, situacao: ordem <= 3 ? 'concluida' : 'nao_iniciada', origemEtapa: origem,
});

const base = (extra: Partial<CardSnapshot> = {}): CardSnapshot => ({
  codigo: 'DEV-345', titulo: 'Print', responsaveis: ['mariana'], origens: ['card'],
  etapas: [1, 2, 3, 4, 5, 6, 7].map((n) => etapa(n, 'print')),
  etapasTotal: 7, etapasConcluidas: 3, horasEstimadas: 8, porque: 'Prazo do cliente',
  ...extra,
});

describe('CSV não apaga etapas do print', () =>
{
  it('preserva etapas, horas e porquê quando o novo card só traz etapas genéricas', () =>
  {
    const csv: CardSnapshot = {
      codigo: 'DEV-345', titulo: 'Descrição do CSV', statusCard: 'Em andamento', prioridadeCard: 'Normal',
      responsaveis: ['mariana'], origens: ['demandas'], porque: 'frase automática',
      etapas: [1, 2, 3].map((n) => etapa(n, 'automatica')), etapasTotal: 3, etapasConcluidas: 0, horasEstimadas: 4,
    };
    const unido = juntarCard(base(), csv);
    expect(unido.etapas).toHaveLength(7);
    expect(unido.etapasConcluidas).toBe(3);
    expect(unido.etapasTotal).toBe(7);
    expect(unido.horasEstimadas).toBe(8);
    expect(unido.porque).toBe('Prazo do cliente');
    expect(unido.statusCard).toBe('Em andamento');
    expect(unido.prioridadeCard).toBe('Normal');
  });

  it('descreve mudança de ritmo sem seta nem chave interna', () =>
  {
    const antes = base({ ritmoPainel: 'no_ritmo', etapas: undefined, etapasTotal: undefined, etapasConcluidas: undefined });
    const depois = base({ ritmoPainel: 'em_risco', etapas: undefined, etapasTotal: undefined, etapasConcluidas: undefined });
    const { repetidos } = compararComAnteriores([depois], [antes]);
    expect(repetidos[0]?.mudou.join(' ')).toContain('No ritmo para Em risco');
    expect(repetidos[0]?.mudou.join(' ')).not.toContain('→');
    expect(repetidos[0]?.mudou.join(' ')).not.toContain('no_ritmo');
  });
});
