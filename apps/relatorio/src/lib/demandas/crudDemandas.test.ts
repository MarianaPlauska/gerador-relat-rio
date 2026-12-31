import { describe, expect, it } from 'vitest';

import type { CardSnapshot, Snapshot } from '@supervisao/core';
import { criarDemanda, editarDemanda, proximoCodigo, transicoesDe, type DadosOrbis } from './crudDemandas.ts';
import { camposDaSugestao, mudancas, snapshotCopiloto } from './assistente.ts';

const card = (codigo: string, extra: Partial<CardSnapshot> = {}): CardSnapshot => ({ codigo, responsaveis: [], origens: ['card'], ...extra });
const foto = (data: string, cards: CardSnapshot[], pasta = 'DEV'): Snapshot => ({ data, pasta, totais: {}, cards });

function dados(fotos: Snapshot[] = []): DadosOrbis
{
  return {
    prefixo: 'DEV', fotos, registros: [], pessoas: [{ id: 'ana', nome: 'Ana Souza', capacidadeHorasSemana: 30 }],
  } as unknown as DadosOrbis;
}

describe('proximoCodigo', () =>
{
  it('segue o maior número existente em todas as fotos', () =>
  {
    const d = dados([foto('2026-12-01', [card('DEV-7'), card('DEV-120')]), foto('2026-12-10', [card('DEV-98'), card('DEV-M3')])]);
    expect(proximoCodigo(d)).toBe('DEV-121');
  });

  it('começa em 001 sem cards e respeita o projeto', () =>
  {
    expect(proximoCodigo(dados())).toBe('DEV-001');
    expect(proximoCodigo(dados([foto('2026-12-01', [card('KITU-4')], 'KITU')]), 'kitu')).toBe('KITU-005');
  });
});

describe('criarDemanda e editarDemanda', () =>
{
  it('cria na foto mais recente, em sequência, e registra o nascimento', () =>
  {
    const d = dados([foto('2026-12-01', [card('DEV-009'), card('ORB-004')]), foto('2026-12-15', [card('DEV-010')])]);
    const a = criarDemanda(d, { titulo: ' Tela de login ', responsavel: 'ana', horasNominais: 8, complexidade: 2, prUrl: 'https://x/pr/1' }, 'Mariana', '2026-12-21T10:00');
    const b = criarDemanda(d, { titulo: 'Relatório' }, 'Mariana', '2026-12-21T10:01');
    expect([a.codigo, b.codigo]).toEqual(['ORB-005', 'ORB-006']);
    expect(d.fotos[1]!.cards.map((c) => c.codigo)).toEqual(['DEV-010', 'ORB-005', 'ORB-006']);
    expect(a).toMatchObject({ titulo: 'Tela de login', statusCard: 'Novo', responsavelEtapaAtual: 'ana', criticidade: 2, horasEstimadas: 8 });
    expect(d.demandasExtras?.['ORB-005']).toMatchObject({ prUrl: 'https://x/pr/1', criadaPor: 'Mariana' });
    expect(transicoesDe(d, 'ORB-005')).toEqual([{ codigo: 'ORB-005', campo: 'status', de: '', para: 'Novo', em: '2026-12-21T10:00', por: 'Mariana' }]);
  });

  it('cria a primeira foto quando o projeto não tem nenhuma', () =>
  {
    const d = dados();
    criarDemanda(d, { titulo: 'Primeira' }, 'Mariana', '2026-12-21T09:00');
    expect(d.fotos).toHaveLength(1);
    expect(d.fotos[0]).toMatchObject({ data: '2026-12-21', pasta: 'DEV' });
  });

  it('grava uma linha no histórico por campo que mudou, com antes e depois', () =>
  {
    const d = dados([foto('2026-12-15', [card('DEV-001', { titulo: 'A', etapaAtual: 'Desenvolvimento', statusCard: 'Em andamento' })])]);
    editarDemanda(d, 'DEV-001', { titulo: 'A2', etapaAtual: 'Desenvolvimento', status: 'Em andamento' }, 'Mariana', '2026-12-21T11:00');
    expect(d.transicoes).toEqual([{ codigo: 'DEV-001', campo: 'titulo', de: 'A', para: 'A2', em: '2026-12-21T11:00', por: 'Mariana' }]);
    editarDemanda(d, 'DEV-001', { titulo: 'A2', etapaAtual: 'Code review', status: 'Em revisão' }, 'Rodrigo', '2026-12-21T12:00');
    expect(d.transicoes!.slice(1)).toEqual([
      { codigo: 'DEV-001', campo: 'etapa', de: 'Desenvolvimento', para: 'Code review', em: '2026-12-21T12:00', por: 'Rodrigo' },
      { codigo: 'DEV-001', campo: 'status', de: 'Em andamento', para: 'Em revisão', em: '2026-12-21T12:00', por: 'Rodrigo' },
    ]);
    expect(d.fotos[0]!.cards[0]!.titulo).toBe('A2');
  });

  it('dados antigos sem transicoes continuam válidos', () =>
  {
    const d = dados([foto('2026-12-15', [card('DEV-001')])]);
    expect(transicoesDe(d, 'DEV-001')).toEqual([]);
    expect(() => editarDemanda(d, 'DEV-404', { titulo: 'x' }, 'M', '2026-12-21')).toThrow(/DEV-404/);
  });
});

describe('assistente', () =>
{
  it('o snapshot do copiloto troca nomes por apelidos e tira e-mail do título', () =>
  {
    const d = dados([foto('2026-12-15', [card('DEV-001', { titulo: 'Enviar para ana@empresa.com', responsavelEtapaAtual: 'ana', horasEstimadas: 6 })])]);
    const s = snapshotCopiloto(d, 'DEV');
    expect(JSON.stringify(s)).not.toMatch(/Ana|ana@/);
    expect(s.pessoas).toEqual([{ pessoa: 'P1', capacidadeHorasSemana: 30, horasEstimadasAbertas: 6 }]);
    expect(s.demandas[0]).toMatchObject({ codigo: 'DEV-001', responsavel: 'P1', titulo: 'Enviar para [email]' });
  });

  it('a prévia mostra só o que muda', () =>
  {
    const antes = { titulo: 'Login', prioridade: 'Baixa', prazo: '2026-12-30' };
    const depois = camposDaSugestao({ codigo: 'DEV-001', titulo: 'Login', modulo: null, prioridade: 'Alta', complexidade: null, prazoSugerido: null, dependeDe: [], bloqueioExterno: null }, antes);
    expect(mudancas(antes, depois)).toEqual([{ campo: 'Prioridade', antes: 'Baixa', depois: 'Alta' }]);
  });
});
