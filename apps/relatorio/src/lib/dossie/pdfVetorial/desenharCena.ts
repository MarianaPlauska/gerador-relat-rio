import type { jsPDF } from 'jspdf';
import { limparTextoCena, PALETA_IMPRESSAO, type Cena, type Primitiva } from './cena.ts';

export interface FamiliasPdf
{
  sans: string;
  mono: string;
  monoTemNegrito: boolean;
}

export const FAMILIAS_PADRAO_PDF: FamiliasPdf = { sans: 'helvetica', mono: 'courier', monoTemNegrito: true };

type DocComGState = jsPDF & { GState: new (o: { opacity: number }) => unknown };

// Desenha a cena com a API vetorial do jsPDF (re, m/l, S/f, BT/Tj): nada passa por rasterização.
export function desenharCena(doc: jsPDF, cena: Cena, ox: number, oy: number, escala: number, familias: FamiliasPdf): void
{
  const X = (v: number) => ox + v * escala;
  const Y = (v: number) => oy + v * escala;
  let opacidadeAtual = 1;
  const opacidade = (op: number | undefined) =>
  {
    const alvo = op ?? 1;
    if (alvo === opacidadeAtual) return;
    doc.setGState(new (doc as DocComGState).GState({ opacity: alvo }));
    opacidadeAtual = alvo;
  };
  const traco = (p: { stroke?: string; sw?: number; dash?: number[] }) =>
  {
    if (!p.stroke) return;
    doc.setDrawColor(p.stroke);
    doc.setLineWidth((p.sw ?? 1) * escala);
    doc.setLineDashPattern((p.dash ?? []).map((d) => d * escala), 0);
  };

  for (const p of cena.prims as Primitiva[])
  {
    opacidade(p.op);
    if (p.t === 'rect')
    {
      if (p.fill) doc.setFillColor(p.fill);
      traco(p);
      const estilo = p.fill && p.stroke ? 'FD' : p.fill ? 'F' : 'S';
      if (p.rx) doc.roundedRect(X(p.x), Y(p.y), p.w * escala, p.h * escala, p.rx * escala, p.rx * escala, estilo);
      else doc.rect(X(p.x), Y(p.y), p.w * escala, p.h * escala, estilo);
    }
    else if (p.t === 'line')
    {
      traco(p);
      doc.line(X(p.x1), Y(p.y1), X(p.x2), Y(p.y2));
    }
    else if (p.t === 'path')
    {
      traco(p);
      const [primeiro, ...resto] = p.pontos;
      if (!primeiro) continue;
      let anterior = primeiro;
      const deltas = resto.map((pt) =>
      {
        const d = [(pt[0] - anterior[0]) * escala, (pt[1] - anterior[1]) * escala];
        anterior = pt;
        return d;
      });
      doc.lines(deltas, X(primeiro[0]), Y(primeiro[1]), [1, 1], 'S', false);
    }
    else if (p.t === 'circle')
    {
      doc.setFillColor(p.fill);
      doc.circle(X(p.cx), Y(p.cy), p.r * escala, 'F');
    }
    else
    {
      const conteudo = limparTextoCena(p.texto);
      if (!conteudo) continue;
      const mono = p.fonte === 'mono';
      const peso = p.peso === 'bold' && (!mono || familias.monoTemNegrito) ? 'bold' : 'normal';
      doc.setFont(mono ? familias.mono : familias.sans, peso);
      doc.setFontSize(p.tam * escala);
      doc.setTextColor(p.cor ?? PALETA_IMPRESSAO.tinta);
      const align = p.ancora === 'end' ? 'right' : p.ancora === 'middle' ? 'center' : 'left';
      doc.text(conteudo, X(p.x), Y(p.y), { align, ...(p.max ? { maxWidth: p.max * escala } : {}) });
    }
  }
  opacidade(1);
  doc.setLineDashPattern([], 0);
}
