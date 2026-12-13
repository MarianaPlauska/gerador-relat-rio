import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { gerarResumoExecutivoPadrao } from '../resumoExecutivo.ts';
import { criarItensBaselineDevKitu } from '../parserAvantExpandido.ts';
import { ARQUIVOS_FONTE_PDF, bytesParaBase64, type FontesPdf } from './fontesPdf.ts';
import { montarPdfResumoExecutivo } from './exportarPdfResumoExecutivo.ts';
import { EQUIPE_PADRAO_DEV, PARAMETROS_SIMULACAO_PADRAO, type DossieVivo } from '../typesDossie.ts';

const fontes = Object.fromEntries(
  ARQUIVOS_FONTE_PDF.map(({ arquivo }) => [arquivo, bytesParaBase64(new Uint8Array(readFileSync(`static/fonts/pdf/${arquivo}`)))]),
) as FontesPdf;

function criarDossie(): DossieVivo
{
  const { mapaItens, ordemCodigos } = criarItensBaselineDevKitu(PARAMETROS_SIMULACAO_PADRAO);
  return {
    id: 'teste-resumo', titulo: 'Dossiê DEV/KITU', periodo: 'Dezembro a março', projeto: 'DEV/KITU',
    dataReferencia: '2026-12-11', versaoAtual: 'v1.0', parametros: PARAMETROS_SIMULACAO_PADRAO,
    narrativaExecutiva: { abertura: '', diretrizesAplicadas: [] }, equipe: EQUIPE_PADRAO_DEV,
    itens: mapaItens, ordemCodigos, criadoEm: '2026-12-11T10:00:00Z', updatedAt: '2026-12-11T10:00:00Z', updatedBy: 'Mariana Coutinho',
  };
}

describe('PDF do resumo executivo', () =>
{
  it('gera duas páginas A4 retrato, com desenho vetorial e sem imagens ou travessões', async () =>
  {
    const { jsPDF } = await import('jspdf');
    const dossie = criarDossie();
    const { doc, textos } = montarPdfResumoExecutivo(jsPDF, fontes, dossie, gerarResumoExecutivoPadrao(dossie), false);
    expect(doc.getNumberOfPages()).toBe(2);
    expect(doc.internal.pageSize.getWidth()).toBeLessThan(doc.internal.pageSize.getHeight());
    const fluxo = (doc as unknown as { internal: { pages: string[][] } }).internal.pages.slice(1).flat().join('\n');
    for (const op of [' re\n', '\nf\n', '\nS\n', '\nBT\n', ' Tj\n']) expect(fluxo).toContain(op);
    expect(doc.output()).not.toMatch(/\/Subtype\s*\/Image/);
    expect([...textos, doc.output()].join('\n')).not.toMatch(/[—–]/);
    expect(textos.join('\n')).toContain('Mariana Coutinho');
  });
});
