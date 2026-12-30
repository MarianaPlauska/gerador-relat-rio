import type { jsPDF } from 'jspdf';
import { semAcento } from '@supervisao/core';
import { higienizarTextoPdf } from '../pdfHigiene.ts';
import { gerarDiretrizesPorPessoa, cabeAoResponsavel, type ParecerAgente } from './agenteDecisao.ts';
import { formatarDataBrDossie } from './parserAvantExpandido.ts';
import { OPACIDADE_SECUNDARIA, PALETA_IMPRESSAO as P, truncarPorPalavra, type Cena } from './pdfVetorial/cena.ts';
import { desenharCena, type FamiliasPdf } from './pdfVetorial/desenharCena.ts';
import { carregarFontesPdf, registrarFontesPdf, type FontesPdf } from './pdfVetorial/fontesPdf.ts';
import { cenaMarcaOrbis, graficoCapacidade, graficoGantt, graficoKanban, graficoLinhaTempo } from './pdfVetorial/graficos.ts';
import { cargaPorPessoaNaJanela, horasProjetadas, janelasDasOndas, ondaExecutivaDoItem, resumirOndas, rotulosDasOndas } from './pdfVetorial/ondas.ts';
import { motivoDecisaoPdf, tituloLimpoDemanda } from './guiaDossie.ts';
import { gerarResumoExecutivoPadrao } from './resumoExecutivo.ts';
import { itemCanceladoOuProrrogado, itemForaDaCargaAtiva, ROTULOS_SITUACAO_ITEM, situacaoDoItem, type AlertaAnotacaoDossie, type DossieVivo, type ItemDossie, type ResumoExecutivoDossie } from './typesDossie.ts';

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

export interface SecoesPdfDossie
{
  capacidade: boolean;
  raias: boolean;
  gantt: boolean;
  kanban: boolean;
  inativos: boolean;
  diretrizes: boolean;
  tabela: boolean;
}

export const SECOES_PDF_PADRAO: SecoesPdfDossie = {
  capacidade: true,
  raias: true,
  gantt: true,
  kanban: true,
  inativos: true,
  diretrizes: false,
  tabela: false,
};

export function partirSemViuva<T>(itens: T[], porPagina: number): T[][]
{
  if (!itens.length) return [];
  const tamanho = Math.max(4, porPagina);
  const paginas: T[][] = [];
  for (let i = 0; i < itens.length; i += tamanho) paginas.push(itens.slice(i, i + tamanho));
  const ultima = paginas.at(-1);
  const anterior = paginas.at(-2);
  if (ultima && anterior && ultima.length <= 3)
  {
    const falta = 4 - ultima.length;
    if (anterior.length - falta >= 4) ultima.unshift(...anterior.splice(anterior.length - falta, falta));
    else
    {
      anterior.push(...ultima);
      paginas.pop();
    }
  }
  return paginas.filter((pagina) => pagina.length > 0);
}

export interface OpcoesPdfDossie
{
  dossie: DossieVivo;
  parecer: ParecerAgente;
  resumoExibido: string;
  resumoExecutivo?: ResumoExecutivoDossie;
  itensOrdenados: ItemDossie[];
  profundidade: 'diretoria' | 'completa';
  secoes?: Partial<SecoesPdfDossie>;
  analiseAnotacoes?: { alertas: AlertaAnotacaoDossie[] };
}

export type GraficoPdf = 'capacidade' | 'linhaTempo' | 'gantt' | 'kanban';

export interface DocumentoPdfDossie
{
  doc: jsPDF;
  paginasGraficos: Record<GraficoPdf, number[]>;
  cenas: Cena[];
  textos: string[];
  textosPorPagina: string[][];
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
  const { dossie, resumoExibido } = opcoes;
  const secoes: SecoesPdfDossie = { ...SECOES_PDF_PADRAO, ...opcoes.secoes };
  const anotacoes = dossie.narrativaExecutiva.anotacoesAplicadas;
  const doc = new JsPdf({ orientation: 'portrait', unit: 'pt', format: 'a4', compress });
  const familias: FamiliasPdf = registrarFontesPdf(doc, fontes);
  const textos: string[] = [];
  const textosPorPagina: string[][] = [];
  let contarConteudo = true;
  const textoOriginal = doc.text.bind(doc);
  doc.text = ((t: string | string[], ...resto: unknown[]) =>
  {
    const linhas = Array.isArray(t) ? t : [t];
    textos.push(...linhas);
    if (contarConteudo)
    {
      const indice = doc.getNumberOfPages() - 1;
      while (textosPorPagina.length <= indice) textosPorPagina.push([]);
      textosPorPagina[indice]!.push(...linhas);
    }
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
  if (resumoExibido.trim())
  {
    secao('Resumo direto');
    const linhasResumo = (doc.splitTextToSize(textoSeguroPdfDossie(resumoExibido), larguraUtil()) as string[]).slice(0, 3);
    for (const linhaResumo of linhasResumo) escrever(linhaResumo, { tam: 9.4, apos: 1 });
  }
  if (anotacoes?.movidos.length)
  {
    escrever(`Ajustes da reunião de ${formatarDataBrDossie(anotacoes.aplicadaEm)} aplicados ao cronograma: ${anotacoes.movidos.join(', ')}.`, { tam: 8.8, apos: 4 });
  }

  const carga = cargaPorPessoaNaJanela(dossie);
  const meta = dossie.parametros.metaConfiancaPct ?? 85;
  const emDias = (dias: number) =>
  {
    const inteiro = Math.round(dias);
    return `${Math.abs(dias - inteiro) < 0.05 ? '' : 'cerca de '}${inteiro} ${inteiro === 1 ? 'dia' : 'dias'}`;
  };
  secao('Conta real do tempo');
  const contas = [
    ['Dias úteis reais', emDias(carga.diasUteis)],
    [`Tempo seguro (${meta}%)`, emDias(carga.diasUteis * (meta / 100))],
    ['Fatia do suporte', `${dossie.parametros.reservaSuportePct}%`],
    ['Dias livres para projetos', emDias(carga.diasUteis * (1 - dossie.parametros.reservaSuportePct / 100))],
  ];
  const colGrade = larguraUtil() / 2;
  const yGrade = y;
  contas.forEach(([rotulo, valor], indice) =>
  {
    const x = MARGEM + (indice % 2) * colGrade;
    const linhaY = yGrade + Math.floor(indice / 2) * 22;
    fonte('normal', 8);
    opacidade(OPACIDADE_SECUNDARIA);
    doc.setTextColor(P.tinta);
    doc.text(rotulo ?? '', x, linhaY + 8);
    opacidade(1);
    fonte('bold', 11);
    doc.text(valor ?? '', x + colGrade - 12, linhaY + 8, { align: 'right' });
  });
  y = yGrade + 48;

  secao('Retrato da equipe');
  const colunasEquipe = [0, 128, 198, 262, 338, 430];
  const cabecalhoEquipe = ['Responsável', 'Já entregou', 'Em aberto', 'Tempo comum', `Tempo seguro (${meta}%)`, 'Críticas/Altas'];
  fonte('bold', 7.2);
  doc.setTextColor(P.tinta);
  cabecalhoEquipe.forEach((rotulo, indice) => doc.text(rotulo, MARGEM + (colunasEquipe[indice] ?? 0), y + 8));
  y += 16;
  for (const pessoa of carga.pessoas)
  {
    const dela = Object.values(dossie.itens).filter((item) => cabeAoResponsavel(item.responsavel, pessoa.nome) && !itemCanceladoOuProrrogado(item));
    const entregues = dela.filter((item) => item.concluida || /conclu|resolv/i.test(item.statusOriginal)).length;
    const abertos = dela.length - entregues;
    const criticas = dela.filter((item) => /critic|alta/i.test(item.prioridadeOriginal ?? '') || item.prioridadeManual === 'critica' || item.prioridadeManual === 'alta').length;
    const valores = [
      pessoa.nome.split(' ')[0] ?? pessoa.nome,
      String(entregues),
      String(abertos),
      `${fmt(pessoa.capacidadeTotal)}h`,
      `${fmt(pessoa.capacidadePlanejavel)}h`,
      String(criticas),
    ];
    fonte('normal', 8);
    valores.forEach((valor, indice) => doc.text(valor, MARGEM + (colunasEquipe[indice] ?? 0), y + 8));
    y += 13;
  }

  if (secoes.capacidade)
  {
    const capacidade = graficoCapacidade(dossie, larguraUtil());
    const alturaTitulo = 36;
    if ((limiteY() - y - alturaTitulo) / capacidade.altura < 0.85) novaPagina('portrait');
    secao('Capacidade por pessoa');
    cena(capacidade, 'capacidade', Math.min(1, (limiteY() - y) / capacidade.altura));
  }

  if (secoes.raias)
  {
    novaPagina('landscape');
    tituloPaisagem('Linha do tempo por pessoa', '2 raias por pessoa.');
    const linhaTempo = graficoLinhaTempo(dossie, larguraUtil());
    cena(linhaTempo, 'linhaTempo', Math.min(1, (limiteY() - y) / linhaTempo.altura));
  }

  if (secoes.gantt || secoes.kanban)
  {
    novaPagina('landscape');
    tituloPaisagem('Gantt e kanban por onda', 'Início, vencimento e teto da janela.');
    if (secoes.gantt)
    {
      const gantt = graficoGantt(dossie, larguraUtil(), 8)[0];
      const faixa = secoes.kanban ? Math.max(160, (limiteY() - y) / 2 - 8) : limiteY() - y - 8;
      if (gantt) cena(gantt, 'gantt', Math.min(1, faixa / gantt.altura));
    }
    if (secoes.kanban) cena(graficoKanban(dossie, larguraUtil(), Math.max(140, limiteY() - y - 8)), 'kanban');
  }

  novaPagina('portrait');
  secao('O que manter, adiantar ou adiar');
  const ondas = resumirOndas(dossie);
  const acaoDe = (onda: string) => onda === 'DEZ' ? 'Manter' : onda === 'VIRADA' ? 'Adiantar' : 'Adiar';
  const linhasDecisao = ondas.flatMap((onda) => onda.itens.slice(0, 2).map((item) => ({
    fazer: acaoDe(onda.onda),
    tarefa: `${item.codigo} ${tituloLimpoDemanda(item.titulo)}`,
    prazo: formatarDataBrDossie(item.vencimento).slice(0, 5) || 'Sem data',
    motivo: motivoDecisaoPdf(item.notaDecisao, rotulosDasOndas(dossie)[onda.onda], onda.onda === 'DEZ'),
  }))).slice(0, 8);
  const colunasDecisao = [0, 58, 262, 320];
  const cabecalhoDecisao = ['O que fazer', 'Tarefa AVANT', 'Novo prazo', 'Motivo'];
  fonte('bold', 8);
  doc.setTextColor(P.tinta);
  cabecalhoDecisao.forEach((rotulo, indice) => doc.text(rotulo, MARGEM + (colunasDecisao[indice] ?? 0), y + 8));
  y += 14;
  if (!linhasDecisao.length) escrever('Nenhuma tarefa na base desta versão.', { tam: 8.4, apos: 2 });
  for (const linha of linhasDecisao)
  {
    fonte('normal', 8);
    const celulas = [linha.fazer, linha.tarefa, linha.prazo, linha.motivo].map((valor, indice) =>
    {
      const partes = doc.splitTextToSize(textoSeguroPdfDossie(valor), (colunasDecisao[indice + 1] ?? larguraUtil()) - (colunasDecisao[indice] ?? 0) - 12) as string[];
      return partes.length > 3 ? [...partes.slice(0, 2), `${partes[2]!.trimEnd()}...`] : partes;
    });
    const alturaLinha = Math.max(...celulas.map((linhas) => linhas.length)) * 10 + 5;
    garantir(alturaLinha);
    fonte('normal', 8);
    celulas.forEach((linhas, coluna) =>
      linhas.forEach((parte, indice) => doc.text(parte, MARGEM + (colunasDecisao[coluna] ?? 0), y + 8 + indice * 10)));
    y += alturaLinha;
  }

  secao('Plano de ação');
  const plano = opcoes.resumoExecutivo ?? gerarResumoExecutivoPadrao(dossie);
  const metade = larguraUtil() / 2;
  const parteA = plano.regrasOperacao.protecao.slice(0, 4);
  const parteB = plano.regrasOperacao.suporteAlinhamento.slice(0, 4);
  const yPlano = y;
  fonte('bold', 9);
  doc.text('Parte A, fechar a janela atual', MARGEM, yPlano + 9);
  doc.text('Parte B, puxar o principal da próxima janela', MARGEM + metade + 8, yPlano + 9);
  const escreverParte = (itens: string[], x: number) =>
  {
    let linhaY = yPlano + 24;
    fonte('normal', 8);
    for (const item of itens)
    {
      for (const parte of doc.splitTextToSize(textoSeguroPdfDossie(item), metade - 16) as string[])
      {
        doc.text(parte, x, linhaY);
        linhaY += 10;
      }
      linhaY += 3;
    }
    return linhaY;
  };
  y = Math.max(escreverParte(parteA, MARGEM), escreverParte(parteB, MARGEM + metade + 8)) + 4;

  const confirmacoes = plano.ocultarConfirmacoesPdf ? [] : plano.confirmacoesGestao.filter((item) => textoSeguroPdfDossie(item));
  if (confirmacoes.length)
  {
    garantir(36 + confirmacoes.length * 12);
    secao('Confirmações pendentes da gestão');
    for (const item of confirmacoes) escrever(item, { tam: 8.2, apos: 1 });
  }

  const inativos = opcoes.itensOrdenados.filter((item) => itemCanceladoOuProrrogado(item));
  if (secoes.inativos && inativos.length)
  {
    secao(`Cancelados e prorrogados (${inativos.length})`);
    for (const item of inativos)
    {
      const dono = item.responsavel ? ` · ${item.responsavel.split(' ')[0]}` : '';
      escrever(
        `${item.codigo} ${tituloLimpoDemanda(item.titulo).slice(0, 70)} · ${ROTULOS_SITUACAO_ITEM[situacaoDoItem(item)]}${dono} · ${fmt(item.horasNominais ?? 0)}h`,
        { tam: 8, apos: 1 },
      );
    }
  }

  if (secoes.diretrizes)
  {
    const diretrizes = gerarDiretrizesPorPessoa(dossie);
    const altura = 28 + diretrizes.length * 12;
    if (y + altura <= limiteY() || diretrizes.length > 3) 
    {
      if (y + altura > limiteY()) novaPagina('portrait');
      secao('Diretrizes');
      for (const pessoa of diretrizes)
      {
        const frase = (doc.splitTextToSize(textoSeguroPdfDossie(`${pessoa.nome.split(' ')[0]}: ${pessoa.diretriz}`), larguraUtil()) as string[])[0] ?? '';
        escrever(frase, { tam: 8, apos: 1 });
      }
    }
  }

  if (secoes.tabela)
  {
    const linhasTabela = opcoes.itensOrdenados
      .filter((item) => !itemForaDaCargaAtiva(item))
      .sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR', { numeric: true }));
    const janelas = janelasDasOndas(dossie);
    const colunas = [
      { rotulo: 'Código', largura: 54 },
      { rotulo: 'Demanda', largura: larguraUtil() - 54 - 76 - 104 - 46 },
      { rotulo: 'Onda', largura: 76 },
      { rotulo: 'Responsável', largura: 104 },
      { rotulo: 'Horas', largura: 46 },
    ];
    for (const bloco of partirSemViuva(linhasTabela, 60))
    {
      if (y + 40 + (bloco.length + 1) * 15 > limiteY()) novaPagina('portrait');
      secao('Tabela completa');
      const topoQuadro = y;
      const alturaLinha = Math.min(15, (limiteY() - topoQuadro) / (bloco.length + 1));
      const desenharLinha = (celulas: string[], indice: number) =>
      {
        const yLinha = topoQuadro + indice * alturaLinha;
        if (indice % 2 === 0)
        {
          opacidade(indice === 0 ? 0.5 : 0.18);
          doc.setFillColor(P.estrutura);
          doc.rect(MARGEM, yLinha, larguraUtil(), alturaLinha, 'F');
          opacidade(1);
        }
        fonte(indice === 0 ? 'bold' : 'normal', 7.5);
        doc.setTextColor(P.tinta);
        let x = MARGEM;
        colunas.forEach((coluna, i) =>
        {
          const valor = truncarPorPalavra(textoSeguroPdfDossie(celulas[i]), (trecho) => doc.getTextWidth(trecho) <= coluna.largura - 12);
          const direita = i === colunas.length - 1;
          doc.text(valor, direita ? x + coluna.largura - 6 : x + 6, yLinha + alturaLinha / 2 + 2.6, direita ? { align: 'right' } : {});
          x += coluna.largura;
        });
      };
      desenharLinha(colunas.map((coluna) => coluna.rotulo), 0);
      bloco.forEach((item, i) => desenharLinha([
        item.codigo,
        tituloLimpoDemanda(item.titulo),
        rotulosDasOndas(dossie)[ondaExecutivaDoItem(item, janelas)],
        item.responsavel.trim() || 'Sem responsável',
        `${fmt(horasProjetadas(item, dossie))} h`,
      ], i + 1));
      y = topoQuadro + (bloco.length + 1) * alturaLinha;
      doc.setDrawColor(P.estrutura);
      doc.setLineWidth(0.5);
      doc.rect(MARGEM, topoQuadro, larguraUtil(), y - topoQuadro, 'S');
      y += 8;
    }
  }

  contarConteudo = false;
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
    doc.text('PL Brasil Health & Safety · Equipe DEV/KITU · Elaborado por Mariana Coutinho', MARGEM, yRodape);
    doc.text(`Página ${p} de ${total}`, largura() - MARGEM, yRodape, { align: 'right' });
    opacidade(1);
  }

  return { doc, paginasGraficos, cenas, textos, textosPorPagina };
}

export async function gerarPdfDossieCliente(opcoes: OpcoesPdfDossie): Promise<DocumentoPdfDossie>
{
  const [{ jsPDF }, fontes] = await Promise.all([
    import('jspdf'),
    carregarFontesPdf().catch(() => undefined),
  ]);
  return montarPdfDossie(jsPDF as unknown as ConstrutorJsPdf, fontes, opcoes);
}

export async function exportarPdfDossieCliente(opcoes: OpcoesPdfDossie): Promise<string>
{
  const { doc } = await gerarPdfDossieCliente(opcoes);
  const nomeArquivo = gerarNomeArquivoPdfDossie(opcoes.dossie);
  doc.save(nomeArquivo);
  return nomeArquivo;
}
