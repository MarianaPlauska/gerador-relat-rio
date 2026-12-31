import { describe, expect, it } from 'vitest';
import type { CardSnapshot, Snapshot } from '@supervisao/core';
import { filtrarNumeros, validarComando } from '../../../../../api/ia/genai.mjs';
import { aplicar, desapelidar, linkOutlook, linkTeams, preparar, type Acao } from './comando.ts';
import { transicoesDe, type DadosOrbis } from './crudDemandas.ts';

const card = (codigo: string, extra: Partial<CardSnapshot> = {}): CardSnapshot => ({ codigo, responsaveis: [], origens: ['card'], ...extra });
const foto = (cards: CardSnapshot[]): Snapshot => ({ data: '2026-12-15', pasta: 'DEV', totais: {}, cards });

function dados(): DadosOrbis
{
  return {
    prefixo: 'DEV',
    registros: [],
    pessoas: [{ id: 'rodrigo', nome: 'Rodrigo Cinelli', capacidadeHorasSemana: 40 }, { id: 'ana', nome: 'Ana Souza', capacidadeHorasSemana: 30 }],
    fotos: [foto([card('DEV-120', { titulo: 'Login', etapaAtual: 'Code review', statusCard: 'Em revisão', responsavelEtapaAtual: 'rodrigo' })])],
  } as unknown as DadosOrbis;
}

const snapshot = { demandas: [{ codigo: 'DEV-120', vencimento: '2026-12-30' }], pessoas: [{ pessoa: 'P1' }, { pessoa: 'P2' }] };

describe('validarComando', () =>
{
  it('descarta ação desconhecida, código inexistente e destino inventado', () =>
  {
    const saida = validarComando({
      resumo: 'Três coisas',
      acoes: [
        { tipo: 'apagarTudo' },
        { tipo: 'atualizarCard', codigo: 'DEV-999', status: 'Feito' },
        { tipo: 'atualizarCard', codigo: 'dev-120', etapa: 'Desenvolvimento', responsavel: 'Rodrigo' },
        { tipo: 'rascunhoTeams', para: 'P7', texto: 'Oi' },
        { tipo: 'rascunhoTeams', para: 'P1', texto: 'DEV-120 voltou do PR.' },
        { tipo: 'cobranca', para: 'P2', codigos: ['DEV-120', 'DEV-5'], texto: 'Como está?' },
      ],
    }, snapshot, 'DEV-120 voltou do PR');
    expect(saida.acoes).toEqual([
      { tipo: 'atualizarCard', codigo: 'DEV-120', etapa: 'Desenvolvimento', status: null, prazo: null, responsavel: null },
      { tipo: 'rascunhoTeams', para: 'P1', texto: 'DEV-120 voltou do PR.' },
      { tipo: 'cobranca', para: 'P2', codigos: ['DEV-120'], texto: 'Como está?' },
    ]);
  });

  it('corta frase com número inventado sem desmanchar as linhas do e-mail', () =>
  {
    const permitidos = new Set(['120', '30', '12']);
    expect(filtrarNumeros('Olá,\n\nDEV-120 vence 30/12. A chance é 43%.\nOutra linha — fim.\n\nMariana Coutinho', permitidos, 4000))
      .toBe('Olá,\n\nDEV-120 vence 30/12.\nOutra linha, fim.\n\nMariana Coutinho');
  });
});

describe('preparar e aplicar', () =>
{
  it('atualiza o card com transição, anota e devolve rascunhos com nome real', () =>
  {
    const d = dados();
    const acoes: Acao[] = [
      { tipo: 'atualizarCard', codigo: 'DEV-120', etapa: 'Desenvolvimento', status: null, prazo: null, responsavel: 'P2' },
      { tipo: 'comentar', codigo: 'DEV-120', texto: 'PR voltou com ajuste pedido por P1' },
      { tipo: 'rascunhoEmail', para: 'gestor', assunto: 'Dezembro', corpo: 'P1 retomou o DEV-120.\n\nMariana Coutinho' },
      { tipo: 'cobranca', para: 'P2', codigos: ['DEV-120'], texto: 'Consegue fechar hoje?' },
    ];
    const { cards, rascunhos } = preparar(d, acoes, 'DEV');
    expect(cards[0]!.lista).toEqual([
      { campo: 'Responsável', antes: 'Rodrigo Cinelli', depois: 'Ana Souza' },
      { campo: 'Etapa', antes: 'Code review', depois: 'Desenvolvimento' },
    ]);
    expect(rascunhos.map((r) => [r.canal, r.chave, r.titulo])).toEqual([
      ['email', 'gestor', 'E-mail para Gestor'],
      ['teams', 'ana', 'Cobrança para Ana Souza (DEV-120)'],
    ]);
    expect(rascunhos[0]!.texto).toBe('Rodrigo retomou o DEV-120.\n\nMariana Coutinho');

    cards[1]!.marcada = false;
    expect(aplicar(d, cards, 'Mariana', '2026-12-22T09:00', 'DEV')).toEqual(['DEV-120']);
    expect(transicoesDe(d, 'DEV-120')).toEqual([
      { codigo: 'DEV-120', campo: 'etapa', de: 'Code review', para: 'Desenvolvimento', em: '2026-12-22T09:00', por: 'Mariana' },
      { codigo: 'DEV-120', campo: 'responsavel', de: 'rodrigo', para: 'ana', em: '2026-12-22T09:00', por: 'Mariana' },
    ]);
    expect(d.fotos[0]!.cards[0]!.responsavelEtapaAtual).toBe('ana');
    expect(d.demandasExtras?.['DEV-120']?.notas).toBeUndefined();
  });

  it('links do Teams e do Outlook levam destinatário e texto codificados', () =>
  {
    expect(linkTeams('ana@x.com', 'Oi & tchau')).toBe('https://teams.microsoft.com/l/chat/0/0?users=ana%40x.com&message=Oi%20%26%20tchau');
    expect(linkOutlook('g@x.com', 'A', 'B\nC')).toContain('to=g%40x.com&subject=A&body=B%0AC');
    expect(desapelidar(dados(), 'P1 e P9')).toBe('Rodrigo e P9');
  });
});
