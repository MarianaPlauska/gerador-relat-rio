import { lerCsvDemandas } from '@supervisao/core';
import { describe, expect, it } from 'vitest';
import { converterCardsSnapshotParaItensDossie, parseCsvAvantExpandido } from './parserAvantExpandido.ts';
import { janelasDasOndas, mudancasDoPrazo, ondaExecutivaDoItem } from './pdfVetorial/ondas.ts';
import { PARAMETROS_SIMULACAO_PADRAO, type ItemDossie } from './typesDossie.ts';
import { comPrazoDoAvant, prazoDoCard } from '../prazoAvant.ts';

const hoje = '2026-12-30';
const parametros = { ...PARAMETROS_SIMULACAO_PADRAO, periodoFim: '2027-03-31' };
const csv = [
  'ID,Time,Abertura,Solicitante,Tipo,Descricao,Status,Prioridade,Responsavel,Conclusao,Horas,Solucao,Satisfacao',
  'DEV-901,DEV,06/01/2027 09:00,,Kitu Sistema,"⚑ Módulo de teste (compromisso DEZ/26). Entregar até 30/11/26",Planejado,Normal,Ana Teste,,,,',
  'DEV-902,DEV,10/02/2027 09:00,,Kitu Sistema,Tela de exemplo,Novo,Normal,Ana Teste,,,,',
  'DEV-903,DEV,26/11/2026 09:00,,Kitu Sistema,Rotina de exemplo,Em andamento,Alta,Bruno Teste,,,,',
  'DEV-904,DEV,04/01/2027 09:00,,Suporte Kitu,"Sugestão de melhoria · Kitu Sistema › Faturamento\n\nDescrição do solicitante:\nPessoal, conforme conversamos, tirar o nome da aba “Aguardando retorno”. Depois avisar.",Novo,Baixa,Bruno Teste,,,,',
  'DEV-905,DEV,10/12/2026 09:00,,Kitu Sistema,"Integração de teste, prazo 20/01/27, aguardando cliente",Novo,Normal,Ana Teste,,,,',
  'DEV-906,DEV,01/12/2026 09:00,,Kitu Sistema,Tarefa fechada,Resolvido,Normal,Ana Teste,03/12/2026,2,,',
].join('\n');
const prazos = { 'DEV-901': '2027-01-06', 'DEV-902': '2027-02-10', 'DEV-903': '2026-11-26', 'DEV-904': '2027-01-04', 'DEV-905': '2027-01-20' };

describe('prazo vindo do AVANT', () =>
{
  const lidos = lerCsvDemandas(csv, { prefixo: 'DEV', pessoas: [], hoje }).cards;

  it('toda tarefa aberta sai com data, e a data remarcada vence a do texto', () =>
  {
    const cards = comPrazoDoAvant(lidos, { hoje });
    expect(Object.fromEntries(cards.filter((c) => c.codigo !== 'DEV-906').map((c) => [c.codigo, c.previsao]))).toEqual(prazos);
    expect(cards.find((c) => c.codigo === 'DEV-906')?.previsao).toBeUndefined();
  });

  it('prazo digitado à mão e coluna de prazo valem mais que a data planejada', () =>
  {
    const card = lidos.find((c) => c.codigo === 'DEV-901')!;
    expect(prazoDoCard({ ...card, previsao: '2027-02-01' })).toBe('2027-02-01');
    expect(prazoDoCard({ ...card, vencimento: '2027-01-29' })).toBe('2027-01-29');
    expect(prazoDoCard({ ...card, origens: ['card'] })).toBe('2026-11-30');
  });

  it.each([
    ['registro do Diário', () => converterCardsSnapshotParaItensDossie(lidos, [], { parametros, dataReferencia: hoje })],
    ['arquivo CSV', () => parseCsvAvantExpandido(csv, { parametros, dataReferencia: hoje })],
  ])('o dossiê criado de %s usa as mesmas datas e só separa quem espera de verdade', (_, criar) =>
  {
    const { mapaItens } = criar();
    expect(Object.fromEntries(Object.values(mapaItens).map((i) => [i.codigo, i.vencimento]))).toEqual(prazos);
    expect(Object.fromEntries(Object.values(mapaItens).map((i) => [i.codigo, i.onda]))).toEqual({
      'DEV-901': 'janeiro', 'DEV-902': 'janeiro', 'DEV-903': 'dezembro', 'DEV-904': 'janeiro', 'DEV-905': 'espera',
    });
    expect(mapaItens['DEV-901']!.compromissoDezembro).toBeUndefined();
    expect(mapaItens['DEV-904']!.titulo).toBe('Faturamento: Tirar o nome da aba “Aguardando retorno”');
  });

  it('mudar o prazo leva a tarefa para a janela da data nova', () =>
  {
    const { mapaItens } = parseCsvAvantExpandido(csv, { parametros, dataReferencia: hoje });
    const base = { parametros, dataReferencia: hoje };
    const janela = (codigo: string, data: string) =>
    {
      const item = { ...mapaItens[codigo]!, ...mudancasDoPrazo(mapaItens[codigo]!, data, base) } as ItemDossie;
      expect(item.vencimento).toBe(data);
      expect(item.inicio! <= data).toBe(true);
      return [item.onda, ondaExecutivaDoItem(item, janelasDasOndas(base))];
    };
    expect(janela('DEV-903', '2027-01-07')).toEqual(['janeiro', 'VIRADA']);
    expect(janela('DEV-903', '2027-01-15')).toEqual(['janeiro', 'MEIO_JAN']);
    expect(janela('DEV-902', '2026-12-31')).toEqual(['dezembro', 'DEZ']);
    expect(janela('DEV-905', '2027-03-10')).toEqual(['janeiro', 'Q1']);
    expect(janela('DEV-901', '2027-05-03')).toEqual(['pausado_p2', 'Q1']);
  });
});
