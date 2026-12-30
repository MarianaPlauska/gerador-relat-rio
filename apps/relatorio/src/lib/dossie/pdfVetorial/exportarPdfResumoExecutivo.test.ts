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
  it('cabe em 4 ou 5 páginas, com os 4 gráficos vetoriais e sem imagem, travessão ou texto longo', async () =>
  {
    const { jsPDF } = await import('jspdf');
    const dossie = criarDossie();
    const resumo = gerarResumoExecutivoPadrao(dossie);
    resumo.resumoDireto = `${'Entrega da janela atual dentro do teto seguro. '.repeat(24)}MARCA_CORTADA`;
    const { doc, textos, paginasGraficos, textosPorPagina } = montarPdfResumoExecutivo(jsPDF, fontes, dossie, resumo, false);
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(4);
    expect(doc.getNumberOfPages()).toBeLessThanOrEqual(5);
    doc.setPage(1);
    expect(doc.internal.pageSize.getWidth()).toBeLessThan(doc.internal.pageSize.getHeight());
    doc.setPage(doc.getNumberOfPages());
    expect(doc.internal.pageSize.getWidth()).toBeLessThan(doc.internal.pageSize.getHeight());

    const paginas = (doc as unknown as { internal: { pages: string[][] } }).internal.pages;
    for (const grafico of ['capacidade', 'linhaTempo', 'gantt', 'kanban'] as const)
    {
      expect(paginasGraficos[grafico].length, grafico).toBeGreaterThan(0);
      for (const n of paginasGraficos[grafico])
      {
        const conteudo = paginas[n]!.join('\n');
        for (const op of [' re\n', '\nf\n', '\nS\n', '\nBT\n', ' Tj\n']) expect(conteudo, `${grafico} ${op}`).toContain(op);
      }
    }
    for (const n of [...paginasGraficos.linhaTempo, ...paginasGraficos.gantt, ...paginasGraficos.kanban])
    {
      doc.setPage(n);
      expect(doc.internal.pageSize.getWidth()).toBeGreaterThan(doc.internal.pageSize.getHeight());
    }

    const bruto = doc.output();
    expect(bruto).not.toMatch(/\/Subtype\s*\/Image/);
    expect(bruto).not.toMatch(/\/XObject\s*<<\s*\/[A-Za-z]/);
    expect([...textos, bruto].join('\n')).not.toMatch(/[—–]/);
    expect(textos.join('\n')).toContain('Mariana Coutinho');
    expect(textos.join('\n')).toContain('Como a conta do tempo foi feita');
    expect(textos.join('\n')).toContain('O que vamos manter, adiantar ou adiar');
    expect(textos.join('\n')).not.toContain('MARCA_CORTADA');
    expect(textos.join('\n')).not.toMatch(/Como as contas foram feitas|Diretrizes de direcionamento/);
    expect(textosPorPagina.at(-1)!.length).toBeGreaterThan(3);
  });

  it('omite a seção desmarcada e não deixa a última página com até 3 linhas', async () =>
  {
    const { jsPDF } = await import('jspdf');
    const dossie = criarDossie();
    const { paginasGraficos, textosPorPagina } = montarPdfResumoExecutivo(
      jsPDF,
      fontes,
      dossie,
      gerarResumoExecutivoPadrao(dossie),
      false,
      { capacidade: false, raias: true, gantt: false, kanban: false, diretrizes: false, tabela: false },
    );
    expect(paginasGraficos.capacidade).toEqual([]);
    expect(paginasGraficos.gantt).toEqual([]);
    expect(paginasGraficos.kanban).toEqual([]);
    expect(paginasGraficos.linhaTempo.length).toBeGreaterThan(0);
    expect(textosPorPagina.at(-1)!.length).toBeGreaterThan(3);
  });
});
