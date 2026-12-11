import { describe, expect, it } from 'vitest';
import { compararPareceresDossie, gerarParecerAgente } from './agenteDecisao.ts';
import { criarItensBaselineDevKitu, recalcularItemDossie } from './parserAvantExpandido.ts';
import {
  EQUIPE_PADRAO_DEV,
  PARAMETROS_SIMULACAO_PADRAO,
  type ItemDossie,
  type RegimeCalendario,
} from './typesDossie.ts';

const TERMOS_BANIDOS = [
  /\bWIP\b/i,
  /\bP85\b/i,
  /\bP50\b/i,
  /\bP15\b/i,
  /\bP90\b/i,
  /Monte\s+Carlo/i,
  /Vaz[aã]o/i,
  /Cauda\s+longa/i,
  /\bBuffer\b/i,
  /Right-?sizing/i,
  /[—–]/,
];

function coletarTextosDiretoria(parecer: ReturnType<typeof gerarParecerAgente>): string
{
  return [
    parecer.rotuloSeguranca,
    parecer.resumoCenario,
    parecer.cruzamentoDezJan,
    ...parecer.gargalos,
    ...parecer.conflitos.flatMap((c) => [c.titulo, c.detalhe]),
    ...parecer.recomendacoes.flatMap((r) => [r.titulo, r.problemaCurto, r.ganhoAntesDepois, r.impactoEsperado, r.impactoSimulado.resumoDelta]),
    ...parecer.equipe.map((e) => `${e.nome} ${e.rotuloStatus}`),
    parecer.fila.explicacao,
    parecer.dezembro.rotuloNivel,
    parecer.janeiro.rotuloNivel,
  ].join('\n');
}

describe('agenteDecisao (consultor probabilístico determinístico)', () =>
{
  it('diagnostica estouro de dezembro, desvio P2, desequilíbrio da equipe e feriado no baseline DEV/KITU', () =>
  {
    const baseline = criarItensBaselineDevKitu(PARAMETROS_SIMULACAO_PADRAO);
    const parecer = gerarParecerAgente({
      itens: baseline.mapaItens,
      parametros: PARAMETROS_SIMULACAO_PADRAO,
      equipe: EQUIPE_PADRAO_DEV,
      dataReferencia: '2026-12-10',
    });

    expect(parecer.dezembro.diasUteis).toBe(9);
    expect(parecer.dezembro.limiteSeguroEntregas).toBe(6);
    expect(parecer.dezembro.entregasPlanejadas).toBe(8);
    expect(parecer.dezembro.excessoEntregas).toBe(2);

    expect(parecer.janeiro.diasUteis).toBe(19);
    expect(parecer.janeiro.limiteSeguroEntregas).toBeGreaterThanOrEqual(14);

    const douglas = parecer.equipe.find((p) => p.id === 'douglas');
    const mariana = parecer.equipe.find((p) => p.id === 'mariana');
    const rodrigo = parecer.equipe.find((p) => p.id === 'rodrigo');

    expect(douglas?.status).toBe('com_espaco');
    expect(mariana?.status).toBe('sobrecarregado');
    expect(rodrigo?.status).toBe('sobrecarregado');
    expect(rodrigo?.horasFuturasEmAndamento).toBe(7);

    expect(parecer.gargalos.length).toBeGreaterThanOrEqual(2);
    expect(parecer.gargalos.length).toBeLessThanOrEqual(3);

    const tiposAcao = parecer.recomendacoes.map((r) => r.tipoAcao);
    expect(tiposAcao).toContain('mover_excesso_janeiro');
    expect(tiposAcao).toContain('pausar_p2');
    expect(tiposAcao).toContain('alocar_sem_dono');
    expect(tiposAcao).toContain('corrigir_feriado');
  });

  it('aplica recomendações acionáveis e confirma melhora imediata de segurança e carga', () =>
  {
    const baseline = criarItensBaselineDevKitu(PARAMETROS_SIMULACAO_PADRAO);
    const itens: Record<string, ItemDossie> = { ...baseline.mapaItens };
    // Coloca DEV-043 em dezembro para simular cenario de 9 entregas P1 em dezembro
    itens['DEV-043'] = { ...itens['DEV-043']!, onda: 'dezembro' };

    const antes = gerarParecerAgente({
      itens,
      parametros: PARAMETROS_SIMULACAO_PADRAO,
      equipe: EQUIPE_PADRAO_DEV,
      dataReferencia: '2026-12-10',
    });

    expect(antes.dezembro.entregasPlanejadas).toBe(9);
    expect(antes.dezembro.chanceCumprimentoPct).toBeLessThan(45);

    for (const rec of antes.recomendacoes)
    {
      for (const mut of rec.mutacoes)
      {
        const atual = itens[mut.codigo];
        if (!atual) continue;
        itens[mut.codigo] = recalcularItemDossie(
          { ...atual, ...mut.mudancas },
          PARAMETROS_SIMULACAO_PADRAO,
          '2026-12-10',
        );
      }
    }

    const depois = gerarParecerAgente({
      itens,
      parametros: PARAMETROS_SIMULACAO_PADRAO,
      equipe: EQUIPE_PADRAO_DEV,
      dataReferencia: '2026-12-10',
    });

    expect(depois.dezembro.entregasPlanejadas).toBe(6);
    expect(depois.dezembro.chanceCumprimentoPct).toBeGreaterThanOrEqual(85);
    expect(depois.nivelSeguranca).toBe('seguro');
    expect(depois.itensFuturosEmAndamento.length).toBe(0);
    expect(depois.itensComAnomaliaData.some((i) => i.codigo === 'DEV-027')).toBe(false);

    const rodrigoAntes = antes.equipe.find((p) => p.id === 'rodrigo')!;
    const rodrigoDepois = depois.equipe.find((p) => p.id === 'rodrigo')!;
    expect(rodrigoDepois.horasProjetadasAtivas).toBeLessThan(rodrigoAntes.horasProjetadasAtivas);

    const delta = compararPareceresDossie(antes, depois);
    expect(delta.mudou).toBe(true);
    expect(delta.deltaChanceDezembroPct).toBeGreaterThan(30);
    expect(delta.texto).not.toMatch(/[—–]/);
    expect(antes.conflitos.length).toBeGreaterThanOrEqual(3);
    expect(antes.recomendacoes.every((r) => r.impactoSimulado.resumoDelta.length > 5)).toBe(true);
  });

  it('nunca emite termos técnicos banidos nem travessões em nenhum regime de calendário', () =>
  {
    const baseline = criarItensBaselineDevKitu(PARAMETROS_SIMULACAO_PADRAO);
    const regimes: RegimeCalendario[] = ['recesso_21_31', 'recesso_24_31', 'sem_24_25_31', 'so_natal'];

    for (const regime of regimes)
    {
      const parecer = gerarParecerAgente({
        itens: baseline.mapaItens,
        parametros: { ...PARAMETROS_SIMULACAO_PADRAO, regime },
        equipe: EQUIPE_PADRAO_DEV,
        dataReferencia: '2026-12-10',
      });
      const texto = coletarTextosDiretoria(parecer);
      for (const padrao of TERMOS_BANIDOS)
      {
        expect(texto, `Termo banido ${padrao} encontrado no regime ${regime}`).not.toMatch(padrao);
      }
    }
  });
});
