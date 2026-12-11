import { describe, expect, it } from 'vitest';
import { criaCicloDependencia, dependenciasDoItem } from './dependencias.ts';
import { criarItensBaselineDevKitu } from './parserAvantExpandido.ts';
import { graficoGantt } from './pdfVetorial/graficos.ts';
import { decisoesBinarias } from './pdfVetorial/sinteseExecutiva.ts';
import { EQUIPE_PADRAO_DEV, PARAMETROS_SIMULACAO_PADRAO } from './typesDossie.ts';

const dossie = () =>
{
  const { mapaItens, ordemCodigos } = criarItensBaselineDevKitu(PARAMETROS_SIMULACAO_PADRAO);
  return { itens: mapaItens, ordemCodigos, parametros: PARAMETROS_SIMULACAO_PADRAO, equipe: EQUIPE_PADRAO_DEV, dataReferencia: '2026-12-11' };
};

describe('dependências entre demandas', () =>
{
  it('bloqueia ciclo simples e indireto', () =>
  {
    const d = dossie();
    d.itens['DEV-020'] = { ...d.itens['DEV-020']!, dependeDe: ['DEV-343'] };
    expect(criaCicloDependencia(d.itens, 'DEV-343', 'DEV-020')).toBe(true);
    d.itens['DEV-343'] = { ...d.itens['DEV-343']!, dependeDe: ['DEV-360'] };
    expect(criaCicloDependencia(d.itens, 'DEV-360', 'DEV-020')).toBe(true);
    expect(criaCicloDependencia(d.itens, 'DEV-020', 'DEV-360')).toBe(false);
    expect(criaCicloDependencia(d.itens, 'DEV-020', 'DEV-020')).toBe(true);
  });

  it('dependência explícita vira conector no Gantt', () =>
  {
    const d = dossie();
    d.itens['DEV-020'] = { ...d.itens['DEV-020']!, dependeDe: ['DEV-343', 'DEV-999'] };
    expect(dependenciasDoItem(d.itens['DEV-020']!, d.itens)).toEqual(['DEV-343']);
    expect(graficoGantt(d).some((p) => p.prims.some((x) => x.t === 'path'))).toBe(true);
  });

  it('análise de anotações salva no dossiê leva a decisão de versão mínima ao PDF', () =>
  {
    const decisoes = decisoesBinarias(dossie(), {
      alertas: [{ tipo: 'escopo_mvp', codigos: ['DEV-397'], texto: 'DEV-397 ganhou escopo (Faturamento).' }],
    });
    expect(decisoes.some((x) => x.pergunta.startsWith('DEV-397') && /mínima/.test(x.opcaoA))).toBe(true);
  });
});
