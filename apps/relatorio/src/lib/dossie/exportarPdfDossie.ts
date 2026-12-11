import type { jsPDF } from 'jspdf';
import { semAcento } from '@supervisao/core';
import { higienizarTextoPdf } from '../pdfHigiene.ts';
import {
  classificarComplexidade,
  classificarNivelEntrega,
  classificarPrioridade,
  explicarMetodologia,
  gerarDiretrizesPorPessoa,
  type ParecerAgente,
} from './agenteDecisao.ts';
import { formatarDataBrDossie } from './parserAvantExpandido.ts';
import { OPACIDADE_SECUNDARIA, PALETA_IMPRESSAO as P, type Cena } from './pdfVetorial/cena.ts';
import { desenharCena, type FamiliasPdf } from './pdfVetorial/desenharCena.ts';
import { carregarFontesPdf, registrarFontesPdf, type FontesPdf } from './pdfVetorial/fontesPdf.ts';
import { cenaMarcaOrbis, graficoCapacidade, graficoGantt, graficoKanban, graficoLinhaTempo } from './pdfVetorial/graficos.ts';
import { janelasDasOndas, ondaExecutivaDoItem, resumirOndas, ROTULOS_ONDA_EXECUTIVA } from './pdfVetorial/ondas.ts';
import { decisoesBinarias, matrizTradeOffs, sintetizarOndas } from './pdfVetorial/sinteseExecutiva.ts';
import {
  ROTULOS_COMPLEXIDADE,
  ROTULOS_NIVEL_ENTREGA,
  ROTULOS_PRIORIDADE,
  type AlertaAnotacaoDossie,
  type DossieVivo,
  type ItemDossie,
  type NivelComplexidade,
  type NivelEntrega,
} from './typesDossie.ts';

export const AUTORA_DOSSIE = 'Mariana Coutinho';

export function textoSeguroPdfDossie(bruto: string | undefined): string
{
  if (!bruto) return '';
  return higienizarTextoPdf(bruto)
    .replace(/MPlauska/gi, AUTORA_DOSSIE)
    .replace(/[⚑🚩]/g, '[!]')
    .replace(/[★]/g, '[*]')
    .replace(/[•]/g, '·')
    .replace(/[…]/g, '...')
    .replace(/[^\x09\x0A\x0D\x20-\xFF]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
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

export interface OpcoesPdfDossie
{
  dossie: DossieVivo;
  parecer: ParecerAgente;
  resumoExibido: string;
  itensOrdenados: ItemDossie[];
  profundidade: 'diretoria' | 'completa';
  analiseAnotacoes?: { alertas: AlertaAnotacaoDossie[] };
}

export type GraficoPdf = 'capacidade' | 'linhaTempo' | 'gantt' | 'kanban';

export interface DocumentoPdfDossie
{
  doc: jsPDF;
  paginasGraficos: Record<GraficoPdf, number[]>;
  cenas: Cena[];
  textos: string[];
}

type ConstrutorJsPdf = new (opcoes: { orientation: 'portrait' | 'landscape'; unit: 'pt'; format: 'a4'; compress: boolean }) => jsPDF;
type DocComGState = jsPDF & { GState: new (o: { opacity: number }) => unknown };

const MARGEM = 40;
const fmt = (n: number): string => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

export function montarPdfDossie(
  JsPdf: ConstrutorJsPdf,
  fontes: FontesPdf | undefined,
  opcoes: OpcoesPdfDossie,
  compress = true,
): DocumentoPdfDossie
{
  const { dossie, parecer, resumoExibido, itensOrdenados, profundidade } = opcoes;
  const anotacoes = dossie.narrativaExecutiva.anotacoesAplicadas;
  const analiseAnotacoes = opcoes.analiseAnotacoes ?? anotacoes;
  const doc = new JsPdf({ orientation: 'portrait', unit: 'pt', format: 'a4', compress });
  const familias: FamiliasPdf = registrarFontesPdf(doc, fontes);
  const textos: string[] = [];
  const textoOriginal = doc.text.bind(doc);
  doc.text = ((t: string | string[], ...resto: unknown[]) =>
  {
    textos.push(...(Array.isArray(t) ? t : [t]));
    return (textoOriginal as (...a: unknown[]) => jsPDF)(t, ...resto);
  }) as jsPDF['text'];

  const paginasGraficos: Record<GraficoPdf, number[]> = { capacidade: [], linhaTempo: [], gantt: [], kanban: [] };
  const cenas: Cena[] = [];
  const largura = () => doc.internal.pageSize.getWidth();
  const altura = () => doc.internal.pageSize.getHeight();
  const larguraUtil = () => largura() - MARGEM * 2;
  const limiteY = () => altura() - MARGEM - 6;
  let y = MARGEM;

  const opacidade = (op: number) => doc.setGState(new (doc as DocComGState).GState({ opacity: op }));
  const fonte = (peso: 'normal' | 'bold', tam: number) =>
  {
    doc.setFont(familias.sans, peso);
    doc.setFontSize(tam);
  };
  const novaPagina = (orientacao: 'portrait' | 'landscape') =>
  {
    doc.addPage('a4', orientacao);
    y = MARGEM;
  };
  const garantir = (h: number) =>
  {
    if (y + h > limiteY()) novaPagina('portrait');
  };
  const escrever = (
    texto: string,
    o: { tam?: number; peso?: 'normal' | 'bold'; cor?: string; op?: number; recuo?: number; largura?: number; apos?: number } = {},
  ) =>
  {
    const limpo = textoSeguroPdfDossie(texto);
    if (!limpo) return;
    const tam = o.tam ?? 9.2;
    fonte(o.peso ?? 'normal', tam);
    doc.setTextColor(o.cor ?? P.tinta);
    if (o.op) opacidade(o.op);
    const linhas = doc.splitTextToSize(limpo, o.largura ?? larguraUtil() - (o.recuo ?? 0)) as string[];
    for (const linha of linhas)
    {
      garantir(tam * 1.3);
      doc.text(textoSeguroPdfDossie(linha), MARGEM + (o.recuo ?? 0), y + tam);
      y += tam * 1.32;
    }
    if (o.op) opacidade(1);
    y += o.apos ?? 4;
  };
  const secao = (titulo: string) =>
  {
    garantir(40);
    y += 8;
    doc.setDrawColor(P.estrutura);
    doc.setLineWidth(0.6);
    doc.line(MARGEM, y, MARGEM + larguraUtil(), y);
    y += 6;
    escrever(titulo, { tam: 11.5, peso: 'bold', apos: 6 });
  };
  const cena = (c: Cena, grafico: GraficoPdf, escala = 1) =>
  {
    cenas.push(c);
    paginasGraficos[grafico].push(doc.getNumberOfPages());
    desenharCena(doc, c, MARGEM, y, escala, familias);
    y += c.altura * escala + 8;
  };
  const tituloPaisagem = (titulo: string, subtitulo: string) =>
  {
    escrever(titulo, { tam: 13, peso: 'bold', apos: 1 });
    escrever(subtitulo, { tam: 8.4, op: OPACIDADE_SECUNDARIA, apos: 10 });
  };

  // Página 1 (retrato): capa limpa, síntese por onda, decisões, trocas e capacidade.
  desenharCena(doc, cenaMarcaOrbis(10), MARGEM, 28, 1, familias);
  fonte('bold', 7.4);
  opacidade(OPACIDADE_SECUNDARIA);
  doc.setTextColor(P.tinta);
  doc.text('OrbisOS · Dossiê executivo', MARGEM + 15, 36);
  opacidade(1);
  y = 52;
  escrever(dossie.titulo, { tam: 18, peso: 'bold', apos: 2 });
  escrever(
    `Projeto ${dossie.projeto} · ${dossie.periodo} · Posição de ${formatarDataBrDossie(dossie.dataReferencia)} · Versão ${dossie.versaoAtual} · Elaborado por ${AUTORA_DOSSIE}`,
    { tam: 8.4, op: OPACIDADE_SECUNDARIA, apos: 6 },
  );
  if (resumoExibido.trim()) escrever(resumoExibido, { tam: 9.4, apos: 4 });
  if (anotacoes?.movidos.length)
  {
    escrever(`Ajustes da reunião de ${formatarDataBrDossie(anotacoes.aplicadaEm)} aplicados ao cronograma: ${anotacoes.movidos.join(', ')}.`, { tam: 8.8, apos: 4 });
  }

  const resumo = resumirOndas(dossie);
  secao('Síntese decisória por onda');
  const corStatus = { ok: P.seguro, atencao: P.atencao, estouro: P.estouro } as const;
  for (const linha of sintetizarOndas(dossie, resumo))
  {
    garantir(26);
    doc.setFillColor(corStatus[linha.status]);
    doc.rect(MARGEM, y + 2.5, 6, 6, 'F');
    escrever(linha.rotulo, { tam: 9.2, peso: 'bold', recuo: 12, apos: 0 });
    escrever(linha.frase, { tam: 8.8, recuo: 12, apos: 5 });
  }

  secao('Decisões pendentes da gestão');
  const decisoes = decisoesBinarias(dossie, analiseAnotacoes, resumo);
  if (!decisoes.length) escrever('Nenhuma decisão pendente: o plano cabe na capacidade sem trocas.', { tam: 8.8, op: OPACIDADE_SECUNDARIA });
  decisoes.forEach((d, i) =>
  {
    escrever(`${i + 1}. ${d.pergunta}`, { tam: 8.9, peso: 'bold', apos: 1 });
    escrever(`Opção A: ${d.opcaoA}`, { tam: 8.6, recuo: 12, apos: 0 });
    escrever(`Opção B: ${d.opcaoB}`, { tam: 8.6, recuo: 12, apos: 5 });
  });

  secao('Matriz de trocas (1 para 1)');
  const trocas = matrizTradeOffs(dossie);
  if (!trocas.length) escrever('Nenhuma troca necessária para manter cada pessoa em até 85% da capacidade planejável.', { tam: 8.8, op: OPACIDADE_SECUNDARIA });
  else
  {
    const colunas = [
      { titulo: 'Pessoa', x: 0, w: 58 },
      { titulo: 'Entra', x: 62, w: 128 },
      { titulo: 'Sai', x: 194, w: 150 },
      { titulo: 'Efeito', x: 348, w: larguraUtil() - 348 },
    ];
    garantir(20);
    doc.setFillColor(P.estrutura);
    opacidade(0.35);
    doc.rect(MARGEM, y, larguraUtil(), 15, 'F');
    opacidade(1);
    fonte('bold', 7.6);
    doc.setTextColor(P.tinta);
    for (const c of colunas) doc.text(c.titulo, MARGEM + c.x + 3, y + 10.5);
    y += 18;
    for (const t of trocas)
    {
      fonte('normal', 8.2);
      const celulas = [t.pessoa, t.entra, t.sai, t.efeito].map((v, i) => doc.splitTextToSize(textoSeguroPdfDossie(v), colunas[i]!.w - 4) as string[]);
      const h = Math.max(...celulas.map((c) => c.length)) * 10.6 + 4;
      garantir(h);
      celulas.forEach((linhas, i) => linhas.forEach((l, k) => doc.text(l, MARGEM + colunas[i]!.x + 3, y + 8.6 + k * 10.6)));
      y += h;
      doc.setDrawColor(P.estrutura);
      doc.setLineWidth(0.4);
      doc.line(MARGEM, y - 1.5, MARGEM + larguraUtil(), y - 1.5);
    }
  }

  const capacidade = graficoCapacidade(dossie, larguraUtil());
  secao('Capacidade por pessoa em dezembro');
  garantir(capacidade.altura);
  cena(capacidade, 'capacidade');

  // Páginas 2 a 4 (paisagem): linha do tempo, Gantt por onda e kanban.
  novaPagina('landscape');
  tituloPaisagem('Linha do tempo por pessoa', 'Cada pessoa tem duas raias: o limite combinado é de duas frentes em paralelo.');
  const linhaTempo = graficoLinhaTempo(dossie, larguraUtil());
  cena(linhaTempo, 'linhaTempo', Math.min(1, (limiteY() - y) / linhaTempo.altura));

  const paginasGantt = graficoGantt(dossie, larguraUtil());
  paginasGantt.forEach((c, i) =>
  {
    novaPagina('landscape');
    tituloPaisagem(
      `Cronograma por onda${paginasGantt.length > 1 ? ` (${i + 1} de ${paginasGantt.length})` : ''}`,
      'Barras pela data de início e prazo do AVANT. "!" indica data inválida; "Dep." indica dependência de terceiro.',
    );
    cena(c, 'gantt', Math.min(1, (limiteY() - y) / c.altura));
  });

  novaPagina('landscape');
  tituloPaisagem('Kanban executivo por onda', 'Teto seguro: quantas entregas cabem na janela com 85% de confiança.');
  cena(graficoKanban(dossie, larguraUtil(), limiteY() - y - 20), 'kanban');

  // Página 5 em diante (retrato): diretrizes, tabela completa e metodologia.
  novaPagina('portrait');
  secao('Diretrizes de direcionamento por pessoa');
  for (const d of gerarDiretrizesPorPessoa(dossie))
  {
    escrever(`${d.nome} · ${fmt(d.horasProjetadas)} h de ${fmt(d.capacidadeHoras)} h (${d.percentualUso}%, ${d.rotuloStatus})`, { tam: 9, peso: 'bold', apos: 1 });
    const niveis = (Object.keys(ROTULOS_NIVEL_ENTREGA) as NivelEntrega[]).map((n) => `${ROTULOS_NIVEL_ENTREGA[n]}: ${d.porNivel[n]}`).join(' · ');
    const complexidades = (Object.keys(ROTULOS_COMPLEXIDADE) as NivelComplexidade[])
      .map((c) => `${ROTULOS_COMPLEXIDADE[c].toLowerCase()} ${d.porComplexidade[c]}`)
      .join(', ');
    escrever(`${d.totalEntregas} entregas · ${niveis} · Complexidade ${complexidades}`, { tam: 8, op: OPACIDADE_SECUNDARIA, recuo: 8, apos: 1 });
    escrever(`Diretriz: ${d.diretriz}`, { tam: 8.6, recuo: 8, apos: 6 });
  }
  const aplicadas = dossie.narrativaExecutiva.diretrizesAplicadas ?? [];
  if (aplicadas.length)
  {
    escrever('Diretrizes da supervisão aplicadas ao cronograma', { tam: 9, peso: 'bold', apos: 1 });
    for (const registro of aplicadas) escrever(`· ${registro}`, { tam: 8.4, recuo: 8, apos: 2 });
  }

  if (profundidade === 'completa' && itensOrdenados.length)
  {
    const janelas = janelasDasOndas(dossie);
    secao('Detalhamento das demandas');
    const COL = {
      codigo: { x: 2, w: 44 },
      demanda: { x: 48, w: 128 },
      onda: { x: 180, w: 68 },
      prioridade: { x: 252, w: 48 },
      complexidade: { x: 302, w: 64 },
      responsavel: { x: 370, w: 66 },
      horas: { x: 440, w: 34 },
      prazo: { x: 478, w: 36 },
    } as const;
    const LINHA = 9.6;
    const cabecalho = () =>
    {
      doc.setFillColor(P.estrutura);
      opacidade(0.35);
      doc.rect(MARGEM, y, larguraUtil(), 16, 'F');
      opacidade(1);
      fonte('bold', 6.8);
      doc.setTextColor(P.tinta);
      const titulos: Array<[keyof typeof COL, string]> = [
        ['codigo', 'CÓDIGO'], ['demanda', 'DEMANDA'], ['onda', 'ONDA'], ['prioridade', 'PRIORIDADE'],
        ['complexidade', 'COMPLEXIDADE'], ['responsavel', 'RESPONSÁVEL'], ['horas', 'HORAS'], ['prazo', 'PRAZO'],
      ];
      for (const [chave, titulo] of titulos) doc.text(titulo, MARGEM + COL[chave].x, y + 10.8);
      y += 20;
    };
    const quebrar = (texto: string, w: number, tam: number, peso: 'normal' | 'bold' = 'normal') =>
    {
      fonte(peso, tam);
      return doc.splitTextToSize(textoSeguroPdfDossie(texto), w) as string[];
    };
    garantir(40);
    cabecalho();
    for (const item of itensOrdenados)
    {
      const titulo = quebrar(item.titulo, COL.demanda.w, 7.8);
      const nota = item.anomaliaData || item.bloqueioExterno || item.notaDecisao || '';
      const notaLinhas = nota ? quebrar(nota, COL.demanda.w, 6.9) : [];
      const onda = quebrar(ROTULOS_ONDA_EXECUTIVA[ondaExecutivaDoItem(item, janelas)], COL.onda.w, 7.4);
      const resp = quebrar(item.responsavel || 'Sem dono', COL.responsavel.w, 7.4);
      const prioridade = quebrar(ROTULOS_PRIORIDADE[classificarPrioridade(item)], COL.prioridade.w, 7.4);
      const complexidade = quebrar(ROTULOS_COMPLEXIDADE[classificarComplexidade(item)], COL.complexidade.w, 7.4);
      const nivel = quebrar(ROTULOS_NIVEL_ENTREGA[classificarNivelEntrega(item)], COL.complexidade.w, 6.6);
      const linhas = Math.max(titulo.length + notaLinhas.length, onda.length, resp.length, prioridade.length, complexidade.length + nivel.length);
      const h = Math.max(18, linhas * LINHA + 7);
      if (y + h > limiteY())
      {
        novaPagina('portrait');
        cabecalho();
      }
      const yb = y + 9;
      const escreverEm = (ls: string[], x: number, y0: number) => ls.forEach((l, i) => doc.text(l, MARGEM + x, y0 + i * LINHA));

      doc.setFont(familias.mono, familias.monoTemNegrito ? 'bold' : 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(P.tinta);
      doc.text(textoSeguroPdfDossie(item.codigo), MARGEM + COL.codigo.x, yb);
      fonte('normal', 7.8);
      escreverEm(titulo, COL.demanda.x, yb);
      if (notaLinhas.length)
      {
        fonte('normal', 6.9);
        doc.setTextColor(item.anomaliaData ? P.estouro : P.tinta);
        if (!item.anomaliaData) opacidade(OPACIDADE_SECUNDARIA);
        escreverEm(notaLinhas, COL.demanda.x, yb + titulo.length * LINHA);
        opacidade(1);
        doc.setTextColor(P.tinta);
      }
      fonte('normal', 7.4);
      escreverEm(onda, COL.onda.x, yb);
      escreverEm(resp, COL.responsavel.x, yb);
      doc.setTextColor(classificarPrioridade(item) === 'critica' ? P.estouro : P.tinta);
      escreverEm(prioridade, COL.prioridade.x, yb);
      doc.setTextColor(P.tinta);
      escreverEm(complexidade, COL.complexidade.x, yb);
      fonte('normal', 6.6);
      opacidade(OPACIDADE_SECUNDARIA);
      escreverEm(nivel, COL.complexidade.x, yb + complexidade.length * LINHA);
      opacidade(1);
      fonte('normal', 7.4);
      doc.text(`${fmt((item.horasNominais ?? 0) * dossie.parametros.fatorMargem)} h`, MARGEM + COL.horas.x, yb);
      doc.text(formatarDataBrDossie(item.vencimento).slice(0, 5) || 'Sem data', MARGEM + COL.prazo.x, yb);
      y += h;
      doc.setDrawColor(P.estrutura);
      doc.setLineWidth(0.4);
      doc.line(MARGEM, y - 2, MARGEM + larguraUtil(), y - 2);
    }
  }

  secao('Como as contas foram feitas');
  for (const m of explicarMetodologia(parecer, dossie.parametros))
  {
    escrever(m.titulo, { tam: 9, peso: 'bold', apos: 1 });
    escrever(m.conta, { tam: 8.4, recuo: 8, apos: 1 });
    escrever(m.porque, { tam: 8.4, recuo: 8, op: OPACIDADE_SECUNDARIA, apos: 6 });
  }

  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++)
  {
    doc.setPage(p);
    const yRodape = altura() - 22;
    doc.setDrawColor(P.estrutura);
    doc.setLineWidth(0.5);
    doc.line(MARGEM, yRodape - 10, largura() - MARGEM, yRodape - 10);
    fonte('normal', 7.2);
    doc.setTextColor(P.tinta);
    opacidade(OPACIDADE_SECUNDARIA);
    doc.text(textoSeguroPdfDossie(`OrbisOS · ${dossie.titulo} · ${dossie.versaoAtual} · Elaborado por ${AUTORA_DOSSIE}`), MARGEM, yRodape);
    doc.text(`Página ${p} de ${total}`, largura() - MARGEM, yRodape, { align: 'right' });
    opacidade(1);
  }

  return { doc, paginasGraficos, cenas, textos };
}

export async function exportarPdfDossieCliente(opcoes: OpcoesPdfDossie): Promise<string>
{
  const [{ jsPDF }, fontes] = await Promise.all([
    import('jspdf'),
    carregarFontesPdf().catch(() => undefined),
  ]);
  const { doc } = montarPdfDossie(jsPDF as unknown as ConstrutorJsPdf, fontes, opcoes);
  const nomeArquivo = gerarNomeArquivoPdfDossie(opcoes.dossie);
  doc.save(nomeArquivo);
  return nomeArquivo;
}
