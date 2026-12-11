import type { jsPDF } from 'jspdf';
import { FAMILIAS_PADRAO_PDF, type FamiliasPdf } from './desenharCena.ts';

// TTF com cobertura latina completa (acentos do português), servidas de static/fonts/pdf.
export const ARQUIVOS_FONTE_PDF = [
  { arquivo: 'SourceSans3-Regular.ttf', familia: 'SourceSans3', estilo: 'normal' },
  { arquivo: 'SourceSans3-Bold.ttf', familia: 'SourceSans3', estilo: 'bold' },
  { arquivo: 'MartianMono-Regular.ttf', familia: 'MartianMono', estilo: 'normal' },
] as const;

export type FontesPdf = Record<(typeof ARQUIVOS_FONTE_PDF)[number]['arquivo'], string>;

export function bytesParaBase64(bytes: Uint8Array): string
{
  let binario = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binario);
}

export async function carregarFontesPdf(base = '/fonts/pdf'): Promise<FontesPdf>
{
  const pares = await Promise.all(ARQUIVOS_FONTE_PDF.map(async ({ arquivo }) =>
  {
    const resposta = await fetch(`${base}/${arquivo}`);
    if (!resposta.ok) throw new Error(`Fonte ${arquivo} indisponível`);
    return [arquivo, bytesParaBase64(new Uint8Array(await resposta.arrayBuffer()))] as const;
  }));
  return Object.fromEntries(pares) as FontesPdf;
}

export function registrarFontesPdf(doc: jsPDF, fontes: FontesPdf | undefined): FamiliasPdf
{
  if (!fontes) return FAMILIAS_PADRAO_PDF;
  for (const { arquivo, familia, estilo } of ARQUIVOS_FONTE_PDF)
  {
    doc.addFileToVFS(arquivo, fontes[arquivo]);
    doc.addFont(arquivo, familia, estilo);
  }
  return { sans: 'SourceSans3', mono: 'MartianMono', monoTemNegrito: false };
}
