import type { jsPDF } from 'jspdf';
import { gerarParecerAgente } from '../agenteDecisao.ts';
import {
  montarPdfDossie,
  gerarNomeArquivoPdfDossie,
  type GraficoPdf,
  type SecoesPdfDossie,
} from '../exportarPdfDossie.ts';
import type { DossieVivo, ResumoExecutivoDossie } from '../typesDossie.ts';
import { carregarFontesPdf, type FontesPdf } from './fontesPdf.ts';

type ConstrutorJsPdf = new (opcoes: { orientation: 'portrait' | 'landscape'; unit: 'pt'; format: 'a4'; compress: boolean }) => jsPDF;

export interface DocumentoResumoExecutivo
{
  doc: jsPDF;
  textos: string[];
  textosPorPagina: string[][];
  paginasGraficos: Record<GraficoPdf, number[]>;
}

export function montarPdfResumoExecutivo(
  JsPdf: ConstrutorJsPdf,
  fontes: FontesPdf | undefined,
  dossie: DossieVivo,
  resumo: ResumoExecutivoDossie,
  compress = false,
  secoes?: Partial<SecoesPdfDossie>,
): DocumentoResumoExecutivo
{
  const parecer = gerarParecerAgente(dossie);
  const montado = montarPdfDossie(JsPdf, fontes, {
    dossie,
    parecer,
    resumoExibido: resumo.resumoDireto,
    resumoExecutivo: resumo,
    itensOrdenados: dossie.ordemCodigos.map((codigo) => dossie.itens[codigo]).filter((item): item is NonNullable<typeof item> => Boolean(item)),
    profundidade: 'diretoria',
    ...(secoes ? { secoes } : {}),
  }, compress);
  return { doc: montado.doc, textos: montado.textos, textosPorPagina: montado.textosPorPagina, paginasGraficos: montado.paginasGraficos };
}

export async function exportarPdfResumoExecutivoCliente(
  dossie: DossieVivo,
  resumo: ResumoExecutivoDossie,
): Promise<string>
{
  const [{ jsPDF }, fontes] = await Promise.all([
    import('jspdf'),
    carregarFontesPdf().catch(() => undefined),
  ]);
  const { doc } = montarPdfResumoExecutivo(jsPDF as unknown as ConstrutorJsPdf, fontes, dossie, resumo, true);
  const base = gerarNomeArquivoPdfDossie(dossie).replace(/^dossie-executivo-/, 'resumo-executivo-');
  doc.save(base);
  return base;
}
