import pdfMake from 'pdfmake/build/pdfmake';
import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import texto400 from '@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff?url';
import texto400i from '@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-italic.woff?url';
import texto600 from '@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff?url';
import type { AuditoriaSalva } from './tipos.ts';

const VERDE = '#236A43';
const TINTA = '#121614';

async function base64(url: string): Promise<string>
{
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

let fontes: Promise<void> | undefined;

function prepararFontes(): Promise<void>
{
  fontes ??= (async () =>
  {
    const [normal, italico, negrito] = await Promise.all([texto400, texto400i, texto600].map(base64));
    pdfMake.addVirtualFileSystem({ 't4.woff': normal!, 't4i.woff': italico!, 't6.woff': negrito! });
    pdfMake.addFonts({
      Texto: { normal: 't4.woff', bold: 't6.woff', italics: 't4i.woff', bolditalics: 't6.woff' },
    });
  })().catch((erro) =>
  {
    fontes = undefined;
    throw erro;
  });
  return fontes;
}

function blocos(titulo: string, texto: string): Content[]
{
  return [
    { text: titulo, style: 'secao' },
    ...texto.split('\n').filter((linha) => linha.trim()).map((linha) => ({ text: linha, margin: [0, 0, 0, 4] as [number, number, number, number] })),
  ];
}

export async function baixarPdfConsultor(auditoria: AuditoriaSalva): Promise<void>
{
  await prepararFontes();
  const doc: TDocumentDefinitions = {
    pageSize: 'A4',
    pageMargins: [48, 56, 48, 48],
    defaultStyle: { font: 'Texto', fontSize: 11, color: TINTA, lineHeight: 1.25 },
    footer: (atual, total) => ({ text: `${atual} / ${total}`, alignment: 'right', margin: [0, 8, 48, 0], fontSize: 8, color: '#5c6560' }),
    content: [
      { text: 'Orbis · Consultor de Métricas', color: VERDE, fontSize: 10, margin: [0, 0, 0, 8] },
      { text: `${auditoria.pessoaNome} · ${auditoria.mes}`, style: 'titulo' },
      ...blocos('Feedback', auditoria.entregaveis.feedback),
      ...blocos('Roteiro 1:1', auditoria.entregaveis.roteiro),
      ...blocos('Três perguntas', auditoria.entregaveis.perguntas),
      ...blocos('Plano de governança', auditoria.entregaveis.plano),
    ],
    styles: {
      titulo: { fontSize: 18, bold: true, color: TINTA, margin: [0, 0, 0, 16] },
      secao: { fontSize: 13, bold: true, color: VERDE, margin: [0, 12, 0, 6] },
    },
  };
  const nome = `consultor-${auditoria.pessoaNome.replace(/[^\w-]+/g, '-')}-${auditoria.mes}.pdf`;
  await pdfMake.createPdf(doc).download(nome);
}
