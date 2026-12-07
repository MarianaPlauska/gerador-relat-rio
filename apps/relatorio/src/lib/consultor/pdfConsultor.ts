import pdfMake from 'pdfmake/build/pdfmake';
import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import mono400 from '@fontsource/martian-mono/files/martian-mono-latin-400-normal.woff?url';
import mono700 from '@fontsource/martian-mono/files/martian-mono-latin-700-normal.woff?url';
import display600 from '@fontsource/schibsted-grotesk/files/schibsted-grotesk-latin-600-normal.woff?url';
import display700 from '@fontsource/schibsted-grotesk/files/schibsted-grotesk-latin-700-normal.woff?url';
import texto400 from '@fontsource/source-sans-3/files/source-sans-3-latin-400-normal.woff?url';
import texto400i from '@fontsource/source-sans-3/files/source-sans-3-latin-400-italic.woff?url';
import texto600 from '@fontsource/source-sans-3/files/source-sans-3-latin-600-normal.woff?url';
import { cores, svgBarrasComparadas, svgLinhas } from '../graficos.ts';
import type { AuditoriaSalva } from './tipos.ts';

const ORBIS = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18"><path d="M19 12A7 7 0 1 1 12 5" fill="none" stroke="${cores.tinta}" stroke-width="2.4"/><path d="M16 2a7 7 0 0 1 6 8" fill="none" stroke="${cores.marca}" stroke-width="2.4"/></svg>`;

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
    const [normal, italico, negrito, display, displayForte, mono, monoForte] = await Promise.all([texto400, texto400i, texto600, display600, display700, mono400, mono700].map(base64));
    pdfMake.addVirtualFileSystem({
      't4.woff': normal!,
      't4i.woff': italico!,
      't6.woff': negrito!,
      'd6.woff': display!,
      'd7.woff': displayForte!,
      'm4.woff': mono!,
      'm7.woff': monoForte!,
    });
    pdfMake.addFonts({
      Texto: { normal: 't4.woff', bold: 't6.woff', italics: 't4i.woff', bolditalics: 't6.woff' },
      Display: { normal: 'd6.woff', bold: 'd7.woff', italics: 'd6.woff', bolditalics: 'd7.woff' },
      Maquina: { normal: 'm4.woff', bold: 'm7.woff', italics: 'm4.woff', bolditalics: 'm7.woff' },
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

function pct(valor: number | undefined): number
{
  return valor === undefined || !Number.isFinite(valor) ? 0 : valor;
}

export async function baixarPdfConsultor(auditoria: AuditoriaSalva, historico: AuditoriaSalva[] = []): Promise<void>
{
  await prepararFontes();
  const doMes = new Map<string, AuditoriaSalva>();
  for (const item of historico.filter((item) => item.mes === auditoria.mes)) doMes.set(item.pessoaId, item);
  doMes.set(auditoria.pessoaId, auditoria);
  const pessoas = [...doMes.values()];
  const barras = svgBarrasComparadas(pessoas.map((item) => ({
    rotulo: item.pessoaNome,
    antes: pct(item.diagnostico.qualidadeAparente),
    agora: item.diagnostico.taxaRetrabalhoGit === undefined ? 0 : Math.round(item.diagnostico.taxaRetrabalhoGit * 1000) / 10,
  })), {
    largura: 460,
    fonte: 'Texto',
    max: 100,
    sufixo: '%',
    legendaAntes: 'qualidade aparente',
    legendaAgora: 'retrabalho no Git',
  });
  const pontos = [...historico.filter((item) => item.pessoaId === auditoria.pessoaId && item.mes !== auditoria.mes), auditoria]
    .sort((a, b) => a.mes.localeCompare(b.mes));
  const linhas = svgLinhas(pontos.map((item) => item.mes), [
    { nome: 'Entregas no prazo', valores: pontos.map((item) => item.entregasNoPrazo), cor: cores.marca },
    { nome: 'Desvios', valores: pontos.map((item) => Math.max(0, item.entregasComData - item.entregasNoPrazo)), cor: cores.tinta },
  ], { largura: 460, fonte: 'Texto' });
  const doc: TDocumentDefinitions = {
    pageSize: 'A4',
    pageMargins: [48, 56, 48, 48],
    defaultStyle: { font: 'Texto', fontSize: 11, color: cores.tinta, lineHeight: 1.25 },
    background: () => null,
    footer: (atual, total) => ({
      columns: [
        { text: 'OrbisOS · Auditoria AVANT × Git', fontSize: 8, color: cores.suave },
        { text: `${atual} / ${total}`, alignment: 'right', fontSize: 8, color: cores.suave },
      ],
      margin: [48, 12, 48, 0],
    }),
    content: [
      {
        columns: [
          { svg: ORBIS, width: 18, height: 18 },
          {
            width: '*',
            margin: [8, 0, 0, 0],
            stack: [
              { text: 'OrbisOS', font: 'Display', fontSize: 9, color: cores.marca },
              { text: 'Auditoria AVANT × Git', font: 'Display', fontSize: 16, color: cores.tinta },
            ],
          },
        ],
        margin: [0, 0, 0, 8],
      },
      { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 499, y2: 0, lineWidth: 0.6, lineColor: cores.grade }], margin: [0, 0, 0, 10] },
      { text: `${auditoria.pessoaNome} · ${auditoria.mes}`, style: 'titulo' },
      { text: 'Qualidade aparente do painel e retrabalho real no Git', style: 'secao' },
      { svg: barras, width: 460, margin: [0, 0, 0, 8] },
      { text: 'Qualidade aparente é o percentual sem reabertura informado no painel. Retrabalho no Git é a taxa de retrabalho próprio e cruzado sobre os merges lidos.', fontSize: 8, color: cores.suave, margin: [0, 0, 0, 8] },
      { text: 'Tendência de entregas e desvios', style: 'secao' },
      { svg: linhas, width: 460, margin: [0, 0, 0, 8] },
      { text: 'Entregas no prazo e desvios (entregas com data menos as que saíram no prazo), mês a mês, para esta pessoa.', fontSize: 8, color: cores.suave, margin: [0, 0, 0, 4] },
      ...blocos('Feedback', auditoria.entregaveis.feedback),
      ...blocos('Roteiro 1:1', auditoria.entregaveis.roteiro),
      ...blocos('Três perguntas', auditoria.entregaveis.perguntas),
      ...blocos('Plano de governança', auditoria.entregaveis.plano),
    ],
    styles: {
      titulo: { font: 'Display', fontSize: 18, bold: true, color: cores.tinta, margin: [0, 0, 0, 12] },
      secao: { font: 'Display', fontSize: 13, bold: true, color: cores.tinta, margin: [0, 12, 0, 6] },
    },
  };
  const nome = `consultor-${auditoria.pessoaNome.replace(/[^\w-]+/g, '-')}-${auditoria.mes}.pdf`;
  await pdfMake.createPdf(doc).download(nome);
}
