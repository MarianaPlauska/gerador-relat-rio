import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';

// Ícone oficial (Opção A: anel deslocado), bem pequeno e discreto no canto superior esquerdo da capa
const SVG_ORBIS_DISCRETO = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24"><path d="M 19 12 A 7 7 0 1 1 12 5" fill="none" stroke="#c3cbd1" stroke-width="2.6" stroke-linecap="butt"/><path d="M 16 2 A 7 7 0 0 1 22 10" fill="none" stroke="#a7bfb3" stroke-width="2.6" stroke-linecap="butt"/></svg>';

export function iconeOrbisDiscretoPdf(): Content
{
  return {
    svg: SVG_ORBIS_DISCRETO,
    width: 10,
    alignment: 'left',
    margin: [0, 0, 0, 4],
  };
}

const CHAVES_IGNORADAS = new Set([
  'image', 'font', 'style', 'color', 'fillColor', 'lineColor', 'alignment',
  'pageBreak', 'pageSize', 'pageOrientation', 'type', 'id', 'decoration',
  'decorationStyle', 'decorationColor', 'link', 'linkToPage', 'linkToDestination',
  'tocItem', 'listType', 'counter', 'markerColor', 'widths', 'heights', 'margin',
]);

// Remove travessões (— e – usados como separador de texto), símbolos frágeis e espaços duplicados
export function higienizarTextoPdf(texto: string): string
{
  if (!texto) return texto;
  const limpo = texto.trim();
  if (limpo === '—' || limpo === '–') return '-';

  let out = texto;

  // Par de travessões intercalados em frase -> vírgulas
  out = out.replace(/\s+[—–]\s+([^—–\n]{2,90})\s+[—–]\s+/g, ', $1, ');

  // Travessão isolado com espaços: dois-pontos após rótulo curto, vírgula em frase longa
  out = out.replace(/([^\n]*?)\s+[—–]\s+/g, (_match, antes: string) =>
  {
    const trecho = antes.trim();
    if (!trecho) return '- ';
    return trecho.length <= 36 && !/[.,;:!?]$/.test(trecho) ? `${antes}: ` : `${antes}, `;
  });

  // Qualquer travessão ou meia-risca restante (ex.: intervalos 3d–5d ou sem espaços)
  out = out.replace(/[—–]/g, '-');

  // Símbolos que podem falhar ou parecer artificiais em fontes padrão de PDF
  out = out
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/→/g, '->');

  // Espaços duplicados, espaço sobrando antes de pontuação e hífen/travessão solto no fim da frase
  out = out
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+([,.;:!?])/g, '$1')
    .replace(/\s+-\s*$/g, '');

  return out;
}

export function normalizarAutorPdf(nome?: string): string
{
  const limpo = (nome ?? '').trim();
  if (!limpo || /mplauska/i.test(limpo)) return 'Mariana Coutinho';
  return limpo;
}

function higienizarSvg(svg: string): string
{
  return svg.replace(/(<text\b[^>]*>)([\s\S]*?)(<\/text>)/g, (_m, abre: string, miolo: string, fecha: string) =>
    `${abre}${higienizarTextoPdf(miolo)}${fecha}`);
}

function higienizarNo(valor: unknown, dentroDeTexto = false): unknown
{
  if (typeof valor === 'string') return dentroDeTexto ? higienizarTextoPdf(valor) : valor;
  if (Array.isArray(valor)) return valor.map((item) => higienizarNo(item, dentroDeTexto));
  if (!valor || typeof valor !== 'object') return valor;

  const origem = valor as Record<string, unknown>;
  const copia: Record<string, unknown> = {};
  for (const [chave, item] of Object.entries(origem))
  {
    if (CHAVES_IGNORADAS.has(chave))
    {
      copia[chave] = item;
    }
    else if (chave === 'svg' && typeof item === 'string')
    {
      copia[chave] = higienizarSvg(item);
    }
    else if (chave === 'text' || chave === 'ul' || chave === 'ol')
    {
      copia[chave] = higienizarNo(item, true);
    }
    else if (chave === 'body' && Array.isArray(item))
    {
      copia[chave] = item.map((linha) => (Array.isArray(linha) ? linha.map((celula) => higienizarNo(celula, true)) : higienizarNo(linha, true)));
    }
    else
    {
      copia[chave] = higienizarNo(item, dentroDeTexto);
    }
  }
  return copia;
}

export function higienizarDocumentoPdf(doc: TDocumentDefinitions): TDocumentDefinitions
{
  const higienizado = higienizarNo(doc.content, true) as TDocumentDefinitions['content'];
  const contentComIcone: TDocumentDefinitions['content'] = Array.isArray(higienizado)
    ? [iconeOrbisDiscretoPdf(), ...higienizado]
    : [iconeOrbisDiscretoPdf(), higienizado];
  const copia: TDocumentDefinitions = {
    ...doc,
    content: contentComIcone,
  };
  if (typeof doc.header === 'function')
  {
    const original = doc.header;
    copia.header = (currentPage, pageCount, pageSize) => higienizarNo(original(currentPage, pageCount, pageSize), true) as ReturnType<typeof original>;
  }
  else if (doc.header)
  {
    copia.header = higienizarNo(doc.header, true) as TDocumentDefinitions['header'];
  }
  if (typeof doc.footer === 'function')
  {
    const original = doc.footer;
    copia.footer = (currentPage, pageCount, pageSize) => higienizarNo(original(currentPage, pageCount, pageSize), true) as ReturnType<typeof original>;
  }
  else if (doc.footer)
  {
    copia.footer = higienizarNo(doc.footer, true) as TDocumentDefinitions['footer'];
  }
  return copia;
}
