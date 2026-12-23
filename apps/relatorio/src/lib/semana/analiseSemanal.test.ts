import { describe, expect, it } from 'vitest';
import type { CardSnapshot, Snapshot } from '@supervisao/core';
import type { Dados, GovernancaSemana } from '../armazenamento.ts';
import { analisarSemana, bloqueiosEmTextoCorrido, semListaImportada } from './analiseSemanal.ts';

function card(parcial: Partial<CardSnapshot> & { codigo: string }): CardSnapshot
{
  return { responsaveis: [], origens: ['demandas'], ...parcial };
}

function foto(data: string, cards: CardSnapshot[]): Snapshot
{
  return { data, pasta: 'DEV', totais: {}, cards };
}

function dados(fotos: Snapshot[] = []): Dados
{
  return {
    pessoas: [],
    prefixo: 'DEV',
    fotos,
    controle: {},
    relatorios: {},
    planos: [],
    riscos: [],
    promessas: [],
    identificacao: { area: 'Desenvolvimento', elaboradoPor: 'Mariana Coutinho', cargo: 'Supervisão de desenvolvimento', destinatario: 'Gestão' },
    dicionario: '',
    modelos: [],
    ultimoModelo: 'semanal',
    listas: [],
    fluxos: [],
    vivos: [],
    planilhas: [],
    atas: [],
    matrizes: [],
    registros: [],
    marcasCalendario: [],
  };
}

function analisar(cards: CardSnapshot[], gov: GovernancaSemana = {}, extra: { anterior?: Snapshot; fotos?: Snapshot[]; hoje?: string } = {})
{
  return analisarSemana({
    dados: dados(extra.fotos ?? []),
    projeto: 'DEV',
    segunda: '2026-12-07',
    fotoAtual: foto('2026-12-11', cards),
    fotoAnterior: extra.anterior,
    gov,
    historico: [],
    hoje: extra.hoje ?? '2026-12-11',
  });
}

const linha = (codigo: string, prazo?: string) => ({
  codigo,
  titulo: codigo,
  responsavel: '',
  prioridade: '',
  status: '',
  porque: '',
  etapas: '',
  horas: 4,
  motivos: [],
  ...(prazo ? { prazo } : {}),
});

describe('analisarSemana', () =>
{
  it('separa os quatro sinais e distingue bloqueio confirmado de inferido', () =>
  {
    const gov: GovernancaSemana = {
      extrato: { em: '2026-12-07', linhas: [linha('DEV-1'), linha('DEV-2'), linha('DEV-3')] },
      prazoAssumido: { 'DEV-2': '2026-12-18', 'DEV-3': '2026-12-18' },
    };
    const resultado = analisar([
      card({ codigo: 'DEV-1', situacao: 'concluido', statusCard: 'Resolvido', vencimento: '2026-12-11' }),
      card({ codigo: 'DEV-2', statusCard: 'Em andamento', comQuem: 'com_o_cliente', abertura: '2026-12-11' }),
      card({ codigo: 'DEV-3', statusCard: 'Aguardando', abertura: '2026-12-11' }),
      card({ codigo: 'DEV-8', statusCard: 'Em andamento', abertura: '2026-12-11', vencimento: '2026-12-18' }),
    ], gov);

    expect(resultado.itens.find((item) => item.codigo === 'DEV-1')).toMatchObject({ sinal: 'no_trilho', motivo: 'Fechou no prazo' });
    expect(resultado.itens.find((item) => item.codigo === 'DEV-2')).toMatchObject({ sinal: 'travado', bloqueio: 'confirmado' });
    expect(resultado.itens.find((item) => item.codigo === 'DEV-3')).toMatchObject({ sinal: 'travado', bloqueio: 'inferido' });
    expect(resultado.itens.find((item) => item.codigo === 'DEV-8')).toMatchObject({ sinal: 'fora_do_plano' });
    expect(resultado.contagens).toEqual({ no_trilho: 1, travado: 2, estagnacao: 0, fora_do_plano: 1 });
    expect(resultado.itens.find((item) => item.codigo === 'DEV-2')?.motivo.startsWith('Bloqueio confirmado')).toBe(true);
    expect(resultado.itens.find((item) => item.codigo === 'DEV-3')?.motivo.startsWith('Bloqueio inferido')).toBe(true);
  });

  it('marca estagnação por etapa parada e adiamento repetido', () =>
  {
    const parado = card({
      codigo: 'DEV-9',
      statusCard: 'Em andamento',
      etapaAtual: 'Desenvolvimento',
      etapasConcluidas: 1,
      abertura: '2026-12-11',
    });
    const gov: GovernancaSemana = {
      extrato: { em: '2026-12-07', linhas: [linha('DEV-9', '2026-12-09')] },
      prazoAssumido: { 'DEV-9': '2026-12-11' },
      renegociacoes: { 'DEV-9': { em: '2026-12-10', prazoOriginal: '2026-12-11', prazoNovo: '2026-12-18', chamadosCriticos: 0, horasSuporte: 0, mensagem: 'Prazo empurrado' } },
    };
    const resultado = analisar([parado], gov, { anterior: foto('2026-12-07', [parado]) });
    const item = resultado.itens.find((linhaItem) => linhaItem.codigo === 'DEV-9');

    expect(item?.sinal).toBe('estagnacao');
    expect(item?.motivo).toMatch(/Parado há \d+ d\.u\. na mesma etapa/);
    expect(item?.motivo).toMatch(/2 adiamentos/);
    expect(item?.motivo).not.toMatch(/[—–]/);
  });

  it('não trata a coluna Horas do AVANT como esforço da estagnação', () =>
  {
    const resultado = analisar([
      card({
        codigo: 'DEV-5',
        statusCard: 'Em andamento',
        abertura: '2026-12-11',
        vencimento: '2026-12-18',
        horasAteConcluir: 800,
        horasEstimadas: 3,
      }),
    ], { extrato: { em: '2026-12-07', linhas: [linha('DEV-5')] }, prazoAssumido: { 'DEV-5': '2026-12-18' } });

    expect(resultado.itens[0]).toMatchObject({ sinal: 'no_trilho' });
    expect(resultado.itens[0]?.motivo).not.toMatch(/P85|enrol/);
  });

  it('dispara idade acima do P85 só com amostra histórica de tempo até concluir', () =>
  {
    const concluida = (codigo: string): CardSnapshot => card({ codigo, situacao: 'concluido', statusCard: 'Resolvido', horasAteConcluir: 24 });
    const fotos = [foto('2026-11-01', ['DEV-A', 'DEV-B', 'DEV-C', 'DEV-D'].map(concluida))];
    const resultado = analisar([
      card({ codigo: 'DEV-7', statusCard: 'Em andamento', abertura: '2026-10-01', vencimento: '2026-12-18' }),
    ], {
      extrato: { em: '2026-12-07', linhas: [linha('DEV-7')] },
      prazoAssumido: { 'DEV-7': '2026-12-18' },
    }, { fotos });

    expect(resultado.itens[0]?.sinal).toBe('estagnacao');
    expect(resultado.itens[0]?.motivo).toMatch(/acima do P85/);
  });

  it('não cobra idade de demanda concluída e resume a lista de fechadas', () =>
  {
    const concluida = (codigo: string): CardSnapshot => card({ codigo, situacao: 'concluido', statusCard: 'Resolvido', abertura: '2026-10-01', horasAteConcluir: 24 });
    const codigos = Array.from({ length: 12 }, (_, i) => `DEV-${i + 1}`);
    const resultado = analisar(codigos.map(concluida), {}, { fotos: [foto('2026-11-01', codigos.map(concluida))] });
    expect(resultado.textos.bloqueios).toMatch(/^Nenhum bloqueio/);
    expect(resultado.textos.oQueAndou).toMatch(/^12 demandas fecharam no prazo/);
  });

  it('limpa textos antigos do diário e reconhece bloqueios em texto corrido', () =>
  {
    expect(semListaImportada('Ajuste combinado.\n\n1) Planilha do painel - lista de demandas (129 demandas)\n- Ana: DEV-1; DEV-2\n- Comentário: Priorizar suporte')).toBe('Ajuste combinado.\n\nPriorizar suporte');
    expect(bloqueiosEmTextoCorrido('DEV-1 Idade aberta de 9 d.u.. DEV-2 Idade aberta de 8 d.u..')).toBe(true);
    expect(bloqueiosEmTextoCorrido('- DEV-1: Bloqueio externo\n- DEV-2: Parado')).toBe(false);
  });

  it('não divide por zero com base vazia nem com a semana já encerrada', () =>
  {
    const vazia = analisarSemana({
      dados: dados(),
      projeto: 'DEV',
      segunda: '2026-12-07',
      gov: {},
      historico: [],
      hoje: '2026-12-11',
    });
    expect(vazia.chanceFecharPct).toBe(100);
    expect(vazia.entregasAbertas).toBe(0);
    expect(vazia.contagens).toEqual({ no_trilho: 0, travado: 0, estagnacao: 0, fora_do_plano: 0 });
    expect(vazia.auditoria.tempoCicloLittleDias).toBe(0);
    expect(vazia.qualidade.taxaRetorno).toBe(0);
    expect(Number.isFinite(vazia.chanceFecharPct)).toBe(true);
    expect(vazia.cobertura.suficiente).toBe(false);
    expect(vazia.textos.resumo).not.toMatch(/[—–]|NaN/);

    const encerrada = analisar([
      card({ codigo: 'DEV-4', statusCard: 'Em andamento', abertura: '2026-12-11' }),
    ], {}, { hoje: '2026-12-13' });
    expect(encerrada.diasUteisRestantes).toBe(0);
    expect(encerrada.chanceFecharPct).toBe(0);
    expect(Number.isFinite(encerrada.auditoria.scoreEstabilidade)).toBe(true);
    expect(encerrada.markov.origem).toBe('referencia');
    expect(encerrada.markov.texto).toMatch(/matriz de referência/i);
  });

  it('prioriza bloqueio confirmado sobre entrada fora do plano', () =>
  {
    const resultado = analisar([
      card({ codigo: 'DEV-6', statusCard: 'Em andamento', comQuem: 'com_times_internos', abertura: '2026-12-11' }),
    ], { extrato: { em: '2026-12-07', linhas: [linha('DEV-1')] } });

    expect(resultado.itens[0]).toMatchObject({ sinal: 'travado', bloqueio: 'confirmado' });
    expect(resultado.contagens.fora_do_plano).toBe(0);
  });
});
