import { describe, expect, it } from 'vitest';

import type { CardSnapshot, Snapshot } from '@supervisao/core';
import { editarDemanda, comentarDemanda, criarDemanda, type DadosOrbis } from './crudDemandas.ts';
import { marcarDuplicada, registrarPedidos } from './entrada.ts';
import { comecarEtapa, concluirEtapa, diasRodando, editarEtapas, etapaAtualDe, etapasDe, fecharEtapasConcluidas, horasReais, medianaMedida, medirHoras, novaEtapa, pausarEtapa, reabrirEtapa, situacaoDaEtapa } from './etapas.ts';
import { historicoDe, porDia } from './historico.ts';

const card = (codigo: string, extra: Partial<CardSnapshot> = {}): CardSnapshot => ({ codigo, titulo: `Tarefa ${codigo}`, statusCard: 'Planejado', responsaveis: ['ana'], origens: ['card'], ...extra });
const foto = (data: string, cards: CardSnapshot[]): Snapshot => ({ data, pasta: 'DEV', totais: {}, cards });
const dadosCom = (fotos: Snapshot[]): DadosOrbis => ({
  prefixo: 'DEV', fotos, registros: [], pessoas: [{ id: 'ana', nome: 'Ana Souza', capacidadeHorasSemana: 40 }, { id: 'bruno', nome: 'Bruno Lima', capacidadeHorasSemana: 40 }],
} as unknown as DadosOrbis);
const horas = (d: DadosOrbis, codigo: string, agora: string) => horasReais(d, codigo, medirHoras(d, agora));

describe('etapas com início e fim', () =>
{
  it('mede o tempo entre começar, pausar e concluir, e o card acompanha', () =>
  {
    const d = dadosCom([foto('2027-03-01', [card('DEV-1')])]);
    comecarEtapa(d, 'DEV', 'DEV-1', 'e1', 'Mariana', '2027-03-01T09:00:00');
    expect(d.fotos[0]!.cards[0]).toMatchObject({ statusCard: 'Em andamento', etapaAtual: 'Entender o pedido', etapaAtualStatus: 'rodando', etapasConcluidas: 0, etapasTotal: 3 });
    pausarEtapa(d, 'DEV', 'DEV-1', 'e1', 'Mariana', '2027-03-01T10:30:00');
    expect(d.fotos[0]!.cards[0]!.etapaAtualStatus).toBe('parada_na_fila');
    comecarEtapa(d, 'DEV', 'DEV-1', 'e1', 'Mariana', '2027-03-01T14:00:00');
    concluirEtapa(d, 'DEV', 'DEV-1', 'e1', 'Mariana', '2027-03-01T15:00:00');
    expect(horas(d, 'DEV-1', '2027-03-01T18:00:00')).toBe(2.5);
    expect(d.fotos[0]!.cards[0]).toMatchObject({ etapasConcluidas: 1, etapaAtual: 'Fazer' });
    expect(d.transicoes).toEqual([{ codigo: 'DEV-1', campo: 'status', de: 'Planejado', para: 'Em andamento', em: '2027-03-01T09:00:00', por: 'Mariana' }]);
    reabrirEtapa(d, 'DEV', 'DEV-1', 'e1', 'Mariana', '2027-03-01T16:00:00');
    expect(situacaoDaEtapa(d.etapasOrbis!['DEV-1']![0]!)).toBe('pausada');
  });

  it('de um dia para o outro conta só dia útil, sem passar da capacidade diária', () =>
  {
    const d = dadosCom([foto('2027-03-01', [card('DEV-1')])]);
    // sexta às 16h até terça às 10h: 2h na sexta, 8h na segunda (teto de 40h por semana), 2h na terça
    comecarEtapa(d, 'DEV', 'DEV-1', 'e1', 'Mariana', '2027-03-05T16:00:00');
    expect(horas(d, 'DEV-1', '2027-03-09T10:00:00')).toBe(12);
    expect(diasRodando(d.etapasOrbis!['DEV-1']![0]!, '2027-03-09')).toBe(2);
  });

  it('duas etapas ao mesmo tempo da mesma pessoa dividem as horas', () =>
  {
    const d = dadosCom([foto('2027-03-01', [card('DEV-1'), card('DEV-2'), card('DEV-3', { responsaveis: ['bruno'] })])]);
    for (const codigo of ['DEV-1', 'DEV-2', 'DEV-3']) comecarEtapa(d, 'DEV', codigo, 'e1', 'Mariana', '2027-03-01T09:00:00');
    expect(['DEV-1', 'DEV-2', 'DEV-3'].map((c) => horas(d, c, '2027-03-01T13:00:00'))).toEqual([2, 2, 4]);
  });

  it('começar outra etapa da mesma demanda pausa a anterior, e a hora corrigida vale no lugar da medida', () =>
  {
    const d = dadosCom([foto('2027-03-01', [card('DEV-1')])]);
    comecarEtapa(d, 'DEV', 'DEV-1', 'e1', 'Mariana', '2027-03-01T09:00:00');
    comecarEtapa(d, 'DEV', 'DEV-1', 'e2', 'Mariana', '2027-03-01T10:00:00');
    expect(d.etapasOrbis!['DEV-1']!.map(situacaoDaEtapa)).toEqual(['pausada', 'rodando', 'a_fazer']);
    editarEtapas(d, 'DEV', 'DEV-1', (etapas) => [...etapas.map((e) => (e.id === 'e1' ? { ...e, horasCorrigidas: 3 } : e)), novaEtapa(etapas, ' Publicar ')], 'Mariana', '2027-03-01T11:00:00');
    expect(horas(d, 'DEV-1', '2027-03-01T11:00:00')).toBe(4);
    expect(d.etapasOrbis!['DEV-1']!.at(-1)).toMatchObject({ id: 'e4', nome: 'Publicar' });
  });

  it('parte das etapas lidas do painel, com as feitas já marcadas', () =>
  {
    const etapas = etapasDe(dadosCom([]), card('DEV-1', { etapas: [
      { ordem: 1, nome: 'Requisitos', situacao: 'concluida', origemEtapa: 'print' }, { ordem: 2, nome: 'Implementação', situacao: 'nao_iniciada', origemEtapa: 'print' },
    ] }));
    expect(etapas.map((e) => [e.nome, situacaoDaEtapa(e)])).toEqual([['Requisitos', 'feita'], ['Implementação', 'a_fazer']]);
    expect(etapaAtualDe(etapas)!.nome).toBe('Implementação');
  });

  it('demanda concluída em outra tela fecha a etapa aberta, uma vez só', () =>
  {
    const d = dadosCom([foto('2027-03-01', [card('DEV-1')])]);
    comecarEtapa(d, 'DEV', 'DEV-1', 'e1', 'Mariana', '2027-03-01T09:00:00');
    expect(fecharEtapasConcluidas(d)).toBe(false);
    d.fotos[0]!.cards[0] = { ...d.fotos[0]!.cards[0]!, statusCard: 'Concluído', concluidoEm: '2027-03-01' };
    d.transicoes!.push({ codigo: 'DEV-1', campo: 'status', de: 'Em andamento', para: 'Concluído', em: '2027-03-01T11:00:00', por: 'Mariana' });
    expect(fecharEtapasConcluidas(d)).toBe(true);
    expect(horas(d, 'DEV-1', '2027-03-20T18:00:00')).toBe(2);
    expect(fecharEtapasConcluidas(d)).toBe(false);
  });

  it('com três concluídas medidas, a mediana vira a estimativa', () =>
  {
    const d = dadosCom([foto('2027-03-01', ['DEV-1', 'DEV-2', 'DEV-3'].map((c) => card(c)))]);
    ['10', '11', '14'].forEach((fim, i) =>
    {
      const dia = `2027-03-0${i + 1}`;
      comecarEtapa(d, 'DEV', `DEV-${i + 1}`, 'e1', 'Mariana', `${dia}T09:00:00`);
      concluirEtapa(d, 'DEV', `DEV-${i + 1}`, 'e1', 'Mariana', `${dia}T${fim}:00:00`);
    });
    expect(medianaMedida(d, 'outros', '2027-03-05T09:00:00')).toBeUndefined();
    d.fotos[0]!.cards = d.fotos[0]!.cards.map((c) => ({ ...c, statusCard: 'Resolvido' }));
    expect(medianaMedida(d, 'outros', '2027-03-05T09:00:00')).toEqual({ horas: 2, n: 3 });
  });
});

describe('histórico', () =>
{
  it('junta edição, nota, etapa e pedido repetido, do mais novo para o mais antigo', () =>
  {
    const d = dadosCom([foto('2027-03-01', [])]);
    const { codigo } = criarDemanda(d, { titulo: 'Tela nova', prazo: '2027-03-10', responsavel: 'ana' }, 'Mariana', '2027-03-01T09:00:00');
    editarDemanda(d, codigo, { titulo: 'Tela nova', prazo: '2027-03-12', responsavel: 'bruno', status: 'Novo', descricao: 'Mais detalhe' }, 'Mariana', '2027-03-02T10:00:00');
    comentarDemanda(d, codigo, 'Cliente confirmou', 'Mariana', '2027-03-02T11:00:00');
    const [repetido] = registrarPedidos(d, [{ titulo: 'Fazer tela', origem: 'E-mail', de: 'Carla', projeto: 'DEV' }], 'Mariana', '2027-03-03T08:00:00');
    marcarDuplicada(d, repetido!.id, codigo, 'Mariana', '2027-03-03T08:30:00');
    comecarEtapa(d, 'DEV', codigo, 'e1', 'Mariana', '2027-03-04T09:00:00');
    const eventos = historicoDe(d, codigo, '2027-03-04T10:00:00');
    expect(eventos.map((e) => [e.texto, e.de, e.para].filter((v) => v !== undefined).join('|'))).toEqual([
      'Status|Novo|Em andamento', 'Começou a etapa Entender o pedido', 'Pedido repetido por E-mail, de Carla', 'Nota',
      'Responsável|Ana Souza|Bruno Lima', 'Prazo|10/03/2027|12/03/2027', 'Descrição alterada', 'Demanda criada no Orbis',
    ]);
    expect(porDia(eventos).map((g) => g.dia)).toEqual(['2027-03-04', '2027-03-03', '2027-03-02', '2027-03-01']);
  });

  it('mostra o que mudou entre leituras do AVANT, sem repetir o que foi feito no Orbis', () =>
  {
    const d = dadosCom([foto('2027-02-22', [card('DEV-1', { vencimento: '2027-03-01', abertura: '2027-02-20' })]), foto('2027-03-01', [card('DEV-1', { vencimento: '2027-03-15', abertura: '2027-02-20', statusCard: 'Em andamento' })])]);
    d.transicoes = [{ codigo: 'DEV-1', campo: 'status', de: 'Planejado', para: 'Em andamento', em: '2027-02-25T09:00:00', por: 'Mariana' }];
    expect(historicoDe(d, 'DEV-1', '2027-03-02T09:00:00')).toMatchObject([
      { em: '2027-03-01', origem: 'avant', texto: 'Prazo', de: '01/03/2027', para: '15/03/2027' },
      { em: '2027-02-25T09:00:00', origem: 'orbis', texto: 'Status', por: 'Mariana' },
      { em: '2027-02-20', origem: 'avant', texto: 'Aberta no AVANT' },
    ]);
  });
});
