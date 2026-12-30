import { describe, expect, it } from 'vitest';
import { calcularCargaComMudancas } from './agenteDecisao.ts';
import { analisarPeriodo, contarTempo, resumoDiretoDoPeriodo, type DossieAnalise } from './analisePeriodo.ts';
import { montarHistorico, tempoQueCobre } from './historicoDossie.ts';
import { PARAMETROS_SIMULACAO_PADRAO, type ItemDossie } from './typesDossie.ts';

const item = (codigo: string, extra: Partial<ItemDossie> = {}): ItemDossie => ({
  codigo, numeroUnico: Number(codigo.slice(4)), titulo: `Tarefa ${codigo}`, modulo: 'Kitu Sistema', onda: 'dezembro',
  prioridadeOriginal: 'Normal', statusOriginal: 'Novo', responsavel: 'Ana Teste', horasNominais: 4, vencimento: '2026-12-18', ...extra,
});

function dossie(itens: ItemDossie[], extra: Partial<DossieAnalise> = {}): DossieAnalise
{
  return {
    itens: Object.fromEntries(itens.map((i) => [i.codigo, i])),
    ordemCodigos: itens.map((i) => i.codigo),
    parametros: { ...PARAMETROS_SIMULACAO_PADRAO, periodoFim: '2027-01-31' },
    equipe: [{ id: 'a', nome: 'Ana Teste', horasSemanais: 40 }, { id: 'b', nome: 'Bruno Teste', horasSemanais: 30 }],
    dataReferencia: '2026-12-11',
    ...extra,
  };
}

const grupos = (d: DossieAnalise) => Object.fromEntries(analisarPeriodo(d).grupos.map((g) => [g.id, g.pessoas.flatMap((p) => p.tarefas.map((t) => t.codigo))]));

describe('análise do período', () =>
{
  it('conta os dias: calendário menos fim de semana menos recesso e feriado', () =>
  {
    const conta = contarTempo(dossie([]));
    expect(conta.diasCalendario - conta.fimDeSemana - conta.folgas).toBe(conta.diasUteis);
    expect(conta).toMatchObject({ diasCalendario: 52, fimDeSemana: 16, folgas: 8, diasUteis: 28, diasLivres: 20 });
    expect(conta.porMes.map((m) => m.dias).reduce((a, b) => a + b)).toBe(28);
  });

  it('tempo seguro é o que cobre 85% das entregas em fila', () =>
  {
    expect(tempoQueCobre([20, 1, 2, 3, 4, 5, 6, 7, 8, 9], 85)).toBe(9);
    const historico = montarHistorico([
      ...[2, 4, 6, 8, 100].map((horas) => ({ responsavel: 'Ana Teste', concluida: true, horas, tipo: 'Suporte Kitu' })),
      { responsavel: 'Bruno Teste', concluida: true, horas: 72, tipo: 'Kitu Sistema' },
      { responsavel: 'Bruno Teste', concluida: false, tipo: 'Kitu Sistema' },
    ])!;
    expect(historico).toMatchObject({ total: 7, entregues: 6, suporte: 5, horasComum: 6, horasSeguras: 100 });
    expect(historico.pessoas[1]).toEqual({ nome: 'Bruno Teste', entregues: 1, horasComum: 72 });
    expect(montarHistorico([{ responsavel: 'Ana', concluida: false, tipo: '' }])).toBeUndefined();
  });

  it('separa o que fica, o que é adiantado, o que é adiado e o que espera', () =>
  {
    const d = dossie([
      item('DEV-001', { prioridadeOriginal: 'Crítica' }),
      item('DEV-002', { vencimento: '2027-01-20' }),
      item('DEV-003', { onda: 'janeiro', ondaPlanejada: 'MEIO_JAN', vencimento: '2027-01-15', vencimentoOriginal: '2026-12-15' }),
      item('DEV-004', { onda: 'janeiro', vencimento: '2027-01-15' }),
      item('DEV-005', { onda: 'espera', bloqueioExterno: 'Comercial' }),
      item('DEV-006', { situacao: 'concluida' }),
    ]);
    expect(grupos(d)).toEqual({ agora: ['DEV-001'], adiantar: ['DEV-002'], 'adiar-MEIO_JAN': ['DEV-003'], 'manter-MEIO_JAN': ['DEV-004'], espera: ['DEV-005'] });
    expect(analisarPeriodo(d).precisaMexer).toBe(true);
  });

  it('cada tarefa leva o próprio prazo; data fora da janela vira o limite dela', () =>
  {
    const prazos = (d: DossieAnalise) => Object.fromEntries(analisarPeriodo(d).grupos.flatMap((g) => g.pessoas.flatMap((p) => p.tarefas.map((t) => [t.codigo, t.prazo]))));
    const semData = item('DEV-005', { onda: 'espera', bloqueioExterno: 'Comercial' });
    delete semData.vencimento;
    expect(prazos(dossie([
      item('DEV-001'),
      item('DEV-002', { vencimento: '2026-12-04' }),
      item('DEV-003', { onda: 'janeiro', ondaPlanejada: 'MEIO_JAN', vencimento: '2026-12-15' }),
      item('DEV-004', { onda: 'janeiro', vencimento: '2027-01-15' }),
      semData,
      item('DEV-006', { onda: 'espera', bloqueioExterno: 'Comercial', vencimento: '2027-01-20' }),
    ]))).toEqual({ 'DEV-001': '18/12', 'DEV-002': 'Venceu 04/12', 'DEV-003': 'Até 22/01', 'DEV-004': '15/01', 'DEV-005': 'Sem data', 'DEV-006': '20/01' });
    expect(prazos(dossie([item('DEV-001', { vencimento: '2026-12-30' })], { dataReferencia: '2026-12-30' }))).toEqual({ 'DEV-001': 'Era 30/12' });
  });

  it('diz que cabe quando ninguém passa do limite e nada muda de data', () =>
  {
    const analise = analisarPeriodo(dossie([item('DEV-001')]));
    expect(analise.precisaMexer).toBe(false);
    expect(analise.motivos.at(-1)!.titulo).toBe('O que está aberto cabe no período');
    expect(analise.equipe[0]).toMatchObject({ horasPeriodo: 224, horasLivres: 156.8, horasAbertas: 10, abertas: 1 });
  });

  it('no recesso manda remarcar em vez de fechar, contando do primeiro dia de trabalho', () =>
  {
    const analise = analisarPeriodo(dossie([item('DEV-001', { vencimento: '2026-12-30' })], { dataReferencia: '2026-12-30' }));
    expect(analise.grupos[0]).toMatchObject({ id: 'remarcar', fazer: 'Remarcar', prazo: 'A partir de 04/01' });
    expect(analise.precisaMexer).toBe(true);
    expect(analise.motivos.at(-1)!.texto).toContain('1 tarefa está marcada para dezembro, que não tem mais dia útil.');
    expect(analise.parteA.titulo).toBe('Parte A: retomar em janeiro (04/01 a 08/01)');
    expect(analise.parteA.linhas[0]).toContain('depois de 08/01');
  });

  it('avisa quando a janela não comporta o que foi marcado e quando as horas são estimadas', () =>
  {
    const cheia = dossie(Array.from({ length: 12 }, (_, i) => item(`DEV-0${10 + i}`, { onda: 'janeiro', vencimento: '2027-01-05', horasNominais: 16, origemHoras: i ? 'estimada' : 'informada' })), { dataReferencia: '2026-12-30' });
    const analise = analisarPeriodo(cheia);
    const [grupo] = analise.grupos;
    expect(grupo).toMatchObject({ id: 'manter-VIRADA' });
    expect(grupo!.motivo).toMatch(/^Não cabe tudo: 12 tarefas somam 480h para 49h livres\. A equipe costuma fechar \d+ nesse tempo\./);
    expect(analise.precisaMexer).toBe(true);
    expect(analise.motivos.at(-1)!.texto).toContain('11 de 12 tarefas estão sem horas no AVANT');
    expect(resumoDiretoDoPeriodo(cheia, analise, 50)).toContain('De 01/01 a 08/01 há 12 tarefas marcadas, 980% do que cabe.');
    const comConcluida = { ...cheia, itens: { ...cheia.itens, 'DEV-010': { ...cheia.itens['DEV-010']!, situacao: 'concluida' as const, concluida: true } } };
    expect(resumoDiretoDoPeriodo(comConcluida, analisarPeriodo(comConcluida), 50)).toContain('há 11 tarefas marcadas');
    expect(analisarPeriodo(comConcluida).grupos[0]!.motivo).toMatch(/^Não cabe tudo: 11 tarefas/);
    const vencida = analisarPeriodo(dossie([item('DEV-001', { vencimento: '2026-11-20' })], { dataReferencia: '2026-12-30' }));
    expect(vencida.grupos[0]!.motivo).toContain('1 está com data que já passou: marcar a nova.');
    expect(vencida.motivos.at(-1)!.texto).not.toContain('não tem mais dia útil');
  });

  it('fora de dezembro o limite de horas é o do mês, não o de uma semana', () =>
  {
    const dezembro = calcularCargaComMudancas(dossie([]), new Map())[0]!;
    const janeiro = calcularCargaComMudancas(dossie([], { dataReferencia: '2027-01-04' }), new Map())[0]!;
    expect(dezembro).toMatchObject({ semanas: 1, capacidadeSaudavelHoras: 28 });
    expect(janeiro.semanas).toBe(19 / 5);
    expect(janeiro.capacidadeSaudavelHoras).toBe(106.4);
  });

  it('não usa travessão nem cita o que não existe', () =>
  {
    const analise = analisarPeriodo(dossie([]));
    const texto = JSON.stringify(analise);
    expect(texto).not.toMatch(/[—–]|undefined|NaN/);
    expect(analise.grupos).toEqual([]);
    expect(analise.parteA.linhas).toHaveLength(3);
    expect(analise.parteB.linhas).toHaveLength(4);
  });
});
