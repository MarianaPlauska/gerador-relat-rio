import type { jsPDF } from 'jspdf';
import { semAcento } from '@supervisao/core';
import { higienizarTextoPdf } from '../pdfHigiene.ts';
import { gerarDiretrizesPorPessoa, type ParecerAgente } from './agenteDecisao.ts';
import { formatarDataBrDossie } from './parserAvantExpandido.ts';
import { OPACIDADE_SECUNDARIA, PALETA_IMPRESSAO as P, truncarPorPalavra, type Cena } from './pdfVetorial/cena.ts';
import { desenharCena, type FamiliasPdf } from './pdfVetorial/desenharCena.ts';
import { analisarPeriodo, fmtHoras } from './analisePeriodo.ts';
import { carregarFontesPdf, registrarFontesPdf, type FontesPdf } from './pdfVetorial/fontesPdf.ts';
import { cenaMarcaOrbis, graficoCapacidade, graficoEquipe, graficoGantt, graficoKanban, graficoLinhaTempo } from './pdfVetorial/graficos.ts';
import { horasProjetadas, janelasDasOndas, ondaExecutivaDoItem, resumirOndas, rotulosDasOndas } from './pdfVetorial/ondas.ts';
import { tituloLimpoDemanda } from './guiaDossie.ts';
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
  let numeroSecao = 0;
  const numerado = (titulo: string) => `${++numeroSecao}. ${titulo}`;
  // "Título: texto" sai com o título em negrito na mesma linha
  const itemComTitulo = (titulo: string, texto: string, tam = 8.8) =>
  {
    fonte('bold', tam);
    const cabeca = titulo ? `${textoSeguroPdfDossie(titulo)}: ` : '';
    const larguraCabeca = doc.getTextWidth(cabeca);
    fonte('normal', tam);
    const palavras = textoSeguroPdfDossie(texto).split(' ');
    const linhas: string[] = [];
    let atual = '';
    for (const palavra of palavras)
    {
      const tentativa = atual ? `${atual} ${palavra}` : palavra;
      if (doc.getTextWidth(tentativa) > larguraUtil() - 10 - (linhas.length ? 0 : larguraCabeca) && atual)
      {
        linhas.push(atual);
        atual = palavra;
      }
      else atual = tentativa;
    }
    linhas.push(atual);
    garantir(linhas.length * tam * 1.32 + 3);
    doc.setTextColor(P.tinta);
    doc.setFillColor(P.seguro);
    doc.rect(MARGEM, y + tam * 0.5, 3, 3, 'F');
    linhas.forEach((linha, indice) =>
    {
      if (!indice && cabeca)
      {
        fonte('bold', tam);
        doc.text(cabeca, MARGEM + 10, y + tam);
        fonte('normal', tam);
      }
      doc.text(linha, MARGEM + 10 + (indice ? 0 : larguraCabeca), y + tam);
      y += tam * 1.32;
    });
    y += 3;
  };
  const itemDeLinha = (linha: string, maximoTitulo = 60) =>
  {
    const corte = linha.indexOf(': ');
    const temTitulo = corte > 0 && corte < maximoTitulo;
    itemComTitulo(temTitulo ? linha.slice(0, corte) : '', temTitulo ? linha.slice(corte + 2) : linha, 8.6);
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
    fonte('normal', 9.4);
    const linhasResumo = (doc.splitTextToSize(textoSeguroPdfDossie(resumoExibido), larguraUtil()) as string[]).slice(0, 8);
    for (const linhaResumo of linhasResumo) escrever(linhaResumo, { tam: 9.4, apos: 1 });
  }
  if (anotacoes?.movidos.length)
  {
    escrever(`Ajustes da reunião de ${formatarDataBrDossie(anotacoes.aplicadaEm)} aplicados ao cronograma: ${anotacoes.movidos.join(', ')}.`, { tam: 8.8, apos: 4 });
  }

  const analise = analisarPeriodo(dossie);
  const { conta } = analise;
  const historico = dossie.historico;
  const meta = dossie.parametros.metaConfiancaPct ?? 85;
  secao(numerado(analise.precisaMexer ? 'Por que precisamos mexer no cronograma' : 'Como o cronograma cabe no período'));
  for (const motivo of analise.motivos) itemComTitulo(motivo.titulo, motivo.texto);

  secao(numerado('Como a conta do tempo foi feita'));
  const contas: Array<[string, string, string]> = [
    ['Dias de trabalho reais', `${conta.diasCalendario} no calendário, menos ${conta.fimDeSemana} de fim de semana, menos ${conta.folgas} de recesso e feriado`, `${conta.diasUteis} dias`],
    ...(historico?.horasSeguras ? [[`Tempo seguro de entrega (${meta}%)`, `tempo que cobriu ${meta}% das ${historico.entregues} tarefas já entregues`, `${fmtHoras(historico.horasSeguras)}h`] as [string, string, string]] : []),
    ...(historico?.suporte ? [['Fatia do suporte', `${historico.suporte} chamados em ${historico.total} tarefas lidas; o plano reserva ${conta.reservaPct}%`, `${Math.round((historico.suporte / historico.total) * 100)}%`] as [string, string, string]] : []),
    ['Dias livres para projetos', `${conta.diasUteis} dias úteis x ${100 - conta.reservaPct}%, por pessoa`, `cerca de ${conta.diasLivres} dias`],
  ];
  for (const [rotulo, formula, resultado] of contas)
  {
    garantir(16);
    doc.setTextColor(P.tinta);
    fonte('bold', 8.4);
    doc.text(rotulo, MARGEM, y + 9);
    doc.text(resultado, MARGEM + larguraUtil(), y + 9, { align: 'right' });
    fonte('normal', 8.4);
    opacidade(OPACIDADE_SECUNDARIA);
    doc.text(formula, MARGEM + 138, y + 9);
    opacidade(1);
    y += 15;
  }

  const equipeCena = graficoEquipe(analise.equipe, conta.reservaPct, larguraUtil());
  garantir(48 + equipeCena.altura + (historico ? 20 + analise.equipe.length * 13 : 0));
  secao(numerado('Como está a equipe hoje'));
  cenas.push(equipeCena);
  desenharCena(doc, equipeCena, MARGEM, y, 1, familias);
  y += equipeCena.altura + 8;
  if (historico)
  {
    const colunasEquipe = [0, 170, 250, 335, 425];
    const cabecalhoEquipe = ['Responsável', 'Já entregou', 'Em aberto', 'Tempo comum', `Tempo seguro (${meta}%)`];
    const linhaEquipe = (valores: string[], peso: 'normal' | 'bold') =>
    {
      fonte(peso, 8);
      doc.setTextColor(P.tinta);
      valores.forEach((valor, indice) => doc.text(textoSeguroPdfDossie(valor), MARGEM + (colunasEquipe[indice] ?? 0), y + 8));
      y += 13;
    };
    linhaEquipe(cabecalhoEquipe, 'bold');
    for (const pessoa of analise.equipe)
    {
      linhaEquipe([
        pessoa.nome,
        String(pessoa.entregues ?? 0),
        String(pessoa.abertas),
        pessoa.horasComum !== undefined ? `${fmtHoras(pessoa.horasComum)}h` : 'sem base',
        pessoa.horasSeguras !== undefined ? `${fmtHoras(pessoa.horasSeguras)}h` : 'poucas entregas',
      ], 'normal');
    }
  }

  // sem dia útil na janela atual a barra por pessoa seria só estouro: entra a conta por janela
  if (secoes.capacidade && janelasDasOndas(dossie).DEZ.diasUteis === 0)
  {
    const rotulos = rotulosDasOndas(dossie);
    const ddmm = (iso: string) => formatarDataBrDossie(iso).slice(0, 5);
    garantir(110);
    secao('Quanto cabe em cada janela');
    const linhaJanela = (valores: string[], peso: 'normal' | 'bold', cor: string = P.tinta) =>
    {
      fonte(peso, 8);
      doc.setTextColor(cor);
      valores.forEach((valor, indice) => doc.text(textoSeguroPdfDossie(valor), MARGEM + [0, 170, 250, 335, 425][indice]!, y + 8));
      y += 13;
    };
    linhaJanela(['Janela', 'Marcadas', 'Costuma fechar', 'Horas marcadas', 'Horas livres'], 'bold');
    for (const r of resumirOndas(dossie))
    {
      const marcadas = r.itens.filter((item) => !itemForaDaCargaAtiva(item)).length;
      const estoura = marcadas > 0 && (r.ocupacaoPct > 100 || !r.janela.diasUteis);
      linhaJanela([
        `${rotulos[r.onda]}, ${ddmm(r.janela.inicio)} a ${ddmm(r.janela.fim)}`,
        String(marcadas),
        String(r.tetoSeguro),
        `${fmt(r.horas)}h`,
        r.janela.diasUteis ? `${fmt(r.capacidadeHoras)}h` : 'sem dia útil',
      ], estoura ? 'bold' : 'normal', estoura ? P.estouro : P.tinta);
    }
  }
  if (secoes.capacidade && janelasDasOndas(dossie).DEZ.diasUteis > 0)
  {
    const capacidade = graficoCapacidade(dossie, larguraUtil());
    const alturaTitulo = 36;
    if ((limiteY() - y - alturaTitulo) / capacidade.altura < 0.85) novaPagina('portrait');
    secao('Capacidade por pessoa');
    cena(capacidade, 'capacidade', Math.min(1, (limiteY() - y) / capacidade.altura));
  }

  const temVisual = secoes.raias || secoes.gantt || secoes.kanban;
  if (temVisual) numeroSecao += 1;
  if (secoes.raias)
  {
    novaPagina('landscape');
    tituloPaisagem(`${numeroSecao}. Novo cronograma: linha do tempo por pessoa`, 'Cada barra é uma tarefa, na data marcada para ela.');
    const linhaTempo = graficoLinhaTempo(dossie, larguraUtil());
    cena(linhaTempo, 'linhaTempo', Math.min(1, (limiteY() - y) / linhaTempo.altura));
  }

  if (secoes.gantt || secoes.kanban)
  {
    novaPagina('landscape');
    const linhasGantt = secoes.kanban ? 8 : 22;
    const noCronograma = resumirOndas(dossie).reduce((soma, r) => soma + r.itens.length, 0);
    const notaDatas = secoes.gantt && noCronograma > linhasGantt
      ? `As barras mostram as ${linhasGantt} primeiras de ${noCronograma} tarefas. ${secoes.kanban ? 'O quadro abaixo e a seção seguinte trazem as demais.' : 'A seção seguinte traz as demais.'}`
      : 'Início, vencimento e quanto cabe em cada janela.';
    tituloPaisagem(`${numeroSecao}. Novo cronograma: ${secoes.gantt && secoes.kanban ? 'datas e quadro por janela' : secoes.gantt ? 'datas por janela' : 'quadro por janela'}`, notaDatas);
    if (secoes.gantt)
    {
      const gantt = graficoGantt(dossie, larguraUtil(), linhasGantt)[0];
      const faixa = secoes.kanban ? Math.max(160, (limiteY() - y) / 2 - 8) : limiteY() - y - 8;
      if (gantt) cena(gantt, 'gantt', Math.min(1, faixa / gantt.altura));
    }
    if (secoes.kanban) cena(graficoKanban(dossie, larguraUtil(), Math.max(140, limiteY() - y - 19)), 'kanban');
  }

  if (temVisual) novaPagina('portrait');
  secao(numerado('O que vamos manter, adiantar ou adiar'));
  const colunasDecisao = [0, 92, 318, 384];
  const larguraColuna = (indice: number) => (colunasDecisao[indice + 1] ?? larguraUtil() + 10) - (colunasDecisao[indice] ?? 0) - 10;
  const cabecalhoDecisao = () =>
  {
    fonte('bold', 8);
    doc.setTextColor(P.tinta);
    ['O que fazer', 'Tarefas', 'Prazo', 'Por que decidimos assim'].forEach((rotulo, indice) => doc.text(rotulo, MARGEM + (colunasDecisao[indice] ?? 0), y + 8));
    y += 14;
  };
  const partir = (texto: string, coluna: number, peso: 'normal' | 'bold' = 'normal') =>
  {
    fonte(peso, 8);
    return doc.splitTextToSize(textoSeguroPdfDossie(texto), larguraColuna(coluna)) as string[];
  };
  // título que é uma descrição inteira fica em duas linhas; o texto todo continua no sistema
  const emDuasLinhas = (texto: string) =>
  {
    const linhas = partir(texto, 1);
    if (linhas.length < 3) return linhas;
    const resto = linhas.slice(1).join(' ');
    return [linhas[0]!, truncarPorPalavra(resto, (trecho) => doc.getTextWidth(trecho) <= larguraColuna(1))];
  };
  cabecalhoDecisao();
  if (!analise.grupos.length) escrever('Nenhuma tarefa em aberto nesta versão.', { tam: 8.4, apos: 2 });
  for (const grupo of analise.grupos)
  {
    const fazer = partir(grupo.fazer, 0, 'bold');
    const janela = [...partir(grupo.janela, 0), ...(grupo.prazo && !secoes.tabela ? partir(grupo.prazo, 0) : [])];
    const motivo = partir(grupo.motivo, 3);
    const tarefas = grupo.pessoas.flatMap((p) => [
      { texto: p.nome, titulo: true, prazo: '' },
      // com a tabela completa no mesmo PDF, o título e o prazo já estão lá
      ...(secoes.tabela
        ? partir(p.tarefas.map((t) => t.codigo).join(', '), 1).map((texto) => ({ texto, titulo: false, prazo: '' }))
        : p.tarefas.flatMap((t) => emDuasLinhas(`${t.codigo} ${t.titulo}`).map((texto, indice) => ({ texto, titulo: false, prazo: indice ? '' : t.prazo })))),
    ]);
    const cabeca = Math.max(fazer.length + janela.length, motivo.length, Math.min(tarefas.length, 3));
    if (y + cabeca * 10 + 6 > limiteY())
    {
      novaPagina('portrait');
      cabecalhoDecisao();
    }
    doc.setDrawColor(P.estrutura);
    doc.setLineWidth(0.4);
    doc.line(MARGEM, y, MARGEM + larguraUtil(), y);
    y += 3;
    const topo = y;
    const escreverColuna = (linhas: string[], coluna: number, peso: 'normal' | 'bold', desde = 0) =>
    {
      fonte(peso, 8);
      doc.setTextColor(P.tinta);
      linhas.forEach((linha, indice) => doc.text(linha, MARGEM + (colunasDecisao[coluna] ?? 0), topo + 8 + (desde + indice) * 10));
    };
    escreverColuna(fazer, 0, 'bold');
    escreverColuna(janela, 0, 'normal', fazer.length);
    if (secoes.tabela) escreverColuna(partir(grupo.prazo || 'Ver tabela', 2), 2, 'normal');
    escreverColuna(motivo, 3, 'normal');
    let minimoY = topo + cabeca * 10;
    for (const linha of tarefas)
    {
      if (y + 11 > limiteY())
      {
        novaPagina('portrait');
        cabecalhoDecisao();
        fonte('bold', 8);
        doc.setTextColor(P.tinta);
        [...fazer, '(continuação)'].forEach((parte, indice) => doc.text(parte, MARGEM, y + 8 + indice * 10));
        minimoY = y + (fazer.length + 1) * 10;
      }
      fonte(linha.titulo ? 'bold' : 'normal', 8);
      doc.setTextColor(P.tinta);
      doc.text(linha.texto, MARGEM + (colunasDecisao[1] ?? 0), y + 8);
      if (linha.prazo) doc.text(linha.prazo, MARGEM + (colunasDecisao[2] ?? 0), y + 8);
      y += 10;
    }
    y = Math.max(y, minimoY);
    y += 4;
  }

  const comTexto = opcoes.itensOrdenados.filter((item) => !itemCanceladoOuProrrogado(item) && textoSeguroPdfDossie(item.textoPdf));
  if (comTexto.length)
  {
    garantir(80);
    secao(numerado('Detalhe das tarefas'));
    for (const item of comTexto)
    {
      garantir(38);
      escrever(`${item.codigo} ${tituloLimpoDemanda(item.titulo)}`, { tam: 9, peso: 'bold', apos: 1 });
      const linhas = item.textoPdf!.split('\n').map((linha) => linha.trim()).filter(Boolean);
      linhas.forEach((linha, indice) => escrever(linha, { tam: 8.8, apos: indice === linhas.length - 1 ? 7 : 1 }));
    }
  }

  const plano = opcoes.resumoExecutivo ?? gerarResumoExecutivoPadrao(dossie);
  const alturaPlano = 60 + (plano.regrasOperacao.protecao.length + plano.regrasOperacao.suporteAlinhamento.length) * 26;
  if (y + alturaPlano > limiteY() && alturaPlano < altura() - MARGEM * 2) novaPagina('portrait');
  secao(numerado('Plano de ação'));
  for (const [titulo, linhas] of [[analise.parteA.titulo, plano.regrasOperacao.protecao], [analise.parteB.titulo, plano.regrasOperacao.suporteAlinhamento]] as const)
  {
    escrever(titulo, { tam: 9.4, peso: 'bold', apos: 4 });
    for (const linha of linhas) itemDeLinha(linha);
    y += 4;
  }

  for (const [titulo, texto] of [['Diretrizes da supervisão', dossie.narrativaExecutiva.diretrizesSupervisao], ['Anotações e combinados', dossie.narrativaExecutiva.observacoesGestao]] as const)
  {
    const linhas = (texto ?? '').split('\n').map((linha) => linha.replace(/^[\s·•*-]+/, '').trim()).filter((linha) => textoSeguroPdfDossie(linha));
    if (!linhas.length) continue;
    garantir(36 + Math.min(linhas.length, 4) * 16);
    secao(titulo);
    for (const linha of linhas) itemComTitulo('', linha);
  }

  const confirmacoes = plano.ocultarConfirmacoesPdf ? [] : plano.confirmacoesGestao.filter((item) => textoSeguroPdfDossie(item));
  if (confirmacoes.length)
  {
    garantir(36 + confirmacoes.length * 26);
    secao('Confirmações pendentes da gestão');
    for (const item of confirmacoes) itemDeLinha(item, 80);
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
    const altura = 44 + diretrizes.length * 24;
    if (y + altura <= limiteY() || diretrizes.length > 3 || secoes.tabela)
    {
      if (y + altura > limiteY()) novaPagina('portrait');
      secao('Orientação por pessoa');
      for (const pessoa of diretrizes)
      {
        escrever(`${pessoa.nome.split(' ')[0]}: ${pessoa.diretriz}`, { tam: 8, apos: 2 });
      }
    }
  }

  if (secoes.tabela)
  {
    const linhasTabela = opcoes.itensOrdenados
      .filter((item) => !itemForaDaCargaAtiva(item))
      .sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR', { numeric: true }));
    const janelas = janelasDasOndas(dossie);
    const prazos = new Map(analise.grupos.flatMap((g) => g.pessoas.flatMap((p) => p.tarefas.map((t) => [t.codigo, t.prazo] as const))));
    const colunas = [
      { rotulo: 'Código', largura: 54 },
      { rotulo: 'Demanda', largura: larguraUtil() - 54 - 76 - 104 - 64 - 46 },
      { rotulo: 'Janela', largura: 76 },
      { rotulo: 'Responsável', largura: 104 },
      { rotulo: 'Prazo', largura: 64 },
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
        prazos.get(item.codigo) ?? '',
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
