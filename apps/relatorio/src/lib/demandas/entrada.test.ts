import { describe, expect, it } from 'vitest';

import type { CardSnapshot, Snapshot } from '@supervisao/core';
import { organizarSemana } from '../semana/organizarSemana.ts';
import type { DadosOrbis } from './crudDemandas.ts';
import {
  aceitarPedido, adiadasDaEntrada, adiarPedido, decididasDaEntrada, desfazerAceite, foraDoPlano, lerComoUmSo, lerPedidos, marcarDuplicada, novasDoAvant,
  parecidasCom, pendentesDaEntrada, recusarPedido, registrarPedidos, voltarParaEntrada,
} from './entrada.ts';
import { dataCitada, prepararSugestoes, sugerir } from './sugestao.ts';

const card = (codigo: string, extra: Partial<CardSnapshot> = {}): CardSnapshot => ({ codigo, titulo: `Tarefa ${codigo}`, statusCard: 'Planejado', responsaveis: [], origens: ['card'], ...extra });
const foto = (data: string, cards: CardSnapshot[], pasta = 'DEV'): Snapshot => ({ data, pasta, totais: {}, cards });
const EM = '2027-03-01T09:00:00';

const dadosCom = (fotos: Snapshot[]): DadosOrbis => ({
  prefixo: 'DEV', fotos, registros: [],
  pessoas: [{ id: 'ana', nome: 'Ana Souza', capacidadeHorasSemana: 40 }, { id: 'bruno', nome: 'Bruno Lima', capacidadeHorasSemana: 40 }],
} as unknown as DadosOrbis);

const comPedido = (fotos: Snapshot[] = [foto('2027-03-01', [card('DEV-10', { titulo: 'Exportar relatório de férias em planilha' })])]) =>
{
  const dados = dadosCom(fotos);
  const [pedido] = registrarPedidos(dados, [{ titulo: 'Corrigir filtro da folha', origem: 'Teams', de: 'Carla', projeto: 'dev' }], 'Mariana', EM);
  return { dados, id: pedido!.id };
};

describe('entrada de pedidos', () =>
{
  it('aceitar cria a demanda, tira da entrada e guarda a decisão; desfazer devolve tudo', () =>
  {
    const { dados, id } = comPedido();
    const pedido = aceitarPedido(dados, id, { titulo: 'Corrigir filtro da folha', responsavel: 'ana', horasNominais: 3, prazo: '2027-03-05' }, 'Mariana', EM);
    expect(pedido).toMatchObject({ estado: 'aceita', codigo: 'ORB-001', decididaPor: 'Mariana', projeto: 'DEV' });
    expect(dados.fotos[0]!.cards.at(-1)).toMatchObject({ codigo: 'ORB-001', responsavelEtapaAtual: 'ana', vencimento: '2027-03-05' });
    expect(pendentesDaEntrada(dados, '2027-03-01')).toEqual([]);
    expect(decididasDaEntrada(dados)).toHaveLength(1);

    desfazerAceite(dados, id);
    expect(dados.fotos[0]!.cards.map((c) => c.codigo)).toEqual(['DEV-10']);
    expect([dados.nativas, dados.demandasExtras, dados.transicoes]).toEqual([{}, {}, []]);
    expect(pendentesDaEntrada(dados, '2027-03-01')).toMatchObject([{ id, estado: 'nova' }]);
  });

  it('adiada some e volta sozinha no dia; recusada guarda o motivo e pode voltar', () =>
  {
    const { dados, id } = comPedido();
    expect(() => adiarPedido(dados, id, '2027-03-01', 'Mariana', EM)).toThrow('depois de hoje');
    adiarPedido(dados, id, '2027-03-08', 'Mariana', EM);
    expect(pendentesDaEntrada(dados, '2027-03-07')).toEqual([]);
    expect(adiadasDaEntrada(dados, '2027-03-07')).toHaveLength(1);
    expect(pendentesDaEntrada(dados, '2027-03-08')).toHaveLength(1);

    recusarPedido(dados, id, ' Fora do escopo ', 'Mariana', EM);
    expect(decididasDaEntrada(dados)).toMatchObject([{ estado: 'recusada', motivo: 'Fora do escopo' }]);
    expect(decididasDaEntrada(dados)[0]).not.toHaveProperty('adiadaAte');
    voltarParaEntrada(dados, id);
    expect(pendentesDaEntrada(dados, '2027-03-02')).toMatchObject([{ id, estado: 'nova' }]);
  });

  it('duplicada aponta para uma demanda que existe', () =>
  {
    const { dados, id } = comPedido();
    expect(() => marcarDuplicada(dados, id, 'DEV-999', 'Mariana', EM)).toThrow('Não achei DEV-999');
    marcarDuplicada(dados, id, 'dev-10', 'Mariana', EM);
    expect(decididasDaEntrada(dados)).toMatchObject([{ estado: 'duplicada', codigo: 'DEV-10' }]);
    expect(dados.fotos[0]!.cards).toHaveLength(1);
  });

  it('o mesmo item de ata não entra duas vezes', () =>
  {
    const { dados } = comPedido();
    const daAta = { titulo: 'Validar orçamento', origem: 'Ata' as const, projeto: 'DEV', referencia: 'ata:a1:c1' };
    expect(registrarPedidos(dados, [daAta], 'Mariana', EM)).toHaveLength(1);
    expect(registrarPedidos(dados, [daAta], 'Mariana', EM)).toHaveLength(0);
  });

  it('acha parecidas pelo título e pelo código citado', () =>
  {
    const { dados } = comPedido();
    expect(parecidasCom(dados, { titulo: 'Exportar relatório de férias', projeto: 'DEV' }, '2027-03-01')).toMatchObject([{ codigo: 'DEV-10', porque: 'texto parecido' }]);
    expect(parecidasCom(dados, { titulo: 'Outro assunto, igual ao DEV-10', projeto: 'DEV' }, '2027-03-01')).toMatchObject([{ codigo: 'DEV-10', porque: 'citada no pedido' }]);
    expect(parecidasCom(dados, { titulo: 'Trocar senha do servidor', projeto: 'DEV' }, '2027-03-01')).toEqual([]);
  });
});

describe('cards do AVANT na entrada', () =>
{
  const antiga = foto('2027-02-26', [card('DEV-1'), card('DEV-2')]);
  const nova = foto('2027-03-01', [card('DEV-1'), card('DEV-2', { abertura: '2027-01-10' }), card('DEV-3'), card('DEV-4', { abertura: '2027-02-27', responsaveis: ['ana'], horasEstimadas: 4 }), card('DEV-5', { abertura: '2027-02-28', statusCard: 'Resolvido' })]);

  it('mostra só o que é novo, aberto e sem decisão', () =>
  {
    const dados = dadosCom([antiga, nova]);
    expect(novasDoAvant(dados, '2027-03-01').map((p) => p.cardAvant).sort()).toEqual(['DEV-3', 'DEV-4']);
    expect(novasDoAvant(dados, '2027-03-20')).toEqual([]);
    // primeira leitura do projeto: sem abertura não dá para dizer que é novo
    expect(novasDoAvant(dadosCom([antiga]), '2027-02-26')).toEqual([]);
  });

  it('aceitar não cria outra demanda; recusar tira do plano sem mexer no card', () =>
  {
    const dados = dadosCom([antiga, nova]);
    expect(aceitarPedido(dados, 'avant:DEV-3', undefined, 'Mariana', EM).codigo).toBe('DEV-3');
    expect(dados.fotos[1]!.cards).toHaveLength(5);

    const planejados = () => organizarSemana(dados, { projetos: ['DEV'], semana: '2027-03-01', hoje: '2027-03-01' }).pessoas.flatMap((p) => p.nesta.map((t) => t.codigo));
    expect(planejados()).toContain('DEV-4');
    recusarPedido(dados, 'avant:DEV-4', '', 'Mariana', EM);
    expect(planejados()).not.toContain('DEV-4');
    expect(dados.fotos[1]!.cards.find((c) => c.codigo === 'DEV-4')!.statusCard).toBe('Planejado');
    voltarParaEntrada(dados, 'avant:DEV-4');
    expect(planejados()).toContain('DEV-4');
  });

  it('adiada além da sexta sai do plano só até lá', () =>
  {
    const dados = dadosCom([antiga, nova]);
    adiarPedido(dados, 'avant:DEV-4', '2027-03-08', 'Mariana', EM);
    expect([...foraDoPlano(dados, '2027-03-05')]).toEqual(['DEV-4']);
    expect([...foraDoPlano(dados, '2027-03-12')]).toEqual([]);
  });
});

describe('texto colado', () =>
{
  it('usa a primeira linha como título e pula a saudação', () =>
  {
    expect(lerPedidos('Bom dia, Mariana!\nIncluir CPF no cadastro\nO campo sumiu ontem.')).toEqual([{ titulo: 'Incluir CPF no cadastro', descricao: 'O campo sumiu ontem.' }]);
    expect(lerPedidos('  ')).toEqual([]);
  });

  it('separa a lista em um pedido por item e também aceita como um só', () =>
  {
    const texto = 'Pendências da reunião:\n- Ajustar férias\n  só para CLT\n- Trocar logo\n2) Revisar contrato';
    expect(lerPedidos(texto)).toEqual([{ titulo: 'Ajustar férias', descricao: 'só para CLT' }, { titulo: 'Trocar logo', descricao: '' }, { titulo: 'Revisar contrato', descricao: '' }]);
    expect(lerComoUmSo(texto)[0]!.titulo).toBe('Pendências da reunião:');
  });

  it('encurta título longo sem perder o texto', () =>
  {
    const longo = `${'palavra '.repeat(30)}fim`;
    const [pedido] = lerPedidos(longo);
    expect(pedido!.titulo.length).toBeLessThanOrEqual(120);
    expect(pedido!.descricao).toBe(longo);
  });
});

describe('sugestão de prazo', () =>
{
  const cheia = (dono: string, horas: number, extra: Partial<CardSnapshot> = {}) => card(`DEV-${dono}-${horas}`, { responsaveis: [dono], horasEstimadas: horas, sistema: 'Folha', vencimento: '2027-03-05', ...extra });

  it('com horas livres, o prazo é o tempo que 85% das parecidas levam', () =>
  {
    const s = sugerir(prepararSugestoes(dadosCom([foto('2027-03-01', [cheia('ana', 4)])]), EM), { titulo: 'Ajuste na Folha', projeto: 'DEV', horas: 4 });
    expect(s).toMatchObject({ modulo: 'Folha', prioridade: 'Normal', responsavel: 'ana', prazo: '2027-03-08', alerta: '' });
    expect(s.responsavelPorque).toBe('Já trabalha em Folha e tem horas livres nesta semana');
    expect(s.prazoPorque).toContain('5 dias úteis');
  });

  it('com a agenda cheia, empurra para a semana com vaga e diz por quê', () =>
  {
    const preparo = prepararSugestoes(dadosCom([foto('2027-03-01', [cheia('ana', 28), cheia('ana', 27)])]), EM);
    const s = sugerir(preparo, { titulo: 'Ajuste', projeto: 'DEV', modulo: 'Folha', responsavel: 'ana', horas: 6 });
    expect(s).toMatchObject({ prazo: '2027-03-19', prazoPorque: 'Ana só tem 6h livres na semana de 15/03' });
    const urgente = sugerir(preparo, { titulo: 'Ajuste', projeto: 'DEV', modulo: 'Folha', responsavel: 'ana', horas: 6, prioridade: 'Alta' });
    expect(urgente.prazo).toBe('2027-03-08');
    expect(urgente.alerta).toBe('Ana não tem 6h livres até 08/03. Para cumprir, outra tarefa precisa ser adiada');
  });

  it('marca urgência pelo texto e respeita o que a pessoa escolheu', () =>
  {
    const preparo = prepararSugestoes(dadosCom([foto('2027-03-01', [cheia('ana', 4)])]), EM);
    expect(sugerir(preparo, { titulo: 'Folha fora do ar, urgente', projeto: 'DEV' }).prioridade).toBe('Alta');
    expect(sugerir(preparo, { titulo: 'Folha urgente', projeto: 'DEV', prioridade: '', responsavel: '' })).toMatchObject({ prioridade: '', responsavel: '' });
  });

  it('funciona sem nenhuma leitura guardada', () =>
  {
    expect(sugerir(prepararSugestoes(dadosCom([]), EM), { titulo: 'Primeiro pedido', projeto: 'DEV' })).toMatchObject({ responsavel: '', prazo: '2027-03-08' });
  });

  it('lê a data escrita no pedido, com ou sem ano', () =>
  {
    expect(dataCitada('Preciso disso até 15/01', '2026-12-31')).toBe('2027-01-15');
    expect(dataCitada('prazo: 05/03/27', '2027-03-01')).toBe('2027-03-05');
    expect(dataCitada('entregar até 31/02', '2027-01-10')).toBe('');
    expect(dataCitada('reunião de 15/01', '2026-12-31')).toBe('');
  });
});
