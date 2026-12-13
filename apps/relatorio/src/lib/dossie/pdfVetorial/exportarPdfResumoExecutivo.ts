import type { jsPDF } from 'jspdf';
import type { ResumoExecutivoDossie, DossieVivo } from '../typesDossie.ts';
import { montarDadosResumoExecutivo } from '../resumoExecutivo.ts';
import { AUTORA_DOSSIE, gerarNomeArquivoPdfDossie } from '../exportarPdfDossie.ts';
import { higienizarTextoPdf } from '../../pdfHigiene.ts';
import { PALETA_IMPRESSAO as P } from './cena.ts';
import { carregarFontesPdf, registrarFontesPdf, type FontesPdf } from './fontesPdf.ts';

type ConstrutorJsPdf = new (opcoes: { orientation: 'portrait'; unit: 'pt'; format: 'a4'; compress: boolean }) => jsPDF;

export interface DocumentoResumoExecutivo
{
  doc: jsPDF;
  textos: string[];
}

const MARGEM = 36;
const RODAPE = 'PL Brasil Health & Safety · Equipe DEV/KITU · Elaborado por Mariana Coutinho';
const semTracos = (texto: string) => higienizarTextoPdf(texto).replace(/[—–]/g, '-').replace(/\s+/g, ' ').trim();
const fmt = (valor: number) => valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

export function montarPdfResumoExecutivo(
  JsPdf: ConstrutorJsPdf,
  fontes: FontesPdf | undefined,
  dossie: DossieVivo,
  resumo: ResumoExecutivoDossie,
  compress = false,
): DocumentoResumoExecutivo
{
  const doc = new JsPdf({ orientation: 'portrait', unit: 'pt', format: 'a4', compress });
  const familias = registrarFontesPdf(doc, fontes);
  const textos: string[] = [];
  const textoOriginal = doc.text.bind(doc);
  doc.text = ((texto: string | string[], ...resto: unknown[]) =>
  {
    textos.push(...(Array.isArray(texto) ? texto : [texto]));
    return (textoOriginal as (...args: unknown[]) => jsPDF)(texto, ...resto);
  }) as jsPDF['text'];

  const largura = doc.internal.pageSize.getWidth();
  const altura = doc.internal.pageSize.getHeight();
  const util = largura - MARGEM * 2;
  const fim = altura - 44;
  let y = 34;
  const sans = (tam: number, bold = false) =>
  {
    doc.setFont(familias.sans, bold ? 'bold' : 'normal');
    doc.setFontSize(tam);
    doc.setTextColor(P.tinta);
  };
  const mono = (tam: number, bold = false) =>
  {
    doc.setFont(familias.mono, bold && familias.monoTemNegrito ? 'bold' : 'normal');
    doc.setFontSize(tam);
    doc.setTextColor(P.tinta);
  };
  const dividir = (texto: string, max: number, fonte = familias.sans, peso: 'normal' | 'bold' = 'normal') =>
  {
    doc.setFont(fonte, peso);
    const linhas = doc.splitTextToSize(semTracos(texto), max) as string[];
    return linhas;
  };
  const texto = (valor: string, x: number, linhaY: number, max: number, tam: number, opcoes: { bold?: boolean; color?: string; fonte?: string; maxLinhas?: number } = {}) =>
  {
    const linhasBrutas = dividir(valor, max, opcoes.fonte ?? familias.sans, opcoes.bold ? 'bold' : 'normal');
    const maxLinhas = opcoes.maxLinhas ?? 2;
    const linhas = linhasBrutas.slice(0, maxLinhas);
    if (linhasBrutas.length > maxLinhas && linhas.length) linhas[linhas.length - 1] = `${linhas.at(-1)!.replace(/\.{3}$/, '').slice(0, Math.max(1, linhas.at(-1)!.length - 3))}...`;
    sans(tam, opcoes.bold);
    if (opcoes.fonte) doc.setFont(opcoes.fonte, 'normal');
    if (opcoes.color) doc.setTextColor(opcoes.color);
    doc.text(linhas, x, linhaY);
    return linhas.length * tam * 1.16;
  };
  const linha = (a: number, b: number, c: number, d: number, cor: string = P.estrutura, grossura = 0.6, tracejada = false) =>
  {
    doc.setDrawColor(cor);
    doc.setLineWidth(grossura);
    doc.setLineDashPattern(tracejada ? [3, 2] : [], 0);
    doc.line(a, b, c, d);
    doc.setLineDashPattern([], 0);
  };
  const retangulo = (x: number, top: number, w: number, h: number, fill?: string, stroke: string = P.estrutura, sw = 0.6) =>
  {
    if (fill) doc.setFillColor(fill);
    doc.setDrawColor(stroke);
    doc.setLineWidth(sw);
    doc.rect(x, top, w, h, fill ? 'FD' : 'S');
  };
  const tituloSecao = (rotulo: string) =>
  {
    sans(9, true);
    doc.text(semTracos(rotulo), MARGEM, y + 9);
    y += 15;
  };
  const rodape = (pagina: number) =>
  {
    linha(MARGEM, altura - 30, largura - MARGEM, altura - 30);
    sans(7.1);
    doc.setTextColor(P.tinta);
    doc.text(RODAPE, MARGEM, altura - 18);
    doc.text(`${pagina} / 2`, largura - MARGEM, altura - 18, { align: 'right' });
  };
  const dados = montarDadosResumoExecutivo(dossie, resumo);

  // Página 1: decisão, indicadores, capacidade e entregas da janela.
  sans(19, true);
  doc.text('Resumo Executivo', MARGEM, y + 17);
  y += 23;
  sans(8.2);
  doc.setTextColor(P.tinta);
  doc.text(`${semTracos(dados.projeto)} · ${semTracos(dados.titulo)} · Janela ${dados.janela} · Base AVANT`, MARGEM, y + 1);
  const tomStatus = dados.chancePct >= 75 ? P.seguro : dados.chancePct >= 45 ? P.atencao : P.estouro;
  const selo = `Plano Seguro: ${dados.chancePct}% de chance`;
  const seloW = doc.getTextWidth(selo) + 14;
  retangulo(largura - MARGEM - seloW, y - 15, seloW, 20, '#FFFFFF', tomStatus, 0.8);
  sans(8, true);
  doc.setTextColor(tomStatus);
  doc.text(semTracos(selo), largura - MARGEM - seloW + 7, y - 2);
  y += 11;
  linha(MARGEM, y, largura - MARGEM, y, P.tinta, 0.9);
  y += 10;

  tituloSecao('Resumo direto');
  const resumoLinhas = dividir(dados.resumo.resumoDireto, util - 22);
  const resumoMostrado = resumoLinhas.slice(0, 3);
  const resumoAltura = Math.max(36, resumoMostrado.length * 11 + 12);
  retangulo(MARGEM, y, util, resumoAltura, '#FFFFFF', P.estrutura, 0.6);
  doc.setDrawColor(tomStatus);
  doc.setLineWidth(2.2);
  doc.line(MARGEM + 1, y + 2, MARGEM + 1, y + resumoAltura - 2);
  sans(8.6);
  doc.text(resumoMostrado, MARGEM + 11, y + 14);
  y += resumoAltura + 8;

  const kpis = [
    ['Entregas na janela', String(dados.entregasJanela)],
    ['Ocupação planejada', `${dados.ocupacaoPct}%`],
    ['Frentes simultâneas', String(dados.frentesSimultaneas)],
    ['Decisões da gestão', String(dados.decisoesGestao)],
  ];
  const gap = 6;
  const kpiW = (util - gap * 3) / 4;
  for (let i = 0; i < kpis.length; i++)
  {
    const x = MARGEM + i * (kpiW + gap);
    retangulo(x, y, kpiW, 37, '#FFFFFF', P.estrutura, 0.6);
    sans(7.2);
    doc.setTextColor(P.tinta);
    doc.text(kpis[i]![0]!, x + 6, y + 11);
    mono(11, true);
    doc.text(kpis[i]![1]!, x + 6, y + 28);
  }
  y += 47;

  tituloSecao('1. Capacidade por Pessoa');
  const chartLabelW = 95;
  const valueW = 95;
  const barX = MARGEM + chartLabelW;
  const barW = util - chartLabelW - valueW - 8;
  const chartTop = y;
  const maxH = Math.max(1, ...dados.pessoas.map((p) => p.capacidadeTotal), 40);
  const unitW = barW / maxH;
  const rowH = dados.pessoas.length > 7 ? 17 : 22;
  const pessoasExibidas = dados.pessoas.slice(0, 8);
  for (const [i, pessoa] of pessoasExibidas.entries())
  {
    const linhaY = chartTop + i * rowH;
    sans(7.1, true);
    doc.text(semTracos(pessoa.nome.split(' ')[0] ?? pessoa.nome), MARGEM, linhaY + 9);
    const larguraTotal = Math.min(barW, pessoa.capacidadeTotal * unitW);
    const larguraUtil = Math.min(larguraTotal, pessoa.capacidadeUtil * unitW);
    const larguraHoras = Math.min(larguraUtil, pessoa.horas * unitW);
    retangulo(barX, linhaY + 2, larguraTotal, 10, '#E5E7EB', '#E5E7EB', 0.2);
    if (larguraUtil > 0) retangulo(barX, linhaY + 2, larguraUtil, 10, '#FFFFFF', P.estrutura, 0.35);
    if (larguraHoras > 0) retangulo(barX, linhaY + 2, larguraHoras, 10, pessoa.sobrecarregada ? P.estouro : P.seguro, pessoa.sobrecarregada ? P.estouro : P.seguro, 0.2);
    const corte = Math.min(barW, pessoa.capacidadeTotal * 0.7 * unitW);
    linha(barX + corte, linhaY - 1, barX + corte, linhaY + 15, P.atencao, 0.8, true);
    mono(7.1);
    doc.text(`${fmt(pessoa.horas)}h / ${fmt(pessoa.capacidadeUtil)}h (${pessoa.ocupacaoPct}%)`, barX + barW + 7, linhaY + 9);
  }
  if (dados.pessoas.length > pessoasExibidas.length)
  {
    sans(6.8);
    doc.text(`${dados.pessoas.length - pessoasExibidas.length} pessoas adicionais no dossiê completo`, MARGEM, chartTop + pessoasExibidas.length * rowH + 8);
  }
  y = chartTop + pessoasExibidas.length * rowH + 8;
  sans(6.8);
  doc.setTextColor(P.tinta);
  const legenda = [
    ['■', P.seguro, 'Dentro do limite'],
    ['■', P.estouro, 'Acima do limite'],
    ['■', '#E5E7EB', `Reserva de suporte ${dados.reservaSuportePct}%`],
    ['┊', P.atencao, 'Corte saudável 70%'],
  ] as const;
  let lx = MARGEM;
  for (const [simbolo, cor, rotulo] of legenda)
  {
    doc.setTextColor(cor);
    doc.text(simbolo, lx, y);
    doc.setTextColor(P.tinta);
    doc.text(rotulo, lx + 9, y);
    lx += doc.getTextWidth(rotulo) + 28;
  }
  y += 10;

  tituloSecao('2. O que Fecha na Janela Atual');
  const col = [MARGEM, MARGEM + 56, MARGEM + 238, MARGEM + 345, MARGEM + 397];
  const cabH = 15;
  retangulo(MARGEM, y, util, cabH, '#F1F5F9', P.estrutura, 0.4);
  const cab = ['Código', 'Entrega', 'Responsável', 'Esforço', 'Situação'];
  const larg = [52, 176, 103, 48, 60];
  for (let i = 0; i < cab.length; i++)
  {
    sans(6.8, true);
    doc.text(cab[i]!, col[i]! + 3, y + 10);
  }
  y += cabH;
  const linhasFechamento = dados.fechaAgora.slice(0, 8);
  const rowHTable = 14;
  for (const [i, item] of linhasFechamento.entries())
  {
    if (i % 2 === 1) retangulo(MARGEM, y, util, rowHTable, '#F8FAFC', '#F8FAFC', 0.1);
    mono(6.6, true);
    doc.text(semTracos(item.codigo), col[0]! + 3, y + 9);
    texto(item.entrega, col[1]! + 3, y + 9, larg[1]! - 6, 6.6, { maxLinhas: 1 });
    texto(item.responsavel, col[2]! + 3, y + 9, larg[2]! - 6, 6.4, { maxLinhas: 1 });
    mono(6.5);
    doc.text(`${fmt(item.esforco)}h`, col[3]! + 3, y + 9);
    texto(item.situacao, col[4]! + 3, y + 9, larg[4]! - 5, 6.2, { maxLinhas: 1 });
    linha(MARGEM, y + rowHTable, MARGEM + util, y + rowHTable, P.estrutura, 0.3);
    y += rowHTable;
  }
  const restantes = Math.max(0, dados.fechaAgora.length - linhasFechamento.length);
  if (restantes)
  {
    sans(6.7);
    doc.text(`${restantes} entregas adicionais detalhadas no PDF Dossiê Completo.`, MARGEM + 3, y + 9);
    y += rowHTable;
  }
  rodape(1);

  // Página 2: ondas seguintes, confirmações e regras curtas de operação.
  doc.addPage('a4', 'portrait');
  y = 38;
  sans(15, true);
  doc.text('Continuação do Resumo Executivo', MARGEM, y + 14);
  y += 25;
  sans(8);
  doc.text(`${semTracos(dados.projeto)} · Versão ${semTracos(dossie.versaoAtual)}`, MARGEM, y);
  y += 16;
  linha(MARGEM, y, largura - MARGEM, y, P.tinta, 0.9);
  y += 12;

  tituloSecao('3. O que Vai para Virada, Janeiro, 1º Trimestre e Pausa');
  const waveX = [MARGEM, MARGEM + 108, MARGEM + 308];
  const waveWidths = [104, 196, util - 300];
  retangulo(MARGEM, y, util, 15, '#F1F5F9', P.estrutura, 0.4);
  for (const [i, label] of ['Onda / Janela', 'Demandas e Responsáveis', 'Motivo Objetivo'].entries())
  {
    sans(6.9, true);
    doc.text(label, waveX[i]! + 3, y + 10);
  }
  y += 15;
  const linhasOnda = dados.proximasOndas.filter((onda) => onda.itens.length > 0 || onda.onda === 'Em espera' || onda.onda === 'Pausa');
  for (const [i, onda] of linhasOnda.entries())
  {
    const itens = onda.itens;
    const demandas = itens.length
      ? itens.map((item) => `${item.codigo} ${item.responsavel.split(' ')[0]}`).join(', ')
      : 'Sem entregas alocadas';
    const motivos = [...new Set(itens.map((item) => item.motivo))].join('; ') || 'Sem motivo registrado';
    const demandaLinhas = dividir(demandas, waveWidths[1]! - 8).slice(0, 3);
    const motivoLinhas = dividir(motivos, waveWidths[2]! - 8).slice(0, 3);
    const rowH = Math.max(29, Math.max(demandaLinhas.length, motivoLinhas.length) * 8 + 10);
    if (i % 2 === 1) retangulo(MARGEM, y, util, rowH, '#F8FAFC', '#F8FAFC', 0.1);
    texto(onda.onda, waveX[0]! + 3, y + 11, waveWidths[0]! - 6, 7, { bold: true, maxLinhas: 2 });
    texto(onda.janela, waveX[0]! + 3, y + 22, waveWidths[0]! - 6, 6.1, { maxLinhas: 2 });
    texto(demandas, waveX[1]! + 3, y + 10, waveWidths[1]! - 8, 6.6, { maxLinhas: 3 });
    texto(motivos, waveX[2]! + 3, y + 10, waveWidths[2]! - 8, 6.6, { maxLinhas: 3 });
    linha(MARGEM, y + rowH, MARGEM + util, y + rowH, P.estrutura, 0.3);
    y += rowH;
  }
  y += 8;

  tituloSecao('4. Confirmações Necessárias da Gestão');
  const confirmacoes = dados.resumo.confirmacoesGestao.length ? dados.resumo.confirmacoesGestao : ['Confirmar prioridades e prazos com a gestão.'];
  for (const [i, confirmacao] of confirmacoes.slice(0, 7).entries())
  {
    sans(7.4, true);
    doc.text(`${i + 1}.`, MARGEM + 2, y + 8);
    const h = texto(confirmacao, MARGEM + 18, y + 8, util - 22, 7.2, { maxLinhas: 2 });
    y += Math.max(13, h + 3);
  }
  const faltamConfirmacoes = confirmacoes.length - Math.min(confirmacoes.length, 7);
  if (faltamConfirmacoes > 0)
  {
    sans(6.8);
    doc.text(`${faltamConfirmacoes} confirmações adicionais salvas no dossiê.`, MARGEM + 18, y + 8);
    y += 12;
  }
  y += 4;

  tituloSecao('5. Regras de Operação até o Recesso');
  const gapCol = 12;
  const colW = (util - gapCol) / 2;
  const colY = y;
  const colunas = [
    { titulo: 'Proteção do Cronograma', linhas: dados.resumo.regrasOperacao.protecao, x: MARGEM },
    { titulo: 'Suporte e Alinhamento', linhas: dados.resumo.regrasOperacao.suporteAlinhamento, x: MARGEM + colW + gapCol },
  ];
  const alturasColuna: number[] = [];
  for (const coluna of colunas)
  {
    sans(7.5, true);
    doc.text(semTracos(coluna.titulo), coluna.x, colY + 9);
    let cy = colY + 20;
    for (const regra of coluna.linhas.slice(0, 4))
    {
      doc.setFillColor(P.tinta);
      doc.circle(coluna.x + 2, cy + 1, 1.2, 'F');
      const h = texto(regra, coluna.x + 8, cy + 4, colW - 10, 6.8, { maxLinhas: 2 });
      cy += Math.max(12, h + 3);
    }
    alturasColuna.push(cy - colY);
  }
  const alturaRegras = Math.max(...alturasColuna, 35) + 3;
  linha(MARGEM + colW + gapCol / 2, colY, MARGEM + colW + gapCol / 2, colY + alturaRegras, P.estrutura, 0.5);
  y = colY + alturaRegras;

  rodape(2);
  doc.setProperties({ title: semTracos(`Resumo Executivo ${dados.projeto}`), subject: semTracos(dados.janela), author: AUTORA_DOSSIE });
  return { doc, textos };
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
