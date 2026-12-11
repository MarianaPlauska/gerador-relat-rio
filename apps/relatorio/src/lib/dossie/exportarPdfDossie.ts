import { semAcento } from '@supervisao/core';
import { higienizarTextoPdf } from '../pdfHigiene.ts';
import {
  classificarComplexidade,
  classificarNivelEntrega,
  classificarPrioridade,
  explicarMetodologia,
  gerarDiretrizesPorPessoa,
  legendaReguaCarga,
  type ParecerAgente,
} from './agenteDecisao.ts';
import { formatarDataBrDossie } from './parserAvantExpandido.ts';
import {
  ORDEM_ONDAS_DOSSIE,
  ROTULOS_COMPLEXIDADE,
  ROTULOS_NIVEL_ENTREGA,
  ROTULOS_ONDA_DOSSIE,
  ROTULOS_PRIORIDADE,
  ROTULOS_REGIME_CALENDARIO,
  type DossieVivo,
  type ItemDossie,
  type NivelComplexidade,
  type NivelEntrega,
} from './typesDossie.ts';

const CORES_PDF = {
  ink: '#121c22',
  muted: '#46565e',
  faint: '#8a99a2',
  line: '#cfd8dc',
  lineStrong: '#adb9bf',
  field: '#f3f6f8',
  surface: '#fbfcfd',
  hover: '#eef2f5',
  accent: '#1b6b3e',
  ok: '#1f6a46',
  okBg: '#e7f3ec',
  warn: '#8c5e0b',
  warnBg: '#f9f1df',
  danger: '#a62c22',
  dangerBg: '#fbeae8',
  info: '#265899',
  infoBg: '#eaf0f9',
} as const;

const NS_SVG = 'http://www.w3.org/2000/svg';

export function textoSeguroPdfDossie(bruto: string | undefined): string
{
  if (!bruto) return '';
  return higienizarTextoPdf(bruto)
    .replace(/[⚑🚩]/g, '[!]')
    .replace(/[★]/g, '[*]')
    .replace(/[•]/g, '·')
    .replace(/[…]/g, '...')
    .replace(/[^\x09\x0A\x0D\x20-\xFF]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function hexParaRgb(hex: string): [number, number, number]
{
  const limpo = hex.replace('#', '');
  const r = Number.parseInt(limpo.slice(0, 2), 16) || 0;
  const g = Number.parseInt(limpo.slice(2, 4), 16) || 0;
  const b = Number.parseInt(limpo.slice(4, 6), 16) || 0;
  return [r, g, b];
}

function criarSvgMarcaOrbis(): SVGSVGElement
{
  const svg = document.createElementNS(NS_SVG, 'svg');
  svg.setAttribute('xmlns', NS_SVG);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '24');
  svg.setAttribute('height', '24');

  const arcoPrincipal = document.createElementNS(NS_SVG, 'path');
  arcoPrincipal.setAttribute('d', 'M 19 12 A 7 7 0 1 1 12 5');
  arcoPrincipal.setAttribute('fill', 'none');
  arcoPrincipal.setAttribute('stroke', CORES_PDF.ink);
  arcoPrincipal.setAttribute('stroke-width', '2.4');
  arcoPrincipal.setAttribute('stroke-linecap', 'butt');

  const arcoDesvio = document.createElementNS(NS_SVG, 'path');
  arcoDesvio.setAttribute('d', 'M 16 2 A 7 7 0 0 1 22 10');
  arcoDesvio.setAttribute('fill', 'none');
  arcoDesvio.setAttribute('stroke', CORES_PDF.accent);
  arcoDesvio.setAttribute('stroke-width', '2.4');
  arcoDesvio.setAttribute('stroke-linecap', 'butt');

  svg.appendChild(arcoPrincipal);
  svg.appendChild(arcoDesvio);
  return svg;
}

function prepararSvgParaVetorPdf(origem: SVGSVGElement): {
  svg: SVGSVGElement;
  larguraVb: number;
  alturaVb: number;
}
{
  const clone = origem.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', NS_SVG);
  clone.removeAttribute('class');

  const vb = (clone.getAttribute('viewBox') ?? '0 0 560 100')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const larguraVb = Number.isFinite(vb[2]) && vb[2]! > 0 ? vb[2]! : 560;
  const alturaVb = Number.isFinite(vb[3]) && vb[3]! > 0 ? vb[3]! : 100;
  clone.setAttribute('width', String(larguraVb));
  clone.setAttribute('height', String(alturaVb));

  // Remove tooltips <title> que nao pertencem a saida impressa
  for (const t of [...clone.querySelectorAll('title')])
  {
    t.remove();
  }

  const todos = [...clone.querySelectorAll('*')];
  for (const el of todos)
  {
    const cl = el.classList;
    const tag = el.tagName.toLowerCase();

    if (tag === 'text')
    {
      el.textContent = textoSeguroPdfDossie(el.textContent ?? '');
      el.setAttribute('font-family', 'helvetica');

      if (cl.contains('texto-cabecalho') || cl.contains('texto-grupo'))
      {
        el.setAttribute('font-size', '10.5');
        el.setAttribute('font-weight', 'bold');
        el.setAttribute('fill', cl.contains('texto-cabecalho') ? CORES_PDF.muted : CORES_PDF.ink);
      }
      else if (cl.contains('rotulo-eixo') || cl.contains('titulo-item'))
      {
        el.setAttribute('font-size', '10.5');
        el.setAttribute('font-weight', 'normal');
        el.setAttribute('fill', CORES_PDF.ink);
      }
      else if (cl.contains('texto-bloco'))
      {
        el.setAttribute('font-size', '9.5');
        el.setAttribute('font-weight', 'bold');
        el.setAttribute('fill', '#ffffff');
      }
      else if (cl.contains('valor-barra'))
      {
        el.setAttribute('font-size', '9.5');
        el.setAttribute('font-weight', 'bold');
        el.setAttribute('fill', CORES_PDF.ink);
      }
      else if (cl.contains('rotulo-feriado'))
      {
        el.setAttribute('font-size', '8.5');
        el.setAttribute('font-weight', 'normal');
        el.setAttribute('fill', CORES_PDF.warn);
      }
      else if (cl.contains('rotulo-hoje') || cl.contains('tag-anomalia'))
      {
        el.setAttribute('font-size', '9');
        el.setAttribute('font-weight', 'bold');
        el.setAttribute('fill', CORES_PDF.danger);
      }
      else
      {
        el.setAttribute('font-size', '9.5');
        el.setAttribute('font-weight', 'normal');
        el.setAttribute('fill', CORES_PDF.muted);
      }
    }
    else if (tag === 'rect')
    {
      if (cl.contains('trilha-barra'))
      {
        el.setAttribute('fill', CORES_PDF.field);
        el.setAttribute('stroke', CORES_PDF.line);
        el.setAttribute('stroke-width', '1');
      }
      else if (cl.contains('barra-ok') || cl.contains('onda-estabilizacao'))
      {
        el.setAttribute('fill', CORES_PDF.ok);
      }
      else if (cl.contains('onda-dezembro'))
      {
        el.setAttribute('fill', CORES_PDF.accent);
      }
      else if (cl.contains('barra-alerta') || cl.contains('onda-espera'))
      {
        el.setAttribute('fill', CORES_PDF.warn);
      }
      else if (cl.contains('barra-risco') || cl.contains('barra-atrasada'))
      {
        el.setAttribute('fill', CORES_PDF.danger);
      }
      else if (cl.contains('onda-janeiro') || cl.contains('barra-info'))
      {
        el.setAttribute('fill', CORES_PDF.info);
      }
      else if (cl.contains('onda-pausado'))
      {
        el.setAttribute('fill', CORES_PDF.lineStrong);
      }
      else if (cl.contains('fundo-cabecalho'))
      {
        el.setAttribute('fill', CORES_PDF.surface);
      }
      else if (cl.contains('faixa-grupo'))
      {
        el.setAttribute('fill', CORES_PDF.hover);
      }
      else if (cl.contains('faixa-feriado'))
      {
        el.setAttribute('fill', CORES_PDF.warnBg);
      }

      if (cl.contains('barra-anomalia'))
      {
        el.setAttribute('stroke', CORES_PDF.danger);
        el.setAttribute('stroke-width', '1.5');
        el.setAttribute('stroke-dasharray', '3 2');
      }
    }
    else if (tag === 'line')
    {
      if (cl.contains('linha-guia'))
      {
        el.setAttribute('stroke', CORES_PDF.lineStrong);
        el.setAttribute('stroke-width', '1.3');
        el.setAttribute('stroke-dasharray', '4 3');
      }
      else if (cl.contains('linha-guia-forte'))
      {
        el.setAttribute('stroke', CORES_PDF.ink);
        el.setAttribute('stroke-width', '1.4');
        el.setAttribute('stroke-dasharray', '3 2');
      }
      else if (cl.contains('linha-hoje'))
      {
        el.setAttribute('stroke', CORES_PDF.danger);
        el.setAttribute('stroke-width', '1.3');
        el.setAttribute('stroke-dasharray', '4 3');
      }
      else if (cl.contains('linha-grade'))
      {
        el.setAttribute('stroke', CORES_PDF.line);
        el.setAttribute('stroke-width', '0.8');
        el.setAttribute('stroke-dasharray', '2 3');
      }
      else if (cl.contains('divisor-linha'))
      {
        el.setAttribute('stroke', CORES_PDF.line);
        el.setAttribute('stroke-width', '0.7');
      }
    }

    el.removeAttribute('class');
  }

  return { svg: clone, larguraVb, alturaVb };
}

export function gerarNomeArquivoPdfDossie(dossie: Pick<DossieVivo, 'projeto' | 'versaoAtual' | 'dataReferencia'>): string
{
  const slugProjeto = semAcento(dossie.projeto || 'dossie')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'projeto';
  const versao = (dossie.versaoAtual || 'v0.1').replace(/[^a-zA-Z0-9.]+/g, '');
  const data = (dossie.dataReferencia || '2026-12-10').slice(0, 10);
  return `dossie-executivo-${slugProjeto}-${versao}-${data}.pdf`;
}

export async function exportarPdfDossieCliente(opcoes: {
  dossie: DossieVivo;
  parecer: ParecerAgente;
  resumoExibido: string;
  itensOrdenados: ItemDossie[];
  itensPorOnda: Record<string, ItemDossie[]>;
  profundidade: 'diretoria' | 'completa';
  containerEl?: HTMLElement | undefined;
}): Promise<string>
{
  const { dossie, parecer, resumoExibido, itensOrdenados, itensPorOnda, profundidade, containerEl } = opcoes;
  const [{ jsPDF }, { svg2pdf }] = await Promise.all([
    import('jspdf'),
    import('svg2pdf.js'),
  ]);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const fmt = (n: number): string => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const margemX = 14;
  const margemTopo = 15;
  const margemRodape = 15;

  const larguraUtil = (): number => doc.internal.pageSize.getWidth() - margemX * 2;
  const limiteY = (): number => doc.internal.pageSize.getHeight() - margemRodape;

  let cursorY = margemTopo;

  const definirCorTexto = (hex: string): void =>
  {
    const [r, g, b] = hexParaRgb(hex);
    doc.setTextColor(r, g, b);
  };

  const definirCorTraco = (hex: string): void =>
  {
    const [r, g, b] = hexParaRgb(hex);
    doc.setDrawColor(r, g, b);
  };

  const definirCorPreenchimento = (hex: string): void =>
  {
    const [r, g, b] = hexParaRgb(hex);
    doc.setFillColor(r, g, b);
  };

  const garantirEspaco = (alturaNecessaria: number): void =>
  {
    if (cursorY + alturaNecessaria > limiteY())
    {
      doc.addPage('a4', 'portrait');
      cursorY = margemTopo;
    }
  };

  const escreverParagrafo = (
    texto: string,
    op: { tamanho?: number; estilo?: 'normal' | 'bold'; cor?: string; recuoX?: number; larguraMax?: number; espacoApos?: number } = {},
  ): void =>
  {
    const limpo = textoSeguroPdfDossie(texto);
    if (!limpo) return;
    const tamanho = op.tamanho ?? 9.5;
    const estilo = op.estilo ?? 'normal';
    const x = margemX + (op.recuoX ?? 0);
    const larg = op.larguraMax ?? (larguraUtil() - (op.recuoX ?? 0));
    const alturaLinha = tamanho * 0.46;

    doc.setFont('helvetica', estilo);
    doc.setFontSize(tamanho);
    definirCorTexto(op.cor ?? CORES_PDF.ink);

    const linhas = doc.splitTextToSize(limpo, larg) as string[];
    for (const linha of linhas)
    {
      garantirEspaco(alturaLinha + 1);
      doc.text(textoSeguroPdfDossie(linha), x, cursorY);
      cursorY += alturaLinha;
    }
    cursorY += op.espacoApos ?? 2;
  };

  const desenharDivisorSecao = (titulo: string): void =>
  {
    garantirEspaco(12);
    cursorY += 2;
    definirCorTraco(CORES_PDF.line);
    doc.setLineWidth(0.3);
    doc.line(margemX, cursorY, margemX + larguraUtil(), cursorY);
    cursorY += 4.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    definirCorTexto(CORES_PDF.ink);
    doc.text(textoSeguroPdfDossie(titulo), margemX, cursorY);
    cursorY += 5;
  };

  const renderizarSvgVetorial = async (
    svgEl: SVGSVGElement,
    x: number,
    y: number,
    width: number,
    height: number,
  ): Promise<void> =>
  {
    let hospedeiro: HTMLDivElement | undefined;
    if (typeof document !== 'undefined' && !svgEl.isConnected && document.body)
    {
      hospedeiro = document.createElement('div');
      hospedeiro.setAttribute(
        'style',
        'position:fixed;left:-9999px;top:0;width:1200px;height:800px;opacity:0;pointer-events:none;overflow:hidden;',
      );
      hospedeiro.appendChild(svgEl);
      document.body.appendChild(hospedeiro);
    }
    try
    {
      await svg2pdf(svgEl, doc, { x, y, width, height });
    }
    finally
    {
      hospedeiro?.remove();
    }
  };

  // 1. Cabecalho editorial com marca vetorial Orbis (Opcao A)
  const svgMarca = criarSvgMarcaOrbis();
  await renderizarSvgVetorial(svgMarca, margemX, cursorY - 3.5, 4.5, 4.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  definirCorTexto(CORES_PDF.muted);
  doc.text(textoSeguroPdfDossie('ORBISOS · DOSSIE EXECUTIVO VIVO'), margemX + 6.2, cursorY);

  const corStatus = parecer.nivelSeguranca === 'seguro'
    ? CORES_PDF.ok
    : parecer.nivelSeguranca === 'atencao'
      ? CORES_PDF.warn
      : CORES_PDF.danger;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  definirCorTexto(corStatus);
  doc.text(
    textoSeguroPdfDossie(`Estado do plano: ${parecer.rotuloSeguranca} (${parecer.dezembro.chanceCumprimentoPct}%)`),
    margemX + larguraUtil(),
    cursorY,
    { align: 'right' },
  );
  cursorY += 6.5;

  escreverParagrafo(dossie.titulo, { tamanho: 15, estilo: 'bold', cor: CORES_PDF.ink, espacoApos: 1.5 });

  const rotuloVersao = dossie.rotuloVersaoAtual ? ` (${dossie.rotuloVersaoAtual})` : '';
  escreverParagrafo(
    `Projeto ${dossie.projeto} · Período ${dossie.periodo} · Referência ${formatarDataBrDossie(dossie.dataReferencia)} · Calendário: ${ROTULOS_REGIME_CALENDARIO[dossie.parametros.regime]} · Versão ${dossie.versaoAtual}${rotuloVersao}`,
    { tamanho: 8.2, cor: CORES_PDF.muted, espacoApos: 3 },
  );

  // 2. Faixa tabular de telemetria Dezembro x Janeiro x Equipe
  garantirEspaco(17);
  const largTotal = larguraUtil();
  const colW = largTotal / 4;
  definirCorPreenchimento(CORES_PDF.field);
  definirCorTraco(CORES_PDF.line);
  doc.setLineWidth(0.25);
  doc.rect(margemX, cursorY, largTotal, 14.5, 'FD');

  const celulasKpi = [
    {
      rotulo: 'DEZEMBRO (ENTREGAS)',
      valor: `${parecer.dezembro.entregasPlanejadas} / ${parecer.dezembro.limiteSeguroEntregas} seguras`,
      detalhe: `${parecer.dezembro.diasUteis} dias úteis · ${parecer.dezembro.chanceCumprimentoPct}% chance`,
    },
    {
      rotulo: 'DEZEMBRO (ESFORCO)',
      valor: `${fmt(parecer.dezembro.horasProjetadasPlanejadas)}h / ${fmt(parecer.dezembro.capacidadePlanejavelHoras)}h`,
      detalhe: `Margem ${fmt(dossie.parametros.fatorMargem)}x · Reserva ${dossie.parametros.reservaSuportePct}%`,
    },
    {
      rotulo: 'JANEIRO (CAPACIDADE)',
      valor: `${parecer.janeiro.entregasPlanejadas} / ${parecer.janeiro.limiteSeguroEntregas} seguras`,
      detalhe: `${parecer.janeiro.diasUteis} dias úteis · ${fmt(parecer.janeiro.horasProjetadasPlanejadas)}h proj.`,
    },
    {
      rotulo: 'FILA E PARALELISMO',
      valor: `${parecer.fila.tarefasSimultaneasAtual} frentes (${fmt(parecer.fila.tempoMedioAtualDias)}d)`,
      detalhe: `Meta focada: ${parecer.fila.tarefasSimultaneasRecomendado} frentes (${fmt(parecer.fila.tempoMedioFocadoDias)}d)`,
    },
  ];

  celulasKpi.forEach((kpi, idx) =>
  {
    const xCel = margemX + idx * colW;
    if (idx > 0)
    {
      definirCorTraco(CORES_PDF.line);
      doc.line(xCel, cursorY, xCel, cursorY + 14.5);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    definirCorTexto(CORES_PDF.muted);
    doc.text(textoSeguroPdfDossie(kpi.rotulo), xCel + 2.5, cursorY + 4);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    definirCorTexto(CORES_PDF.ink);
    doc.text(textoSeguroPdfDossie(kpi.valor), xCel + 2.5, cursorY + 8.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    definirCorTexto(CORES_PDF.muted);
    doc.text(textoSeguroPdfDossie(kpi.detalhe), xCel + 2.5, cursorY + 12.6);
  });
  cursorY += 18;

  // 3. Parecer executivo e cruzamento Dezembro x Janeiro
  desenharDivisorSecao('Parecer executivo e cruzamento dezembro x janeiro');
  escreverParagrafo(resumoExibido, { tamanho: 9.4, estilo: 'normal', cor: CORES_PDF.ink, espacoApos: 2 });
  escreverParagrafo(parecer.cruzamentoDezJan, { tamanho: 8.8, estilo: 'normal', cor: CORES_PDF.muted, espacoApos: 2.5 });

  // 4. Conflitos identificados
  if (parecer.conflitos.length > 0)
  {
    desenharDivisorSecao('Conflitos de prazo, carga e dependência');
    for (const conf of parecer.conflitos.slice(0, 5))
    {
      escreverParagrafo(`· ${conf.titulo}: ${conf.detalhe}`, {
        tamanho: 8.7,
        cor: CORES_PDF.ink,
        recuoX: 1.5,
        espacoApos: 1.5,
      });
    }
  }
  else
  {
    desenharDivisorSecao('Principais pontos de atenção');
    for (const gargalo of parecer.gargalos)
    {
      escreverParagrafo(`· ${gargalo}`, { tamanho: 8.8, recuoX: 1.5, espacoApos: 1.5 });
    }
  }

  // 5. Plano de acao recomendado com impacto antes e depois
  desenharDivisorSecao('Decisões recomendadas e impacto simulado');
  if (parecer.recomendacoes.length === 0)
  {
    escreverParagrafo('O plano atual está equilibrado dentro da capacidade útil e não exige cortes imediatos.', {
      tamanho: 8.8,
      cor: CORES_PDF.muted,
    });
  }
  else
  {
    for (const rec of parecer.recomendacoes)
    {
      escreverParagrafo(`${rec.ordem}. ${rec.titulo}`, {
        tamanho: 9,
        estilo: 'bold',
        cor: CORES_PDF.ink,
        espacoApos: 0.8,
      });
      escreverParagrafo(`${rec.impactoEsperado} (${rec.impactoSimulado.resumoDelta})`, {
        tamanho: 8.4,
        cor: CORES_PDF.muted,
        recuoX: 4,
        espacoApos: 2,
      });
    }
  }

  if (dossie.narrativaExecutiva.observacoesGestao?.trim())
  {
    desenharDivisorSecao('Combinados registrados na reunião');
    escreverParagrafo(dossie.narrativaExecutiva.observacoesGestao, {
      tamanho: 8.8,
      cor: CORES_PDF.ink,
      espacoApos: 2,
    });
  }

  // 6. Regua de blocos proporcionais por pessoa + graficos executivos vetoriais via svg2pdf.js
  const raizBusca = containerEl ?? document;
  const barrasPessoas = [...raizBusca.querySelectorAll('svg[data-pdf-svg="regua-pessoa"]')] as SVGSVGElement[];
  if (barrasPessoas.length > 0)
  {
    desenharDivisorSecao('Carga semanal por pessoa (blocos proporcionais às horas)');
    for (const barraEl of barrasPessoas)
    {
      const nomePessoa = barraEl.getAttribute('data-pessoa-nome') ?? 'Equipe';
      const resumoPessoa = barraEl.getAttribute('data-pessoa-resumo') ?? '';
      // Rotulos dos blocos saem do SVG e sao escritos pelo jsPDF, com posicao controlada em mm
      const rotulos = [...barraEl.querySelectorAll('text')].map((t) => ({
        x: Number(t.getAttribute('data-x') ?? t.getAttribute('x')) || 0,
        largura: Number(t.getAttribute('data-largura')) || 0,
        codigo: textoSeguroPdfDossie(t.getAttribute('data-codigo') ?? ''),
        horas: textoSeguroPdfDossie(t.getAttribute('data-horas') ?? ''),
        texto: textoSeguroPdfDossie(t.textContent ?? ''),
        vazio: t.classList.contains('rotulo-vazio'),
      }));
      const { svg, larguraVb, alturaVb } = prepararSvgParaVetorPdf(barraEl);
      for (const t of [...svg.querySelectorAll('text')]) t.remove();
      const largMm = larguraUtil();
      const escala = largMm / larguraVb;
      const altMm = alturaVb * escala;
      garantirEspaco(altMm + 9);

      cursorY += 1;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.3);
      definirCorTexto(CORES_PDF.ink);
      doc.text(textoSeguroPdfDossie(nomePessoa), margemX, cursorY);

      if (resumoPessoa)
      {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.8);
        definirCorTexto(CORES_PDF.muted);
        doc.text(textoSeguroPdfDossie(resumoPessoa), margemX + largMm, cursorY, { align: 'right' });
      }
      cursorY += 2.2;

      await renderizarSvgVetorial(svg, margemX, cursorY, largMm, altMm);

      const yRotulo = cursorY + (alturaVb / 2) * escala + 0.8;
      for (const r of rotulos)
      {
        if (!r.texto) continue;
        doc.setFont('helvetica', r.vazio ? 'normal' : 'bold');
        doc.setFontSize(6.5);
        definirCorTexto(r.vazio ? CORES_PDF.muted : '#ffffff');
        if (r.vazio || !r.codigo)
        {
          doc.text(r.texto, margemX + r.x * escala + 1.2, yRotulo);
          continue;
        }
        // Codigo a esquerda e horas a direita do bloco, cada um no seu canto, sem colar um no outro
        const xIni = margemX + r.x * escala + 1.2;
        const xFim = margemX + (r.x + r.largura) * escala - 1.2;
        const cabeAmbos = doc.getTextWidth(r.codigo) + doc.getTextWidth(r.horas) + 2.5 <= xFim - xIni;
        if (cabeAmbos)
        {
          doc.text(r.codigo, xIni, yRotulo);
          doc.text(r.horas, xFim, yRotulo, { align: 'right' });
        }
        else
        {
          const curto = doc.getTextWidth(r.codigo) <= xFim - xIni ? r.codigo : r.codigo.replace(/^[A-Z]+-/, '');
          if (doc.getTextWidth(curto) <= xFim - xIni) doc.text(curto, xIni, yRotulo);
        }
      }
      cursorY += altMm + 4;
    }

    // Legenda explicita das cores e do traco de corte
    const coresLegenda: Record<string, string> = { dez: CORES_PDF.accent, estouro: CORES_PDF.danger, p2: CORES_PDF.warn };
    garantirEspaco(20);
    cursorY += 1;
    for (const item of legendaReguaCarga(dossie.parametros))
    {
      garantirEspaco(5);
      if (item.tipo === 'traco')
      {
        definirCorTraco(CORES_PDF.ink);
        doc.setLineWidth(0.4);
        doc.setLineDashPattern([0.8, 0.6], 0);
        doc.line(margemX + 1.2, cursorY - 2.6, margemX + 1.2, cursorY + 0.4);
        doc.setLineDashPattern([], 0);
      }
      else
      {
        definirCorPreenchimento(coresLegenda[item.tipo] ?? CORES_PDF.muted);
        doc.rect(margemX, cursorY - 2.4, 2.6, 2.6, 'F');
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      definirCorTexto(CORES_PDF.ink);
      const rotulo = textoSeguroPdfDossie(`${item.rotulo}:`);
      doc.text(rotulo, margemX + 4.5, cursorY);
      const xTexto = margemX + 4.5 + doc.getTextWidth(rotulo) + 1.2;
      doc.setFont('helvetica', 'normal');
      definirCorTexto(CORES_PDF.muted);
      const linhas = doc.splitTextToSize(textoSeguroPdfDossie(item.texto), margemX + larguraUtil() - xTexto) as string[];
      linhas.forEach((l, idx) => doc.text(l, xTexto, cursorY + idx * 3.3));
      cursorY += Math.max(1, linhas.length) * 3.3 + 1.2;
    }
  }

  // Diretrizes de direcionamento por pessoa, com nivel da entrega e complexidade
  desenharDivisorSecao('Diretrizes de direcionamento, nível de entrega e complexidade por pessoa');
  for (const d of gerarDiretrizesPorPessoa(dossie))
  {
    escreverParagrafo(
      `${d.nome} · ${fmt(d.horasProjetadas)}h de ${fmt(d.capacidadeHoras)}h (${d.percentualUso}%, ${d.rotuloStatus})`,
      { tamanho: 8.8, estilo: 'bold', espacoApos: 0.6 },
    );
    const niveis = (Object.keys(ROTULOS_NIVEL_ENTREGA) as NivelEntrega[])
      .map((n) => `${ROTULOS_NIVEL_ENTREGA[n]}: ${d.porNivel[n]}`)
      .join(' · ');
    const complexidades = (Object.keys(ROTULOS_COMPLEXIDADE) as NivelComplexidade[])
      .map((c) => `${ROTULOS_COMPLEXIDADE[c].toLowerCase()} ${d.porComplexidade[c]}`)
      .join(', ');
    escreverParagrafo(`${d.totalEntregas} entregas · ${niveis} · Complexidade ${complexidades}`, {
      tamanho: 7.8,
      cor: CORES_PDF.muted,
      recuoX: 3,
      espacoApos: 0.6,
    });
    escreverParagrafo(`Diretriz: ${d.diretriz}`, { tamanho: 8.4, recuoX: 3, espacoApos: 2 });
  }
  const diretrizesAplicadas = dossie.narrativaExecutiva.diretrizesAplicadas ?? [];
  if (diretrizesAplicadas.length)
  {
    escreverParagrafo('Diretrizes da supervisão aplicadas ao cronograma', { tamanho: 8.8, estilo: 'bold', espacoApos: 0.6 });
    for (const registro of diretrizesAplicadas)
    {
      escreverParagrafo(`· ${registro}`, { tamanho: 8.2, cor: CORES_PDF.ink, recuoX: 3, espacoApos: 1 });
    }
  }

  const svgsExecutivos = [
    { seletor: 'svg[data-pdf-svg="capacidade"]', titulo: 'Capacidade segura: dezembro e janeiro' },
    { seletor: 'svg[data-pdf-svg="fila"]', titulo: 'Tempo médio de espera por entrega (frentes simultâneas)' },
  ];

  const encontrados = svgsExecutivos
    .map((item) => ({
      titulo: item.titulo,
      el: raizBusca.querySelector(item.seletor) as SVGSVGElement | null,
    }))
    .filter((item): item is { titulo: string; el: SVGSVGElement } => item.el !== null);

  if (encontrados.length > 0)
  {
    desenharDivisorSecao('Indicadores visuais vetoriais');
    for (const item of encontrados)
    {
      const { svg, larguraVb, alturaVb } = prepararSvgParaVetorPdf(item.el);
      const largMm = larguraUtil();
      const altMm = Math.min(58, Math.max(18, (alturaVb / larguraVb) * largMm));
      garantirEspaco(altMm + 9);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      definirCorTexto(CORES_PDF.muted);
      doc.text(textoSeguroPdfDossie(item.titulo), margemX, cursorY);
      cursorY += 2.2;

      await renderizarSvgVetorial(svg, margemX, cursorY, largMm, altMm);
      cursorY += altMm + 4.5;
    }
  }

  desenharDivisorSecao('Metodologia de previsão (probabilidade e Lei de Little)');
  for (const m of explicarMetodologia(parecer, dossie.parametros))
  {
    escreverParagrafo(m.titulo, { tamanho: 8.8, estilo: 'bold', espacoApos: 0.6 });
    escreverParagrafo(m.formula, { tamanho: 8.2, cor: CORES_PDF.accent, recuoX: 3, espacoApos: 0.6 });
    escreverParagrafo(`Conta do plano atual: ${m.conta}`, { tamanho: 8.2, recuoX: 3, espacoApos: 0.6 });
    escreverParagrafo(`Por que funciona: ${m.porque}`, { tamanho: 8.2, cor: CORES_PDF.muted, recuoX: 3, espacoApos: 2 });
  }

  // 7. Resumo por faixa de entrega
  desenharDivisorSecao('Resumo por faixa de entrega');
  for (const onda of ORDEM_ONDAS_DOSSIE)
  {
    const lista = itensPorOnda[onda] ?? [];
    if (!lista.length) continue;
    const horasOnda = lista.reduce((s, i) => s + (i.horasNominais ?? 0), 0) * dossie.parametros.fatorMargem;
    const codigosResumo = lista.map((i) => `${i.codigo} (${i.titulo})`).join(', ');
    escreverParagrafo(
      `${ROTULOS_ONDA_DOSSIE[onda]} · ${lista.length} ${lista.length === 1 ? 'demanda' : 'demandas'} · ${fmt(horasOnda)}h projetadas`,
      { tamanho: 8.8, estilo: 'bold', cor: CORES_PDF.ink, espacoApos: 0.7 },
    );
    escreverParagrafo(codigosResumo, {
      tamanho: 8.1,
      cor: CORES_PDF.muted,
      recuoX: 3,
      espacoApos: 2,
    });
  }

  // 8. Cronograma Gantt em paisagem (vetorial via svg2pdf) + tabela detalhada
  const svgGanttDom = raizBusca.querySelector('svg[data-pdf-svg="gantt"]') as SVGSVGElement | null;
  if (profundidade === 'completa' && svgGanttDom)
  {
    doc.addPage('a4', 'landscape');
    cursorY = 14;
    const largPaisagem = doc.internal.pageSize.getWidth() - margemX * 2;
    const altUtilPaisagem = doc.internal.pageSize.getHeight() - 30;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    definirCorTexto(CORES_PDF.ink);
    doc.text(
      textoSeguroPdfDossie(`Cronograma executivo por faixa · ${dossie.projeto} (${dossie.periodo})`),
      margemX,
      cursorY,
    );
    cursorY += 4;

    const { svg, larguraVb, alturaVb } = prepararSvgParaVetorPdf(svgGanttDom);
    let largSvgMm = largPaisagem;
    let altSvgMm = (alturaVb / larguraVb) * largSvgMm;
    if (altSvgMm > altUtilPaisagem)
    {
      altSvgMm = altUtilPaisagem;
      largSvgMm = (larguraVb / alturaVb) * altSvgMm;
    }

    await renderizarSvgVetorial(svg, margemX, cursorY, largSvgMm, altSvgMm);
  }

  if (profundidade === 'completa' && itensOrdenados.length > 0)
  {
    doc.addPage('a4', 'portrait');
    cursorY = margemTopo;
    desenharDivisorSecao('Detalhamento técnico das demandas');

    // Colunas em mm a partir de margemX; textos longos quebram dentro da propria largura
    const COL = {
      codigo: { x: 1.5 },
      demanda: { x: 17, largura: 46 },
      faixa: { x: 65, largura: 26 },
      prioridade: { x: 93, largura: 17 },
      complexidade: { x: 112, largura: 21 },
      responsavel: { x: 135, largura: 22 },
      horas: { x: 159 },
      prazo: { x: 170 },
    } as const;
    const ALTURA_LINHA_TEXTO = 3.4;

    const desenharCabecalhoTabela = (): void =>
    {
      definirCorPreenchimento(CORES_PDF.field);
      definirCorTraco(CORES_PDF.line);
      doc.rect(margemX, cursorY, larguraUtil(), 6.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      definirCorTexto(CORES_PDF.muted);
      doc.text('CODIGO', margemX + COL.codigo.x, cursorY + 4.4);
      doc.text('DEMANDA', margemX + COL.demanda.x, cursorY + 4.4);
      doc.text('FAIXA', margemX + COL.faixa.x, cursorY + 4.4);
      doc.text('PRIORIDADE', margemX + COL.prioridade.x, cursorY + 4.4);
      doc.text('COMPLEXIDADE', margemX + COL.complexidade.x, cursorY + 4.4);
      doc.text('RESPONSAVEL', margemX + COL.responsavel.x, cursorY + 4.4);
      doc.text('HORAS', margemX + COL.horas.x, cursorY + 4.4);
      doc.text('PRAZO', margemX + COL.prazo.x, cursorY + 4.4);
      cursorY += 8;
    };

    const quebrar = (texto: string, largura: number, tamanho: number, estilo: 'normal' | 'bold' = 'normal'): string[] =>
    {
      doc.setFont('helvetica', estilo);
      doc.setFontSize(tamanho);
      return doc.splitTextToSize(textoSeguroPdfDossie(texto), largura) as string[];
    };

    desenharCabecalhoTabela();

    for (const item of itensOrdenados)
    {
      const tituloLinhas = quebrar(item.titulo, COL.demanda.largura, 7.8);
      const notaTexto = item.anomaliaData || item.bloqueioExterno || item.notaDecisao || '';
      const notaLinhas = notaTexto ? quebrar(notaTexto, COL.demanda.largura, 6.9) : [];
      const faixaLinhas = quebrar(ROTULOS_ONDA_DOSSIE[item.onda], COL.faixa.largura, 7.4);
      const respLinhas = quebrar(item.responsavel || 'Sem dono', COL.responsavel.largura, 7.4);
      const prioridadeLinhas = quebrar(ROTULOS_PRIORIDADE[classificarPrioridade(item)], COL.prioridade.largura, 7.4);
      const complexidadeLinhas = [
        ...quebrar(ROTULOS_COMPLEXIDADE[classificarComplexidade(item)], COL.complexidade.largura, 7.4),
        ...quebrar(ROTULOS_NIVEL_ENTREGA[classificarNivelEntrega(item)], COL.complexidade.largura, 6.6),
      ];
      const totalLinhas = Math.max(
        tituloLinhas.length + notaLinhas.length,
        faixaLinhas.length,
        respLinhas.length,
        prioridadeLinhas.length,
        complexidadeLinhas.length,
      );
      const alturaLinhaMm = Math.max(6.2, totalLinhas * ALTURA_LINHA_TEXTO + 2.4);

      if (cursorY + alturaLinhaMm > limiteY())
      {
        doc.addPage('a4', 'portrait');
        cursorY = margemTopo;
        desenharCabecalhoTabela();
      }

      const yBase = cursorY + 3.2;
      const escreverLinhas = (linhas: string[], x: number, yInicial: number): void =>
      {
        linhas.forEach((l, idx) => doc.text(l, margemX + x, yInicial + idx * ALTURA_LINHA_TEXTO));
      };

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      definirCorTexto(CORES_PDF.ink);
      doc.text(textoSeguroPdfDossie(item.codigo), margemX + COL.codigo.x, yBase);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      escreverLinhas(tituloLinhas, COL.demanda.x, yBase);

      if (notaLinhas.length > 0)
      {
        doc.setFontSize(6.9);
        definirCorTexto(item.anomaliaData ? CORES_PDF.danger : CORES_PDF.muted);
        escreverLinhas(notaLinhas, COL.demanda.x, yBase + tituloLinhas.length * ALTURA_LINHA_TEXTO);
      }

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      definirCorTexto(CORES_PDF.muted);
      escreverLinhas(faixaLinhas, COL.faixa.x, yBase);
      escreverLinhas(respLinhas, COL.responsavel.x, yBase);
      definirCorTexto(classificarPrioridade(item) === 'critica' ? CORES_PDF.danger : CORES_PDF.ink);
      escreverLinhas(prioridadeLinhas, COL.prioridade.x, yBase);
      definirCorTexto(CORES_PDF.ink);
      escreverLinhas(complexidadeLinhas.slice(0, 1), COL.complexidade.x, yBase);
      doc.setFontSize(6.6);
      definirCorTexto(CORES_PDF.muted);
      escreverLinhas(complexidadeLinhas.slice(1), COL.complexidade.x, yBase + ALTURA_LINHA_TEXTO);
      doc.setFontSize(7.4);
      doc.text(
        textoSeguroPdfDossie(`${fmt((item.horasNominais ?? 0) * dossie.parametros.fatorMargem)}h`),
        margemX + COL.horas.x,
        yBase,
      );
      doc.text(
        textoSeguroPdfDossie(formatarDataBrDossie(item.vencimento)?.slice(0, 5) || 'Sem data'),
        margemX + COL.prazo.x,
        yBase,
      );

      cursorY += alturaLinhaMm;
      definirCorTraco(CORES_PDF.line);
      doc.setLineWidth(0.15);
      doc.line(margemX, cursorY - 0.8, margemX + larguraUtil(), cursorY - 0.8);
    }
  }

  // 9. Rodape numerado em todas as paginas
  const totalPaginas = doc.getNumberOfPages();
  for (let p = 1; p <= totalPaginas; p++)
  {
    doc.setPage(p);
    const largP = doc.internal.pageSize.getWidth();
    const altP = doc.internal.pageSize.getHeight();
    definirCorTraco(CORES_PDF.line);
    doc.setLineWidth(0.2);
    doc.line(margemX, altP - 10.5, largP - margemX, altP - 10.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    definirCorTexto(CORES_PDF.muted);
    doc.text(
      textoSeguroPdfDossie(`OrbisOS · ${dossie.titulo} · ${dossie.versaoAtual}`),
      margemX,
      altP - 6.8,
    );
    doc.text(
      textoSeguroPdfDossie(`Página ${p} de ${totalPaginas}`),
      largP - margemX,
      altP - 6.8,
      { align: 'right' },
    );
  }

  const nomeArquivo = gerarNomeArquivoPdfDossie(dossie);
  doc.save(nomeArquivo);
  return nomeArquivo;
}
