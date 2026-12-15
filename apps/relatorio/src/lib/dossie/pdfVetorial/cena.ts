import { higienizarTextoPdf } from '../../pdfHigiene.ts';

// Paleta de impressão achatada: só #RRGGBB, sem oklch(), var(), gradiente ou filtro.
export const PALETA_IMPRESSAO = {
  fundo: '#FFFFFF',
  tinta: '#11161F',
  estrutura: '#CBD5E1',
  seguro: '#0E7A55',
  atencao: '#D97706',
  estouro: '#DC2626',
  janeiro: '#1D4ED8',
} as const;

export type CorImpressao = (typeof PALETA_IMPRESSAO)[keyof typeof PALETA_IMPRESSAO];

export const OPACIDADE_SECUNDARIA = 0.68;

export type FonteCena = 'sans' | 'mono';

export type Primitiva =
  | { t: 'rect'; x: number; y: number; w: number; h: number; fill?: CorImpressao; stroke?: CorImpressao; sw?: number; dash?: number[]; op?: number; rx?: number }
  | { t: 'line'; x1: number; y1: number; x2: number; y2: number; stroke: CorImpressao; sw: number; dash?: number[]; op?: number }
  | { t: 'path'; pontos: Array<[number, number]>; stroke: CorImpressao; sw: number; dash?: number[]; op?: number }
  | { t: 'circle'; cx: number; cy: number; r: number; fill: CorImpressao; op?: number }
  | {
    t: 'text';
    x: number;
    y: number;
    texto: string;
    tam: number;
    peso?: 'normal' | 'bold';
    fonte?: FonteCena;
    ancora?: 'start' | 'middle' | 'end';
    cor?: CorImpressao;
    op?: number;
    max?: number;
  };

export interface Cena
{
  id: string;
  titulo: string;
  largura: number;
  altura: number;
  prims: Primitiva[];
}

const FATOR_LARGURA: Record<string, number> = {
  'sans-normal': 0.5,
  'sans-bold': 0.54,
  'mono-normal': 0.64,
  'mono-bold': 0.64,
};

export const limparTextoCena = (texto: string): string =>
  higienizarTextoPdf(texto ?? '').replace(/MPlauska/gi, 'Mariana Coutinho').replace(/\s+/g, ' ').trim();

export function estimarLargura(texto: string, tam: number, peso: 'normal' | 'bold' = 'normal', fonte: FonteCena = 'sans'): number
{
  return texto.length * tam * (FATOR_LARGURA[`${fonte}-${peso}`] ?? 0.54);
}

export function truncarTexto(texto: string, largura: number, tam: number, peso: 'normal' | 'bold' = 'normal', fonte: FonteCena = 'sans'): string
{
  const limpo = limparTextoCena(texto);
  if (estimarLargura(limpo, tam, peso, fonte) <= largura) return limpo;
  let corte = limpo;
  while (corte.length > 1 && estimarLargura(`${corte}...`, tam, peso, fonte) > largura) corte = corte.slice(0, -1);
  return `${corte.trimEnd()}...`;
}

export function truncarPorPalavra(texto: string, cabe: (trecho: string) => boolean): string
{
  if (cabe(texto)) return texto;
  const palavras = texto.split(' ');
  while (palavras.length > 1)
  {
    palavras.pop();
    while (palavras.length > 2 && /^(?:a|o|e|de|d[ao]s?|em|n[ao]s?|ao|com|para|por|entre)$/i.test(palavras.at(-1)!)) palavras.pop();
    const trecho = `${palavras.join(' ').replace(/[\s,;:/(·-]+$/, '')}...`;
    if (cabe(trecho)) return trecho;
  }
  return `${palavras[0]}...`;
}

export function quebrarTexto(texto: string, largura: number, tam: number, maxLinhas: number, peso: 'normal' | 'bold' = 'normal'): string[]
{
  const palavras = limparTextoCena(texto).split(' ').filter(Boolean);
  const linhas: string[] = [];
  let atual = '';
  for (const palavra of palavras)
  {
    const tentativa = atual ? `${atual} ${palavra}` : palavra;
    if (estimarLargura(tentativa, tam, peso) <= largura || !atual) atual = tentativa;
    else
    {
      linhas.push(atual);
      atual = palavra;
    }
  }
  if (atual) linhas.push(atual);
  if (linhas.length <= maxLinhas) return linhas.map((l) => truncarTexto(l, largura, tam, peso));
  const visiveis = linhas.slice(0, maxLinhas);
  visiveis[maxLinhas - 1] = truncarTexto(`${visiveis[maxLinhas - 1]} ${linhas.slice(maxLinhas).join(' ')}`, largura, tam, peso);
  return visiveis;
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (v: number) => String(Math.round(v * 100) / 100);
const FAMILIA_SVG: Record<FonteCena, string> = { sans: 'Source Sans 3', mono: 'Martian Mono' };

function atributosTraco(p: { stroke?: string; sw?: number; dash?: number[]; op?: number }): string
{
  return [
    p.stroke ? `stroke="${p.stroke}" stroke-width="${n(p.sw ?? 1)}"` : '',
    p.dash?.length ? `stroke-dasharray="${p.dash.map(n).join(' ')}"` : '',
    p.op !== undefined && p.op < 1 ? `opacity="${n(p.op)}"` : '',
  ].filter(Boolean).join(' ');
}

export function cenaParaSvg(cena: Cena): string
{
  const corpo = cena.prims.map((p) =>
  {
    if (p.t === 'rect')
    {
      return `<rect x="${n(p.x)}" y="${n(p.y)}" width="${n(p.w)}" height="${n(p.h)}"${p.rx ? ` rx="${n(p.rx)}"` : ''} fill="${p.fill ?? 'none'}" ${atributosTraco(p)}/>`;
    }
    if (p.t === 'line')
    {
      return `<line x1="${n(p.x1)}" y1="${n(p.y1)}" x2="${n(p.x2)}" y2="${n(p.y2)}" ${atributosTraco(p)}/>`;
    }
    if (p.t === 'path')
    {
      const d = p.pontos.map(([x, y], i) => `${i ? 'L' : 'M'} ${n(x)} ${n(y)}`).join(' ');
      return `<path d="${d}" fill="none" ${atributosTraco(p)}/>`;
    }
    if (p.t === 'circle')
    {
      return `<circle cx="${n(p.cx)}" cy="${n(p.cy)}" r="${n(p.r)}" fill="${p.fill}"${p.op !== undefined && p.op < 1 ? ` opacity="${n(p.op)}"` : ''}/>`;
    }
    const ancora = p.ancora ?? 'start';
    return `<text x="${n(p.x)}" y="${n(p.y)}" font-family="${FAMILIA_SVG[p.fonte ?? 'sans']}" font-size="${n(p.tam)}" font-weight="${p.peso ?? 'normal'}" text-anchor="${ancora}" fill="${p.cor ?? PALETA_IMPRESSAO.tinta}"${p.op !== undefined && p.op < 1 ? ` opacity="${n(p.op)}"` : ''}>${esc(limparTextoCena(p.texto))}</text>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(cena.largura)} ${n(cena.altura)}" width="${n(cena.largura)}pt" height="${n(cena.altura)}pt" role="img" aria-label="${esc(limparTextoCena(cena.titulo))}">${corpo.join('')}</svg>`;
}

export function problemasDaCena(cena: Cena): string[]
{
  const problemas: string[] = [];
  const cores = new Set<string>(Object.values(PALETA_IMPRESSAO));
  for (const p of cena.prims)
  {
    for (const cor of [('fill' in p ? p.fill : undefined), ('stroke' in p ? p.stroke : undefined), (p.t === 'text' ? p.cor : undefined)])
    {
      if (cor && (!/^#[0-9A-F]{6}$/.test(cor) || !cores.has(cor))) problemas.push(`cor fora da paleta: ${cor}`);
    }
    if (p.t === 'text' && /[—–]/.test(p.texto)) problemas.push(`travessão em "${p.texto}"`);
  }
  const svg = cenaParaSvg(cena);
  if (/oklch\(|var\(--|url\(#|feGaussianBlur|foreignObject|box-shadow|<image/i.test(svg)) problemas.push('recurso SVG proibido');
  return problemas;
}
