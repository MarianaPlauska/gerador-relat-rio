import { describe, expect, it } from 'vitest';
import type { CardSnapshot, Pessoa, Snapshot } from '@supervisao/core';
import type { ExtratoSemana } from '../armazenamento.ts';
import
{
  CONFIG_PADRAO, calibracao, capacidadeComBuffer, categoriaDoTipo, estatisticas, fechamentoDaSemana, novoPrazoSugerido,
  radar48h, rightSizing, scriptRenegociacao, slePorTipo, sugerirPrazoSLE, wipPorPessoa,
} from './motorFluxo.ts';

const card = (codigo: string, extra: Partial<CardSnapshot> = {}): CardSnapshot => ({ codigo, responsaveis: ['rod'], origens: ['demandas'], ...extra });
const foto = (data: string, cards: CardSnapshot[]): Snapshot => ({ data, cards, totais: {} } as unknown as Snapshot);
const rodrigo: Pessoa = { id: 'rod', nome: 'Rodrigo', capacidadeHorasSemana: 40 };
const resolvido = (codigo: string, tipo: string, abertura: string, concluidoEm: string, horas = 10) =>
  card(codigo, { sistema: tipo, statusCard: 'Resolvido', abertura, concluidoEm, horasAteConcluir: horas });

describe('estatísticas', () =>
{
  it('P50, P75, P85 por interpolação linear, média e desvio amostral', () =>
  {
    expect(estatisticas([10, 2, 8, 4, 6])).toEqual({ n: 5, p50: 6, p75: 8, p85: 8.8, media: 6, desvio: 3.2 });
  });

  it('separa o tipo pelo texto do CSV', () =>
  {
    expect(categoriaDoTipo('Suporte Kitu')).toBe('suporte');
    expect(categoriaDoTipo('Kitu Sistema')).toBe('sistema');
    expect(categoriaDoTipo('Melhoria')).toBe('outros');
  });
});

describe('SLE por tipo', () =>
{
  // dias úteis da abertura (segunda 02/11) à conclusão: 1, 2, 1 (mesmo dia conta 1), 3, 5
  const suporte = [
    resolvido('DEV-1', 'Suporte Kitu', '2026-11-02', '2026-11-03', 20),
    resolvido('DEV-2', 'Suporte Kitu', '2026-11-02', '2026-11-04', 44),
    resolvido('DEV-3', 'Suporte Kitu', '2026-11-02', '2026-11-02', 3),
    resolvido('DEV-4', 'Suporte Kitu', '2026-11-02', '2026-11-05', 70),
    resolvido('DEV-5', 'Suporte Kitu', '2026-11-02', '2026-11-09', 170),
  ];
  const fotos = [
    foto('2026-11-06', [...suporte.slice(0, 3), resolvido('DEV-9', 'Kitu Sistema', '2026-11-02', '2026-11-06')]),
    // DEV-1 repetido na foto seguinte conta uma vez só
    foto('2026-11-13', [...suporte, card('DEV-8', { sistema: 'Suporte Kitu', statusCard: 'Em andamento' })]),
  ];
  const sle = slePorTipo(fotos);

  it('usa o histórico quando o tipo tem amostra mínima', () =>
  {
    expect(sle.suporte.fonte).toBe('historico');
    expect(sle.suporte.n).toBe(5);
    expect(sle.suporte.dias).toMatchObject({ p50: 2, p85: 3.8 });
    expect(sle.suporte.p85Dias).toBe(4);
    expect(sle.suporte.horas).toMatchObject({ p50: 44, n: 5 });
  });

  it('cai no padrão configurável quando o histórico é pequeno', () =>
  {
    expect(sle.sistema).toMatchObject({ fonte: 'padrao', n: 1, p50Dias: 4, p85Dias: 5 });
  });

  it('prazo sugerido no P85 conta só dias úteis', () =>
  {
    // sexta 06/11 + 4 dias úteis = quinta 12/11
    expect(sugerirPrazoSLE('Suporte Kitu', '2026-11-06', sle)).toBe('2026-11-12');
    // 20/11 é feriado: quinta 19/11 + 5 dias úteis pula a sexta
    expect(sugerirPrazoSLE('Kitu Sistema', '2026-11-19', sle)).toBe('2026-11-27');
  });
});

describe('buffer e WIP', () =>
{
  const abertas = [
    card('DEV-10', { sistema: 'Kitu Sistema', horasEstimadas: 20, statusCard: 'Em andamento' }),
    card('DEV-11', { sistema: 'Kitu Sistema', horasEstimadas: 10, statusCard: 'Em andamento' }),
    card('DEV-12', { sistema: 'Suporte Kitu', horasEstimadas: 4, statusCard: 'Em andamento' }),
    card('DEV-13', { sistema: 'Kitu Sistema', horasEstimadas: 8, statusCard: 'Resolvido' }),
  ];

  it('divide 70/30 e acusa risco quando o planejado passa da faixa planejável', () =>
  {
    const c = capacidadeComBuffer(rodrigo, abertas.slice(0, 3), CONFIG_PADRAO);
    expect(c).toMatchObject({ capacidade: 40, planejavel: 28, buffer: 12, planejado: 30, suporte: 4, risco: true });
  });

  it('buffer por pessoa substitui o padrão', () =>
  {
    const c = capacidadeComBuffer(rodrigo, abertas.slice(0, 3), { ...CONFIG_PADRAO, bufferPorPessoa: { rod: 20 } });
    expect(c).toMatchObject({ planejavel: 32, risco: false });
  });

  it('conta só o que está em andamento e não resolvido', () =>
  {
    const [w] = wipPorPessoa(abertas, [rodrigo], 2);
    expect(w).toMatchObject({ wip: 3, limite: 2, alerta: 'WIP 3/2: risco de troca de contexto' });
    expect(wipPorPessoa(abertas.slice(0, 2), [rodrigo], 2)[0]!.alerta).toBeUndefined();
  });
});

describe('fatiamento', () =>
{
  const sle = slePorTipo([]);
  it('acima de 5 dias úteis ou etapa acima de 8h', () =>
  {
    expect(rightSizing(card('DEV-20', { horasEstimadas: 48 }), sle, CONFIG_PADRAO).fatiar).toBe(true);
    expect(rightSizing(card('DEV-21', { horasEstimadas: 16, etapas: [{ ordem: 1, nome: 'Back', situacao: 'nao_iniciada', horasEstimadas: 10 }] }), sle, CONFIG_PADRAO).motivos)
      .toEqual(['Etapa "Back" com 10h, acima de 8h']);
    expect(rightSizing(card('DEV-22', { horasEstimadas: 16 }), sle, CONFIG_PADRAO).fatiar).toBe(false);
  });
});

describe('radar das 48h', () =>
{
  const etapas = (feitas: number) => Array.from({ length: 4 }, (_, i) => ({ ordem: i, nome: `E${i}`, situacao: i < feitas ? 'concluida' as const : 'nao_iniciada' as const }));
  const cards = [
    card('DEV-30', { sistema: 'Kitu Sistema', previsao: '2026-11-06', etapas: etapas(1) }),
    card('DEV-31', { sistema: 'Kitu Sistema', previsao: '2026-11-06', etapas: etapas(3) }),
    card('DEV-32', { sistema: 'Kitu Sistema', previsao: '2026-11-10', etapas: etapas(0) }),
    card('DEV-33', { sistema: 'Kitu Sistema', previsao: '2026-11-05', etapas: etapas(3) }),
    card('DEV-40', { sistema: 'Suporte Kitu', prioridadeCard: 'Crítica', abertura: '2026-11-03', horasEstimadas: 6 }),
  ];

  it('pega prazo em até 2 dias úteis com menos de 50% ou suporte crítico da mesma pessoa', () =>
  {
    const semSuporte = radar48h(cards.slice(0, 4), '2026-11-02', '2026-11-04');
    expect(semSuporte.map((r) => r.card.codigo)).toEqual(['DEV-30']);
    const comSuporte = radar48h(cards, '2026-11-02', '2026-11-04');
    expect(comSuporte.map((r) => r.card.codigo)).toEqual(['DEV-33', 'DEV-30', 'DEV-31']);
    expect(comSuporte[0]).toMatchObject({ chamadosCriticos: 1, horasSuporte: 6 });
  });

  it('prazo assumido no plano vale mais que o do CSV', () =>
  {
    expect(radar48h(cards.slice(0, 4), '2026-11-02', '2026-11-04', { 'DEV-30': '2026-11-20' }).length).toBe(0);
  });

  it('novo prazo pelo ritmo diário e texto da renegociação', () =>
  {
    // 12h a 8h por dia = 2 dias úteis depois de sexta 06/11
    expect(novoPrazoSugerido('2026-11-06', 12, 40)).toBe('2026-11-10');
    const texto = scriptRenegociacao({ gestor: 'Ana', codigo: 'DEV-30', prazo: '2026-11-06', chamados: 2, horas: 12, novaData: '2026-11-10', pausar: 'DEV-32' });
    expect(texto).toContain('card DEV-30 (previsto para 06/11)');
    expect(texto).toContain('entraram 2 chamados críticos de Suporte Kitu que consumiram 12h');
    expect(texto).toContain('(1) Seguro o DEV-30 para entregar em 10/11; ou (2) Mantenho para 06/11 e pauso o DEV-32 até lá.');
  });
});

describe('fechamento e calibração', () =>
{
  const linha = (codigo: string, prazo: string) => ({ codigo, titulo: codigo, responsavel: 'Rodrigo', prioridade: '-', status: '-', porque: '', etapas: '-', horas: 8, prazo, motivos: [] });
  const extrato: ExtratoSemana = { em: '2026-11-02', linhas: [linha('A', '2026-11-05'), linha('B', '2026-11-04'), linha('C', '2026-11-03'), linha('D', '2026-11-20')] };
  const sexta = [
    card('A', { statusCard: 'Resolvido', concluidoEm: '2026-11-04' }),
    card('B', { statusCard: 'Resolvido', concluidoEm: '2026-11-06' }),
    card('C', { statusCard: 'Em andamento' }),
    card('D', { statusCard: 'Em andamento' }),
  ];
  const gov = {
    renegociacoes: { B: { em: '2026-11-03T09:00', prazoNovo: '2026-11-06', chamadosCriticos: 1, horasSuporte: 6, mensagem: '' } },
    fechamento: { A: { voltouPr: true }, C: { motivo: 'suporte_critico' as const } },
  };

  it('no prazo, renegociado, fora do prazo e em aberto', () =>
  {
    const f = fechamentoDaSemana(extrato, sexta, gov, '2026-11-06', 75);
    expect(f.linhas.map((l) => l.noPrazo)).toEqual(['sim', 'renegociado', 'nao', 'aberto']);
    expect(f.kpis).toEqual({ prazoPct: 67, meta: 75, qualidadeAparente: 100, qualidadeReal: 50, renegociacoes: 1, protecaoPct: 100 });
  });

  it('motivo repetido em 2 semanas seguidas vira recomendação', () =>
  {
    const governanca = { '2026-10-26': { fechamento: { X: { motivo: 'suporte_critico' as const } } }, '2026-11-02': gov };
    expect(calibracao(governanca, '2026-11-02', CONFIG_PADRAO)).toEqual([{
      motivo: 'suporte_critico',
      semanas: ['2026-10-26', '2026-11-02'],
      recomendacao: 'Suporte crítico desviou o prazo 2 semanas seguidas. Aumentar o buffer para 35%.',
    }]);
    expect(calibracao({ '2026-11-02': gov }, '2026-11-02', CONFIG_PADRAO)).toEqual([]);
  });
});
