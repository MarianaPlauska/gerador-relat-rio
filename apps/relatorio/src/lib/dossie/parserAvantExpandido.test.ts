import { describe, expect, it } from 'vitest';
import {
  calcularDiasUteisJanelaMes,
  contarDiasUteisDossie,
  descreverDiaNaoUtilBrRj,
  criarItensBaselineDevKitu,
  extrairChaveCard,
  parseCsvAvantExpandido,
} from './parserAvantExpandido.ts';
import {
  PARAMETROS_SIMULACAO_PADRAO,
  ROTULOS_ONDA_DOSSIE,
  ROTULOS_REGIME_CALENDARIO,
} from './typesDossie.ts';

describe('chave canônica e deduplicação do CSV expandido', () =>
{
  it('normaliza DEV-42 e DEV-042 para a mesma chave numérica inteira 42', () =>
  {
    expect(extrairChaveCard('DEV-42')).toEqual({ codigo: 'DEV-042', numeroUnico: 42 });
    expect(extrairChaveCard('dev-0042')).toEqual({ codigo: 'DEV-042', numeroUnico: 42 });
    expect(extrairChaveCard('DEV-359')).toEqual({ codigo: 'DEV-359', numeroUnico: 359 });
    expect(extrairChaveCard('DEV-1042')).toEqual({ codigo: 'DEV-1042', numeroUnico: 1042 });
  });

  it('deduplica linhas repetidas e classifica ondas, feriados, sem dono e vazamento P2', () =>
  {
    const csv = [
      'ID;Tipo;Abertura;Descricao;Status;Prioridade;Responsavel;Conclusao;Horas;Inicio;Vencimento;Situacao',
      'DEV-42;Kitu Sistema;01/11/2026;CAT no Hub compromisso DEZ/26;Planejado;Prioridade 1;Mariana;;4,0;01/11/2026;18/12/2026;Vence em 15d',
      'DEV-042;Kitu Sistema;01/11/2026;CAT no Hub compromisso DEZ/26 atualizado;Em andamento;Prioridade 1;Mariana Coutinho;;5,0;01/11/2026;18/12/2026;Vence em 15d',
      'DEV-359;Infraestrutura;02/12/2026;Configurar ambiente Staging;Em andamento;Prioridade 1;Rodrigo Cinelli;;6,0;02/12/2026;11/12/2026;Em execucao',
      'DEV-043;Kitu Sistema;03/11/2026;Acidente Biologico (aguardando GSH Daiane);Planejado;Prioridade 1;Rodrigo Cinelli;;4,0;03/11/2026;21/12/2026;Vence em 15d',
      'DEV-027;Kitu Sistema;10/12/2026;Davita anexar resultado exame;Planejado;Prioridade 1;Nao consta;;;01/01/2027;01/01/2027;A iniciar',
      'DEV-007;Kitu Sistema;19/10/2026;Octadesk no Kitu via API;Em execucao;Prioridade 2;Rodrigo Cinelli;;2,5;19/10/2026;01/02/2027;Em execucao',
      'DEV-065;Kitu Sistema;10/12/2026;Fluxo de exames Carnaval;Planejado;Prioridade 1;Douglas Cerqueira;;3,0;05/02/2027;11/02/2027;A iniciar',
      'DEV-999;Suporte Kitu;01/12/2026;Ajuste ja entregue;Resolvido;Prioridade 1;Douglas Cerqueira;05/12/2026;1,0;01/12/2026;05/12/2026;Concluido',
    ].join('\n');

    const resultado = parseCsvAvantExpandido(csv);
    expect(resultado.resumo.abertosImportados).toBe(6);
    expect(resultado.resumo.resolvidosIgnorados).toBe(1);
    expect(resultado.resumo.duplicados).toEqual(['DEV-042']);

    expect(resultado.mapaItens['DEV-042']?.onda).toBe('dezembro');
    expect(resultado.mapaItens['DEV-042']?.horasNominais).toBe(5);
    expect(resultado.mapaItens['DEV-359']?.onda).toBe('estabilizacao');
    expect(resultado.mapaItens['DEV-043']?.onda).toBe('espera');
    expect(resultado.mapaItens['DEV-007']?.onda).toBe('pausado_p2');
    expect(resultado.mapaItens['DEV-007']?.vazamentoP2).toBe(true);

    const dev027 = resultado.mapaItens['DEV-027'];
    expect(dev027?.onda).toBe('janeiro');
    expect(dev027?.semResponsavel).toBe(true);
    expect(dev027?.semEstimativa).toBe(true);
    expect(dev027?.diasUteis).toBe(0);
    expect(dev027?.anomaliaData).toContain('01/01/2027');

    expect(resultado.mapaItens['DEV-065']?.anomaliaData).toContain('Carnaval');
  });

  it('preserva o registro aberto do Rodrigo quando o mesmo código também aparece resolvido', () =>
  {
    const csv = [
      'ID,Tipo,Abertura,Descricao,Status,Prioridade,Responsavel,Conclusao,Horas',
      'DEV-397,Faturamento,10/12/2026 09:10,Ajuste de faturamento,Em andamento,Alta,Rodrigo Cinelli,,,',
      'DEV-397,Faturamento,11/12/2026 14:30,Ajuste de faturamento concluído por Mariana,Resolvido,Alta,Mariana Coutinho,11/12/2026,4',
    ].join('\n');

    const resultado = parseCsvAvantExpandido(csv, { incluirConcluidos: true });
    const item = resultado.mapaItens['DEV-397'];

    expect(item?.modulo).toBe('Faturamento');
    expect(item?.titulo).toBe('Ajuste de faturamento');
    expect(item?.statusOriginal).toBe('Em andamento');
    expect(item?.responsavel).toBe('Rodrigo Cinelli');
  });

  it('guarda a descrição inteira só quando ela diz mais do que o título', () =>
  {
    const csv = [
      'ID,Tipo,Abertura,Descricao,Status,Prioridade,Responsavel,Conclusao,Horas',
      'DEV-911,Kitu Sistema,10/12/2026 09:10,"Criar a tela fictícia de contratos',
      '',
      '1. Listar os contratos',
      '2. Filtrar por mês",Novo,Alta,Ana Souza,,',
      'DEV-912,Kitu Sistema,10/12/2026 09:10,Trocar o rótulo do botão,Novo,Alta,Ana Souza,,',
    ].join('\n');
    const { mapaItens } = parseCsvAvantExpandido(csv);
    expect(mapaItens['DEV-911']?.titulo).toBe('Criar a tela fictícia de contratos');
    expect(mapaItens['DEV-911']?.descricao).toBe('Criar a tela fictícia de contratos\n\n1. Listar os contratos\n2. Filtrar por mês');
    expect(mapaItens['DEV-912']).not.toHaveProperty('descricao');
  });

  it('usa a abertura mais recente para desempatar dois registros ainda abertos', () =>
  {
    const csv = [
      'ID,Tipo,Abertura,Descricao,Status,Prioridade,Responsavel,Conclusao,Horas',
      'DEV-398,Faturamento,10/12/2026 09:10,Versão anterior,Em andamento,Alta,Rodrigo Cinelli,,,,',
      'DEV-398,Faturamento,10/12/2026 09:11,Versão atual,Planejado,Alta,Mariana Coutinho,,,,',
    ].join('\n');

    const resultado = parseCsvAvantExpandido(csv);
    const item = resultado.mapaItens['DEV-398'];

    expect(item?.statusOriginal).toBe('Planejado');
    expect(item?.responsavel).toBe('Mariana Coutinho');
  });

  it('lê CSV real do AVANT com Horas vazias nos abertos, extrai prazos contextuais e nunca zera horas', () =>
  {
    const csvReal = [
      'ID,Time,Abertura,Solicitante,Tipo,Descricao,Status,Prioridade,Responsavel,Conclusao,Horas,Solucao,Satisfacao',
      'DEV-101,DEV,10/11/2026 09:00,,Kitu Sistema,Entrega historica 1,Resolvido,Crítica,Mariana Coutinho,14/11/2026,6,ok,5',
      'DEV-102,DEV,11/11/2026 09:00,,Kitu Sistema,Entrega historica 2,Resolvido,Normal,Douglas Cerqueira,15/11/2026,4,ok,5',
      'DEV-103,DEV,12/11/2026 09:00,,Suporte Kitu,Chamado historico,Resolvido,Alta,Rodrigo Cinelli,12/11/2026,2,ok,5',
      'DEV-343,DEV,26/11/2026 10:00,,Kitu Sistema,"Criação do agendamento automático — data fixada em 10/12/26",Em andamento,Crítica,Mariana Coutinho,,,,',
      'DEV-289,DEV,04/12/2026 14:20,,Suporte Kitu,Erro cadastro de funcionários SST-124,Em andamento,Alta,Douglas Cerqueira,,,,',
      'DEV-310,DEV,05/12/2026 11:00,,Kitu Sistema,Relatório gerencial JAN/27,Planejado,Normal,Rodrigo Cinelli,,,,',
      'DEV-079,DEV,01/12/2026 08:30,,Kitu Sistema,SLA controlar ações futuras,Planejado · começa 22/03/27,Baixa,Mariana Coutinho,,,,',
    ].join('\n');

    const parsed = parseCsvAvantExpandido(csvReal, { dataReferencia: '2026-12-08' });
    expect(parsed.resumo.resolvidosIgnorados).toBe(3);
    expect(parsed.resumo.abertosImportados).toBe(4);
    expect(parsed.resumo.horasTotaisAtivas).toBeGreaterThanOrEqual(10);

    expect(parsed.mapaItens['DEV-343']?.onda).toBe('dezembro');
    expect(parsed.mapaItens['DEV-343']?.vencimento).toBe('2026-12-10');
    expect(parsed.mapaItens['DEV-343']?.compromissoDezembro).toBe(true);
    expect(parsed.mapaItens['DEV-343']?.horasNominais).toBeGreaterThan(0);

    expect(parsed.mapaItens['DEV-289']?.onda).toBe('dezembro');
    expect(parsed.mapaItens['DEV-289']?.referenciaSst).toBe('SST-124');
    expect(parsed.mapaItens['DEV-289']?.horasNominais).toBeGreaterThan(0);

    expect(parsed.mapaItens['DEV-310']?.onda).toBe('janeiro');
    expect(parsed.mapaItens['DEV-310']?.vencimento).toBe('2027-01-20');

    expect(parsed.mapaItens['DEV-079']?.onda).toBe('pausado_p2');
    expect(parsed.mapaItens['DEV-079']?.inicio).toBe('2027-03-22');
  });
});

describe('calendário útil BR/RJ', () =>
{
  it('calcula exatamente os dias úteis de Dez/26 (a partir de 11/12) e Jan/27', () =>
  {
    expect(calcularDiasUteisJanelaMes('2026-12', '2026-12-11', { ...PARAMETROS_SIMULACAO_PADRAO, regime: 'recesso_21_31' })).toBe(6);
    expect(calcularDiasUteisJanelaMes('2026-12', '2026-12-11', { ...PARAMETROS_SIMULACAO_PADRAO, regime: 'recesso_24_31' })).toBe(9);
    expect(calcularDiasUteisJanelaMes('2026-12', '2026-12-11', { ...PARAMETROS_SIMULACAO_PADRAO, regime: 'sem_24_25_31' })).toBe(12);
    expect(calcularDiasUteisJanelaMes('2026-12', '2026-12-11', { ...PARAMETROS_SIMULACAO_PADRAO, regime: 'so_natal' })).toBe(14);

    expect(calcularDiasUteisJanelaMes('2027-01', '2027-01-01', { ...PARAMETROS_SIMULACAO_PADRAO, incluirFeriadoRj: true })).toBe(19);
    expect(calcularDiasUteisJanelaMes('2027-01', '2027-01-01', { ...PARAMETROS_SIMULACAO_PADRAO, incluirFeriadoRj: false })).toBe(20);
  });

  it('desconta São Sebastião (20/01/2027) e Carnaval (08 e 09/02/2027)', () =>
  {
    expect(contarDiasUteisDossie('2027-01-20', '2027-01-20', { incluirFeriadoRj: true })).toBe(0);
    expect(contarDiasUteisDossie('2027-01-20', '2027-01-20', { incluirFeriadoRj: false })).toBe(1);
    expect(contarDiasUteisDossie('2027-02-08', '2027-02-10', { incluirFeriadoRj: true })).toBe(1);
  });

  it('desconta um recesso informado fora dos quatro presets', () =>
  {
    expect(descreverDiaNaoUtilBrRj('2026-12-22', { recesso: { inicio: '2026-12-22', fim: '2026-12-23' } })).toBe('Recesso informado');
    expect(contarDiasUteisDossie('2026-12-21', '2026-12-23', { regime: 'so_natal', recesso: { inicio: '2026-12-22', fim: '2026-12-23' }, considerarRecesso: true })).toBe(1);
  });
});

describe('integridade de texto sem travessões e baseline DEV/KITU', () =>
{
  it('não contém travessões (— ou –) nos rótulos nem nos itens baseline', () =>
  {
    const baseline = criarItensBaselineDevKitu();
    expect(baseline.itens.length).toBe(21);
    const tudo = JSON.stringify({
      baseline: baseline.itens,
      ondas: ROTULOS_ONDA_DOSSIE,
      regimes: ROTULOS_REGIME_CALENDARIO,
    });
    expect(tudo).not.toMatch(/[—–]/);
  });
});
