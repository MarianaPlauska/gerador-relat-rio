// gráficos em svg puro: o mesmo desenho vai para a tela e para o pdf
export const cores = {
  tinta: '#1C2420',
  suave: '#5E6862',
  grade: '#D5DAD6',
  marca: '#1E6A44',
  marcaClara: '#D5E6DB',
  verde: '#1E6A44',
  amarelo: '#8A6A12',
  vermelho: '#8E3A32',
  cinza: '#8A908C',
  papel: '#F4F6F4',
  zebra: '#E7EEE9',
};

export interface OpcoesGrafico
{
  largura?: number;
  fonte?: string;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fmt = (n: number) => (Math.round(n * 10) / 10).toLocaleString('pt-BR');

function texto(x: number, y: number, conteudo: string, fonte: string, extra = ''): string
{
  return `<text x="${x}" y="${y}" font-family="${fonte}" ${extra}>${esc(conteudo)}</text>`;
}

// linha do tempo de um indicador, com a meta tracejada
export function svgLinha(
  pontos: { rotulo: string; valor: number }[],
  { largura = 520, fonte = 'IBM Plex Sans', meta, sufixo = '', altura = 190, cor = cores.marca }: OpcoesGrafico & { meta?: number; sufixo?: string; altura?: number; cor?: string } = {},
): string
{
  const esq = 36;
  const dir = 16;
  const topo = 18;
  const base = altura - 28;
  const valores = [...pontos.map((p) => p.valor), ...(meta !== undefined ? [meta] : [])];
  const max = Math.max(...valores) * 1.1 || 1;
  const min = Math.max(0, Math.min(...valores) - (max - Math.min(...valores)) * 0.3);
  const y = (v: number) => base - ((v - min) / (max - min || 1)) * (base - topo);
  const folga = 22;
  const passo = pontos.length > 1 ? (largura - esq - dir - 2 * folga) / (pontos.length - 1) : 0;
  const x = (i: number) => (pontos.length > 1 ? esq + folga + i * passo : largura / 2);
  const partes: string[] = [];
  for (let i = 0; i <= 3; i++)
  {
    const v = min + ((max - min) * i) / 3;
    partes.push(`<line x1="${esq}" x2="${largura - dir}" y1="${y(v)}" y2="${y(v)}" stroke="${cores.grade}" stroke-width="1"/>`);
    partes.push(texto(esq - 6, y(v) + 4, fmt(Math.round(v)), fonte, `font-size="9" fill="${cores.suave}" text-anchor="end"`));
  }
  if (meta !== undefined)
  {
    partes.push(`<line x1="${esq}" x2="${largura - dir}" y1="${y(meta)}" y2="${y(meta)}" stroke="${cores.tinta}" stroke-width="1.2" stroke-dasharray="5 4"/>`);
    partes.push(texto(largura - dir, y(meta) - 5, `meta ${fmt(meta)}${sufixo}`, fonte, `font-size="9" fill="${cores.tinta}" text-anchor="end"`));
  }
  if (pontos.length > 1)
  {
    const caminho = pontos.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.valor)}`).join(' ');
    partes.push(`<path d="${caminho} L${x(pontos.length - 1)},${base} L${x(0)},${base} Z" fill="${cor}" fill-opacity="0.08"/>`);
    partes.push(`<path d="${caminho}" fill="none" stroke="${cor}" stroke-width="2.5"/>`);
  }
  pontos.forEach((p, i) =>
  {
    partes.push(`<circle cx="${x(i)}" cy="${y(p.valor)}" r="3.5" fill="${cores.papel}" stroke="${cor}" stroke-width="2"/>`);
    partes.push(texto(x(i), y(p.valor) - 9, `${fmt(p.valor)}${sufixo}`, fonte, `font-size="10" font-weight="bold" fill="${cores.tinta}" text-anchor="middle"`));
    partes.push(texto(x(i), altura - 8, p.rotulo, fonte, `font-size="9" fill="${cores.suave}" text-anchor="middle"`));
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${altura}" viewBox="0 0 ${largura} ${altura}">${partes.join('')}</svg>`;
}

export function svgSparkline(valores: number[], largura = 120, altura = 34, cor = cores.marca): string
{
  if (valores.length < 2) return '';
  const max = Math.max(...valores);
  const min = Math.min(...valores);
  const y = (v: number) => altura - 4 - ((v - min) / (max - min || 1)) * (altura - 8);
  const x = (i: number) => 3 + (i * (largura - 6)) / (valores.length - 1);
  const caminho = valores.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join(' ');
  const ultimo = valores.length - 1;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${altura}" viewBox="0 0 ${largura} ${altura}"><path d="${caminho}" fill="none" stroke="${cor}" stroke-width="2"/><circle cx="${x(ultimo)}" cy="${y(valores[ultimo]!)}" r="3" fill="${cor}"/></svg>`;
}

// uma barra por linha, dividida em partes coloridas
export function svgBarrasEmpilhadas(
  linhas: { rotulo: string; partes: { valor: number; cor: string }[] }[],
  { largura = 520, fonte = 'IBM Plex Sans' }: OpcoesGrafico = {},
): string
{
  const rotulo = 130;
  const alturaLinha = 26;
  const altura = linhas.length * alturaLinha + 4;
  const util = largura - rotulo - 30;
  const max = Math.max(1, ...linhas.map((l) => l.partes.reduce((s, p) => s + p.valor, 0)));
  const partes: string[] = [];
  linhas.forEach((l, i) =>
  {
    const yl = i * alturaLinha + 4;
    partes.push(texto(0, yl + 14, l.rotulo, fonte, `font-size="10" fill="${cores.tinta}"`));
    partes.push(`<rect x="${rotulo}" y="${yl + 2}" width="${util}" height="16" rx="3" fill="#f3f1ed"/>`);
    let xi = rotulo;
    for (const p of l.partes.filter((p) => p.valor > 0))
    {
      const w = (p.valor / max) * util;
      partes.push(`<rect x="${xi}" y="${yl + 2}" width="${w}" height="16" fill="${p.cor}"/>`);
      if (w > 14) partes.push(texto(xi + w / 2, yl + 14, p.valor.toLocaleString('pt-BR'), fonte, `font-size="9" font-weight="bold" fill="#fff" text-anchor="middle"`));
      xi += w;
    }
    const total = l.partes.reduce((s, p) => s + p.valor, 0);
    partes.push(texto(largura - 4, yl + 14, total.toLocaleString('pt-BR'), fonte, `font-size="10" font-weight="bold" fill="${cores.tinta}" text-anchor="end"`));
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${altura}" viewBox="0 0 ${largura} ${altura}">${partes.join('')}</svg>`;
}

// duas barras por linha: semana anterior (clara) e esta semana (forte)
export function svgBarrasComparadas(
  linhas: { rotulo: string; antes?: number; agora: number }[],
  { largura = 520, fonte = 'IBM Plex Sans', max = 100, sufixo = '%', legendaAntes = 'semana anterior', legendaAgora = 'esta semana' }:
    OpcoesGrafico & { max?: number; sufixo?: string; legendaAntes?: string; legendaAgora?: string } = {},
): string
{
  const rotulo = 130;
  const alturaLinha = 36;
  const topo = 22;
  const altura = topo + linhas.length * alturaLinha;
  const util = largura - rotulo - 46;
  const w = (v: number) => (Math.min(v, max) / max) * util;
  const partes: string[] = [
    `<rect x="0" y="4" width="10" height="10" rx="2" fill="${cores.marcaClara}"/>`,
    texto(14, 13, legendaAntes, fonte, `font-size="9" fill="${cores.suave}"`),
    `<rect x="100" y="4" width="10" height="10" rx="2" fill="${cores.marca}"/>`,
    texto(114, 13, legendaAgora, fonte, `font-size="9" fill="${cores.suave}"`),
  ];
  linhas.forEach((l, i) =>
  {
    const yl = topo + i * alturaLinha;
    partes.push(texto(0, yl + 18, l.rotulo, fonte, `font-size="10" fill="${cores.tinta}"`));
    if (l.antes !== undefined)
    {
      partes.push(`<rect x="${rotulo}" y="${yl + 3}" width="${Math.max(w(l.antes), 1)}" height="11" rx="2" fill="${cores.marcaClara}"/>`);
      partes.push(texto(rotulo + w(l.antes) + 4, yl + 12, `${fmt(l.antes)}${sufixo}`, fonte, `font-size="8" fill="${cores.suave}"`));
    }
    partes.push(`<rect x="${rotulo}" y="${yl + 16}" width="${Math.max(w(l.agora), 1)}" height="13" rx="2" fill="${cores.marca}"/>`);
    partes.push(texto(rotulo + w(l.agora) + 4, yl + 26, `${fmt(l.agora)}${sufixo}`, fonte, `font-size="9" font-weight="bold" fill="${cores.tinta}"`));
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${altura}" viewBox="0 0 ${largura} ${altura}">${partes.join('')}</svg>`;
}

export interface SerieLinha
{
  nome: string;
  valores: number[];
  cor?: string;
  tracejado?: boolean;
}

export function svgLinhas(
  rotulos: string[],
  series: SerieLinha[],
  { largura = 520, fonte = 'Source Sans 3', sufixo = '', altura = 200, max }: OpcoesGrafico & { sufixo?: string; altura?: number; max?: number } = {},
): string
{
  const esq = 36;
  const dir = 16;
  const topo = 36;
  const base = altura - 28;
  const brutos = series.flatMap((serie) => serie.valores);
  const teto = max ?? (Math.max(1, ...brutos) * 1.12 || 1);
  const y = (v: number) => base - (v / teto) * (base - topo);
  const x = (i: number) => (rotulos.length > 1 ? esq + (i * (largura - esq - dir)) / (rotulos.length - 1) : largura / 2);
  const partes: string[] = [];
  for (let i = 0; i <= 3; i++)
  {
    const v = (teto * i) / 3;
    partes.push(`<line x1="${esq}" x2="${largura - dir}" y1="${y(v)}" y2="${y(v)}" stroke="${cores.grade}" stroke-width="1"/>`);
    partes.push(texto(esq - 6, y(v) + 3, fmt(Math.round(v)), fonte, `font-size="9" fill="${cores.suave}" text-anchor="end"`));
  }
  series.forEach((serie, ordem) =>
  {
    const cor = serie.cor ?? (ordem === 0 ? cores.marca : cores.tinta);
    const pontos = rotulos.map((_, i) => serie.valores[i] ?? 0);
    if (pontos.length > 1)
    {
      const caminho = pontos.map((valor, i) => `${i ? 'L' : 'M'}${x(i)},${y(valor)}`).join(' ');
      partes.push(`<path d="${caminho}" fill="none" stroke="${cor}" stroke-width="2" ${serie.tracejado ? 'stroke-dasharray="5 4"' : ''}/>`);
    }
    pontos.forEach((valor, i) =>
    {
      partes.push(`<circle cx="${x(i)}" cy="${y(valor)}" r="${serie.tracejado ? 2.6 : 3.2}" fill="${serie.tracejado ? 'none' : cores.papel}" stroke="${cor}" stroke-width="1.6"/>`);
      if (rotulos.length <= 8) partes.push(texto(x(i), y(valor) - 8, `${fmt(valor)}${sufixo}`, fonte, `font-size="9" font-weight="bold" fill="${cores.tinta}" text-anchor="middle"`));
    });
    partes.push(`<rect x="${16 + ordem * 140}" y="8" width="10" height="10" fill="${cor}"/>`);
    partes.push(texto(30 + ordem * 140, 17, serie.nome, fonte, `font-size="9" fill="${cores.suave}"`));
  });
  rotulos.forEach((rotulo, i) =>
  {
    if (rotulos.length <= 8 || i % 2 === 0 || i === rotulos.length - 1)
    {
      partes.push(texto(x(i), altura - 8, rotulo, fonte, `font-size="9" fill="${cores.suave}" text-anchor="middle"`));
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${altura}" viewBox="0 0 ${largura} ${altura}">${partes.join('')}</svg>`;
}
