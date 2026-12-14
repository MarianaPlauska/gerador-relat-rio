import { describe, expect, it } from 'vitest';
import { criarItensBaselineDevKitu } from '../dossie/parserAvantExpandido.ts';
import { EQUIPE_PADRAO_DEV, PARAMETROS_SIMULACAO_PADRAO } from '../dossie/typesDossie.ts';
import { analisarAnotacoesGestao, lerAjusteParametros, normalizarAnotacao } from './parserAnotacoesGestao.ts';

// Anotação literal da gestão, com as quebras de linha e parênteses abertos do jeito que chegou.
const ANOTACAO_BRUTA = `MEXER:
Adiantar para
agora
Mariana: DEV-020 (Múltiplos
CNPJs Davita)
Rodrigo: DEV-397
(Renovação/faturamento
COPIAR OS EXAMES TMB COM A PARAMETRIZAÇÃO DE ASO, SAIR NO ADM. DEMI. MAS FAZER A VALIDAÇÃO DE "OK"
resgatar informações e salvar ela?
FATURAMENTO
Mariana: DEV-176 (API Octadesk) - 1 TRI
Deixar para a
virada
Rodrigo: DEV-112 (Resultado
exames ficha) - MARZANO ENVIAR MATERIAL
Douglas: DEV-045 (Vacinas), DEV
049 (Ponto focal
DEV-043
(Acidente Biológico) - MEIO DE JANEIRO
`;

const dossie = () => ({
  itens: criarItensBaselineDevKitu(PARAMETROS_SIMULACAO_PADRAO).mapaItens,
  parametros: PARAMETROS_SIMULACAO_PADRAO,
  equipe: EQUIPE_PADRAO_DEV,
  dataReferencia: '2026-12-11',
});

const analisar = () => analisarAnotacoesGestao(ANOTACAO_BRUTA, dossie(), { estimativasHoras: { 'DEV-397': 8 } });

describe('parserAnotacoesGestao', () =>
{
  it('repara quebras abruptas de linha', () =>
  {
    const t = normalizarAnotacao('DEV\n049\nAdiantar para\nagora\nDEV 7');
    expect(t).toBe('DEV-049\nAdiantar para agora\nDEV-007');
  });

  it('extrai exatamente os 7 cards da anotação bruta com dono e janela', () =>
  {
    const r = analisar();
    const resumo = r.movimentos
      .filter((m) => m.origem === 'anotacao')
      .map((m) => [m.codigo, m.responsavel, m.origemDono, m.depois]);
    expect(resumo).toEqual([
      ['DEV-020', 'Mariana Coutinho', 'anotacao', 'DEZ_IMEDIATO'],
      ['DEV-397', 'Rodrigo Cinelli', 'anotacao', 'DEZ_IMEDIATO'],
      ['DEV-176', 'Mariana Coutinho', 'anotacao', 'Q1_2027'],
      ['DEV-112', 'Rodrigo Cinelli', 'anotacao', 'VIRADA_DEZ_JAN'],
      ['DEV-045', 'Douglas Cerqueira', 'anotacao', 'VIRADA_DEZ_JAN'],
      ['DEV-049', 'Douglas Cerqueira', 'anotacao', 'VIRADA_DEZ_JAN'],
      ['DEV-043', 'Rodrigo Cinelli', 'dossie', 'MEIO_JAN_27'],
    ]);
    expect(r.cards).toHaveLength(7);
    expect(r.linhasIgnoradas).toEqual([]);

    const porCodigo = Object.fromEntries(r.cards.map((c) => [c.codigo, c]));
    expect(porCodigo['DEV-176']!.origemAncora).toBe('linha');
    expect(porCodigo['DEV-043']!.origemAncora).toBe('continuacao');
    expect(porCodigo['DEV-043']!.dono).toBeUndefined();
  });

  it('captura escopo, regra de negócio, dúvida e bloqueio externo em linhas de continuação', () =>
  {
    const r = analisar();
    const flags = (codigo: string, tipo: string) =>
      r.cards.find((c) => c.codigo === codigo)!.flags.filter((f) => f.tipo === tipo).map((f) => f.rotulo);
    expect(flags('DEV-397', 'EXPANSAO_ESCOPO')).toEqual(['Faturamento', 'Renovação']);
    expect(flags('DEV-397', 'REGRA_NEGOCIO')).toEqual([
      'Cópia de exames',
      'Parametrização ASO',
      'Vínculo admissional e demissional',
      'Gate de validação OK',
    ]);
    expect(flags('DEV-397', 'DUVIDA_ARQUITETURA')).toEqual(['resgatar informações e salvar ela?']);
    expect(flags('DEV-112', 'BLOQUEIO_EXTERNO')).toEqual(['Marzano']);
  });

  it('dispara o alerta contratual em DEV-045 e os demais alertas do cruzamento', () =>
  {
    const r = analisar();
    const tipos = (tipo: string) => r.alertas.filter((a) => a.tipo === tipo).flatMap((a) => a.codigos);
    expect(tipos('choque_contratual')).toEqual(['DEV-045']);
    expect(tipos('escopo_mvp')).toEqual(['DEV-397']);
    expect(tipos('card_fora_do_dossie')).toEqual(['DEV-397']);
    expect(tipos('pausa_p2')).toEqual(['DEV-007', 'DEV-148', 'DEV-204']);
    expect(tipos('deslocamento_capacidade')).toEqual(['DEV-360']);
  });

  it('mantém todo mundo em até 85% em dezembro e agenda em dias úteis da janela', () =>
  {
    const r = analisar();
    expect(r.diasUteisDezembro).toBe(8);
    expect(r.ocupacao.map((o) => o.capacidadeHoras)).toEqual([33.6, 44.8, 44.8]);
    expect(r.ocupacao.every((o) => o.pctDepois <= 85)).toBe(true);

    const mov = Object.fromEntries(r.movimentos.map((m) => [m.codigo, m]));
    expect(mov['DEV-045']!.mudancas.onda).toBe('janeiro');
    expect(mov['DEV-045']!.mudancas.inicio).toBe('2027-01-04');
    expect(mov['DEV-043']!.mudancas.inicio).toBe('2027-01-11');
    expect(mov['DEV-020']!.mudancas).toMatchObject({ onda: 'dezembro', inicio: '2026-12-14' });
    expect(mov['DEV-112']!.mudancas.responsavel).toBe('Rodrigo Cinelli');
    expect(mov['DEV-045']!.mudancas.notaDecisao).toContain('Anotação da gestão');
  });

  it('conclui por código ou nome parecido e adia para o mês pedido', () =>
  {
    const base = dossie();
    const vinte = base.itens['DEV-020'];
    const cento = base.itens['DEV-176'];
    expect(vinte).toBeTruthy();
    expect(cento).toBeTruthy();
    const personalizado = {
      ...base,
      itens: {
        ...base.itens,
        'DEV-020': { ...vinte!, titulo: 'Ajuste de cartao CNPJ' },
        'DEV-176': { ...cento!, titulo: 'Fila de faturamento' },
      },
    };
    const concluido = analisarAnotacoesGestao('concluir DEV-020\nja fiz o cartao cnpj', personalizado);
    const porCodigo = concluido.movimentos.find((m) => m.codigo === 'DEV-020' && m.origem === 'anotacao');
    expect(porCodigo?.acao).toBe('concluir');
    expect(porCodigo?.intencao).toBe('concluir');
    expect(porCodigo?.mudancas.concluida).toBe(true);
    const soPeloTexto = analisarAnotacoesGestao('ja fiz o cartao cnpj', personalizado);
    expect(soPeloTexto.movimentos.find((m) => m.codigo === 'DEV-020')?.intencao).toBe('concluir');

    const adiado = analisarAnotacoesGestao('jogar faturamento para janeiro\nadiar DEV-176 para marco', personalizado);
    const porNome = adiado.movimentos.find((m) => m.codigo === 'DEV-176' && m.origem === 'anotacao');
    expect(porNome?.depois).toBe('Q1_2027');
    expect(porNome?.mudancas.ondaPlanejada).toBe('Q1');
    expect(Object.keys(porNome?.mudancas ?? {}).length).toBeGreaterThan(0);

    const mesmaJanela = analisarAnotacoesGestao('mover DEV-020 para dezembro', personalizado);
    const parado = mesmaJanela.movimentos.find((m) => m.codigo === 'DEV-020' && m.origem === 'anotacao');
    expect(parado?.mudancas.onda).toBe('dezembro');
    expect(Object.keys(parado?.mudancas ?? {}).length).toBeGreaterThan(0);
  });

  it('recalcula reserva, WIP e meta a partir do texto', () =>
  {
    expect(lerAjusteParametros('reserva de suporte 20 e wip 3, meta P50')).toEqual({
      reservaSuportePct: 20,
      limiteSimultaneasPorPessoa: 3,
      metaConfiancaPct: 50,
    });
    const lido = analisarAnotacoesGestao('reserva suporte 25', dossie());
    expect(lido.ajusteParametros?.reservaSuportePct).toBe(25);
    expect(lido.previa).toMatch(/dias úteis/);
    expect(JSON.stringify(lido)).not.toMatch(/[—–]/);
  });

  it('não gera travessões em nenhum texto de saída', () =>
  {
    const r = analisar();
    const textos = JSON.stringify([r.movimentos, r.alertas, r.cards]);
    expect(textos).not.toMatch(/[—–]/);
  });
});
