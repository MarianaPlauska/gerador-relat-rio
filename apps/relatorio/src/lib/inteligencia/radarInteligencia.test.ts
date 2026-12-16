import type { CardSnapshot, Pessoa, Snapshot } from '@supervisao/core';
import { describe, expect, it } from 'vitest';
import type { SlotDiario } from '../armazenamento.ts';
import type { ItemGitMd } from '../correlacao/motorCorrelacao.ts';
import { calcularCustoInvisivel } from './custoInvisivel.ts';
import { etapaDoCard, radarGargalo } from './gargaloPosCodigo.ts';
import { detectarSilos } from './silosConhecimento.ts';

const card = (codigo: string, extra: Partial<CardSnapshot> = {}): CardSnapshot =>
  ({ codigo, responsaveis: ['p1'], origens: [], ...extra });
const slot = (id: string, dia: string): SlotDiario =>
  ({ id, codigo: id, pessoa: 'p1', dia, origem: 'autoincluido', estadoDia: 'acao_do_dia', atualizadoEm: '2026-12-14T08:00:00' });
const pessoas = [{ id: 'p1', nome: 'Douglas', capacidadeHorasSemana: 40 }, { id: 'p2', nome: 'Ana', capacidadeHorasSemana: 40 }] as Pessoa[];

describe('custo invisível', () =>
{
  it('soma troca de contexto, retrabalho Beta-Binomial e trabalho parado', () =>
  {
    const slots = ['A', 'B', 'C', 'D'].map((id) => slot(id, '2026-12-15'));
    const cards = [
      ...Array.from({ length: 8 }, (_, i) => card(`DEV-${i}`, { situacao: 'concluido', concluidoEm: '2026-12-15', horasEstimadas: 5 })),
      card('DEV-8', { situacao: 'concluido', concluidoEm: '2026-12-15', horasEstimadas: 5, reaberto: true }),
      card('DEV-9', { horasEstimadas: 6, etapaAtualStatus: 'parada_na_fila' }),
      card('DEV-10', { horasEstimadas: 4, statusCard: 'Bloqueado' }),
    ];
    const r = calcularCustoInvisivel({ custoHora: 100, slots, pessoas: pessoas.map((p) => ({ ...p, capacidadeHorasSemana: 40 })), dias: ['2026-12-15'], chamadosSemana: 4, cards, gov: {} });
    // matriz: 4 cards, perda 24% de 5,6 h = 1,344; interrupções 4 x 0,45 = 1,8
    expect(r.linhas[0]!.horas).toBe(3.1);
    // Beta(1+1, 1+8): taxa 2/11 = 0,182 sobre 45 h
    expect(r.linhas[1]!.horas).toBe(8.2);
    expect(r.linhas[2]!.horas).toBe(10);
    expect(r.linhas[2]!.texto).toContain('DEV-9, DEV-10');
    expect(r.totalReais).toBe(Math.round((1.344 + 1.8 + 0.182 * 45 + 10) * 100));
  });

  it('sem entregas não inventa retrabalho', () =>
  {
    const r = calcularCustoInvisivel({ custoHora: 80, slots: [], pessoas: [], dias: [], chamadosSemana: 0, cards: [card('DEV-1')], gov: {} });
    expect(r.totalHoras).toBe(0);
    expect(r.linhas[1]!.texto).toBe('Retrabalho: sem entregas na semana');
  });
});

describe('silos de conhecimento', () =>
{
  const foto = (data: string, cards: CardSnapshot[]) => ({ data, cards } as Snapshot);

  it('alerta quando 1 pessoa tem 75% ou mais de um módulo com 3+ cards em 60 dias', () =>
  {
    const fotos = [
      foto('2026-12-10', [
        card('DEV-1', { titulo: 'Agendamento duplicado' }),
        card('DEV-2', { titulo: 'Agendamento em lote' }),
        card('DEV-3', { titulo: 'Agendamento recorrente' }),
        card('DEV-4', { titulo: 'Agendamento cancelado', responsaveis: ['p2'] }),
        card('DEV-5', { titulo: 'eSocial S-2220', responsaveis: ['p2'] }),
        card('DEV-6', { titulo: 'eSocial S-2240' }),
      ]),
      foto('2026-09-01', [card('DEV-9', { titulo: 'eSocial antigo' })]),
    ];
    const silos = detectarSilos({ fotos, gitMd: [], pessoas, hoje: '2026-12-16' });
    expect(silos).toHaveLength(1);
    expect(silos[0]).toMatchObject({ modulo: 'Agendamento', pessoa: 'Douglas', demandas: 3, totalDemandas: 4, concentracao: 0.75 });
    expect(silos[0]!.sugestao).toBe('Revisão cruzada com Ana no próximo card de Agendamento');
  });

  it('soma o .md do Git sem contar duas vezes o mesmo card', () =>
  {
    const git = (id: string, codigos: string[], data = '2026-12-01'): ItemGitMd =>
      ({ id, titulo: id, texto: '', data, autor: 'Douglas', codigos, modulos: ['eSocial'], arquivos: [], ehCorrecao: false, origem: 'git.md' });
    const fotos = [foto('2026-12-10', [card('DEV-6', { titulo: 'eSocial S-2240' })])];
    const silos = detectarSilos({ fotos, gitMd: [git('a', ['DEV-6']), git('b', ['DEV-7']), git('c', ['DEV-8']), git('d', ['DEV-0'], '2026-01-01')], pessoas, hoje: '2026-12-16' });
    expect(silos[0]).toMatchObject({ modulo: 'eSocial', demandas: 3, totalDemandas: 3, concentracao: 1 });
    expect(silos[0]!.sugestao).toBe('Pôr outra pessoa na revisão do próximo card de eSocial');
  });
});

describe('gargalo pós-código', () =>
{
  it('classifica a etapa pelo nome e aponta a represa por card-dias', () =>
  {
    expect(etapaDoCard(card('X', { etapaAtual: 'Desenvolvimento' }))).toBe('desenvolvimento');
    expect(etapaDoCard(card('X', { etapaAtual: 'Code review (PR)' }))).toBe('revisao');
    expect(etapaDoCard(card('X', { etapaAtual: 'Homologação' }))).toBe('homologacao');
    expect(etapaDoCard(card('X', { etapaAtual: 'Deploy em staging' }))).toBe('publicacao');
    expect(etapaDoCard(card('X', { etapaAtual: 'Triagem' }))).toBeUndefined();

    const cards = [
      card('D1', { etapaAtual: 'Desenvolvimento', etapaAtualRodandoHaDias: 1 }),
      card('D2', { etapaAtual: 'Desenvolvimento', etapaAtualRodandoHaDias: 2 }),
      card('D3', { etapaAtual: 'Desenvolvimento', etapaAtualRodandoHaDias: 1 }),
      card('H1', { etapaAtual: 'Homologação', etapaAtualRodandoHaDias: 6, etapaAtualStatus: 'parada_na_fila' }),
      card('H2', { etapaAtual: 'Homologação', etapaAtualRodandoHaDias: 4 }),
      card('P1', { etapaAtual: 'Publicação', situacao: 'concluido', concluidoEm: '2026-12-15' }),
      card('T1', { etapaAtual: 'Triagem' }),
    ];
    const r = radarGargalo(cards, '2026-12-16');
    expect(r.colunas.map((c) => c.cards)).toEqual([3, 0, 2, 0]);
    expect(r.foraDoMapa).toBe(1);
    expect(r.gargalo).toBe('homologacao');
    expect(r.leitura).toBe('Represa em Homologação / Staging: 2 cards, média de 5 dias na etapa, 1 parado.');
  });

  it('sem 2 cards na mesma etapa não aponta represa', () =>
  {
    expect(radarGargalo([card('D1', { etapaAtual: 'Desenvolvimento' })], '2026-12-16').gargalo).toBeUndefined();
  });
});
