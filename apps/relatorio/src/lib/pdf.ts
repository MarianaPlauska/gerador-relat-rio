import pdfMake from 'pdfmake/build/pdfmake';
import type { Content, CustomTableLayout, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces';
import
{
  aplicarControle, diarioDoPeriodo, estaConcluido, estatisticasDoPlano, filtrarRegistros, itensDaFase, kpisDosItens, ordenarCardsResumidos, pendenciasPorEtapa, progressoDosItens, situacaoDaFase, lerDicionario, mapaDeDores, mapaDeFrentes, nomesSecoes, nomesTotais, posicaoNaFaixa,
  prazoDaFoto, resumirSerie, resumoDoFluxo, ritmoPorPessoa, segundaDaSemana, semanaDoAno, serieSemanal, somarDias, textoProjecao,
  type Bloco, type CardSnapshot, type CorSemaforo, type CriterioOrdenacaoCards, type ItemPlano, type Modelo, type ResumoSerie, type Ritmo, type SecaoPadrao, type Tendencia, type TotaisPainel,
} from '@supervisao/core';
import mono400 from '@fontsource/martian-mono/files/martian-mono-latin-400-normal.woff?url';
import mono700 from '@fontsource/martian-mono/files/martian-mono-latin-700-normal.woff?url';
import display600 from '@fontsource/schibsted-grotesk/files/schibsted-grotesk-latin-600-normal.woff?url';
import display700 from '@fontsource/schibsted-grotesk/files/schibsted-grotesk-latin-700-normal.woff?url';
import texto400 from '@fontsource/source-sans-3/files/source-sans-3-latin-400-normal.woff?url';
import texto400i from '@fontsource/source-sans-3/files/source-sans-3-latin-400-italic.woff?url';
import texto600 from '@fontsource/source-sans-3/files/source-sans-3-latin-600-normal.woff?url';
import type { Dados, NotasRelatorio } from './armazenamento.ts';
import { svgDoFluxo } from './fluxograma.ts';
import { ROTULO_CAUSA, auditarFila, frasesDaAuditoria, leituraDaEquipe, leituraDaEvolucao, semanasComLeitura, temaCitaNumero, textoDoPlano } from './auditoriaFila.ts';
import { cores, svgBarrasComparadas, svgBarrasEmpilhadas, svgLinha, svgLinhas } from './graficos.ts';
import { etapasDoItem, historicoDasSemanas, metaDoMes } from './governanca.ts';
import { dataCurta, dataMedia, hoje, semaforoDoRelatorio, type Contexto } from './semana.ts';
import { fraseDoImpacto, impactoDaConclusao } from './impacto.ts';
import { NOMES_NO_PRAZO, calibracao, configDe, fechamentoDaSemana, slePorTipo, wipPorPessoa } from './fluxo/motorFluxo.ts';
import { fotosDoProjeto } from './visao.ts';
import { explicarSituacao, formatarEmissao } from './situacao.ts';
import { MODELOS_EXECUTIVOS, painelExecutivo } from './textosExecutivo.ts';
import { higienizarDocumentoPdf, higienizarTextoPdf, normalizarAutorPdf } from './pdfHigiene.ts';
import { consolidarMemoriaProjeto } from './previsao/memoriaHistorica.ts';
import { montarMotorProbabilistico } from './previsao/motorProbabilistico.ts';
import { analisarSemana, arrumarNumeros, bloqueiosEmTextoCorrido, encurtarFechadas, semListaImportada, type TextosSemana } from './semana/analiseSemanal.ts';
import { analisarConsumoTempo, analisarExcedente, calcularProbabilidadePdi } from './semana/analiseTempo.ts';
import { analisarSemanaPorCategoria, classificarDemanda, fotoAnteriorDoProjeto } from './semana/classificacao.ts';
import { dependenciaExplicita, montarCadeiasDependencia, montarExcedentesImpacto, montarQuadroPessoas, resolverMotivoAtraso, svgMapaDependencias } from './semana/impactoSemana.ts';

const corTendencia: Record<Tendencia, string> = { melhorou: cores.verde, piorou: cores.vermelho, igual: cores.suave, neutra: cores.suave };
const nomesSemaforo: Record<CorSemaforo, string> = { verde: 'No caminho', amarelo: 'Atenção', vermelho: 'Em risco' };

const limparTextoGestao = (texto: string) => texto
  .replaceAll('→', ' para ')
  .replaceAll('➔', ' para ')
  .replace(/\bno_ritmo\b/g, 'No ritmo')
  .replace(/\bem_risco\b/g, 'Em risco')
  .replace(/\b\d+\s+indicadores?\b/gi, '')
  .replace(/CSV\s+demandas-plbrasil[^)\s,;]*/gi, 'Planilha do painel')
  .replace(/\(\s*,/g, '(')
  .replace(/\s{2,}/g, ' ')
  .replace(/\s+([,.;])/g, '$1')
  .trim();
const corSemaforo: Record<CorSemaforo, string> = { verde: cores.verde, amarelo: cores.amarelo, vermelho: cores.vermelho };
const nomesOrdemTarefas: Record<CriterioOrdenacaoCards, string> = {
  prioridade_maior: 'prioridade e tempo, da maior para a menor',
  card_maior: 'número do card, do maior para o menor',
  card_menor: 'número do card, do menor para o maior',
  nomes_parecidos: 'assuntos parecidos juntos',
  datas_proximas: 'prazo mais próximo primeiro',
  datas_distantes: 'prazo mais longo primeiro',
};
const nomesRitmo: Record<Ritmo, string> = { no_ritmo: 'No ritmo', em_risco: 'Em risco', atrasado: 'Atrasado' };
const corRitmo: Record<Ritmo, string> = { no_ritmo: cores.verde, em_risco: cores.amarelo, atrasado: cores.vermelho };
const nomesStatus: Record<ItemPlano['status'], string> = { a_fazer: 'a fazer', fazendo: 'fazendo', feito: 'feito', bloqueado: 'bloqueado', adiado: 'adiado' };
const corStatus = (s: ItemPlano['status']) => (s === 'feito' ? cores.verde : s === 'bloqueado' || s === 'adiado' ? cores.vermelho : cores.suave);
const nomesCausa: Record<string, string> = {
  requisito_mudou: 'Requisito mudou', dependencia_externa: 'Dependência externa', estimativa_errada: 'Estimativa errada',
  bloqueio: 'Bloqueio', urgencia: 'Entrou urgência', outro: 'Outro',
};

// termos do plano e da estatística; os do painel vêm do dicionário editável
const glossarioFixo: [string, string][] = [
  ['Itens feitos (plano)', 'Itens planejados pela supervisão para a semana que foram marcados como feitos.'],
  ['Itens alterados', 'Itens do plano que foram adiados ou tiveram a data combinada mudada depois da confirmação.'],
  ['Continuidade no cronograma', 'Das entregas feitas, quantas saíram até a previsão ou o vencimento do card no painel.'],
  ['Desvio de entrega', 'Dias úteis entre a data combinada no plano e a entrega. Negativo significa entrega antecipada.'],
  ['Utilização da capacidade', 'Horas planejadas divididas pela capacidade semanal das pessoas com plano.'],
  ['n', 'Quantidade de semanas com o indicador registrado (uma foto por semana: a mais recente).'],
  ['Média e mediana', 'Valor médio da série e valor central quando os valores são ordenados.'],
  ['Desvio-padrão (DP)', 'Quanto os valores variam em torno da média (amostral). Faixa usual = média mais ou menos um DP.'],
  ['Tendência por semana', 'Inclinação da reta de mínimos quadrados: quanto o indicador sobe ou desce, em média, a cada semana.'],
];

let fontesProntas: Promise<void> | undefined;

async function base64(url: string): Promise<string>
{
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

// carrega as mesmas fontes da tela dentro do pdf
function prepararFontes(): Promise<void>
{
  fontesProntas ??= (async () =>
  {
    const [m4, m7, d6, d7, t4, t4i, t6] = await Promise.all([mono400, mono700, display600, display700, texto400, texto400i, texto600].map(base64));
    pdfMake.addVirtualFileSystem({
      'm4.woff': m4!, 'm7.woff': m7!, 'd6.woff': d6!, 'd7.woff': d7!, 't4.woff': t4!, 't4i.woff': t4i!, 't6.woff': t6!,
    });
    pdfMake.addFonts({
      Maquina: { normal: 'm4.woff', bold: 'm7.woff', italics: 'm4.woff', bolditalics: 'm7.woff' },
      Display: { normal: 'd6.woff', bold: 'd7.woff', italics: 'd6.woff', bolditalics: 'd7.woff' },
      Texto: { normal: 't4.woff', bold: 't6.woff', italics: 't4i.woff', bolditalics: 't6.woff' },
    });
  })().catch((e) =>
  {
    // se a fonte falhou (rede), a próxima tentativa carrega de novo em vez de ficar quebrada até recarregar
    fontesProntas = undefined;
    throw e;
  });
  return fontesProntas;
}

// tabela com cabeçalho escuro e linhas zebradas
const layoutOficial: CustomTableLayout = {
  hLineWidth: (i, node) => (i === 0 || i === node.table.body.length ? 0.8 : 0.4),
  vLineWidth: () => 0,
  hLineColor: (i, node) => (i === 0 || i === node.table.body.length ? cores.tinta : cores.grade),
  fillColor: (i) => (i === 0 ? cores.zebra : i % 2 === 0 ? cores.papel : null),
  paddingLeft: () => 4,
  paddingRight: () => 4,
  paddingTop: () => 4,
  paddingBottom: () => 4,
};

const layoutFicha: CustomTableLayout = {
  hLineWidth: () => 0.4,
  vLineWidth: () => 0.4,
  hLineColor: () => cores.grade,
  vLineColor: () => cores.grade,
  fillColor: (_i, _n, coluna) => (coluna === 0 ? cores.papel : null),
  paddingLeft: () => 7,
  paddingRight: () => 7,
  paddingTop: () => 5,
  paddingBottom: () => 5,
};

const pequeno = (texto: string | undefined, cor: string = cores.suave): Content => ({ text: texto ?? '', fontSize: 7.5, color: cor });
const marcador = (texto: string, cor: string): Content => ({ text: texto, font: 'Maquina', bold: true, fontSize: 8, color: cor });
const num = (n: number | undefined, sufixo = '') => (n === undefined ? '-' : `${n.toLocaleString('pt-BR')}${sufixo}`);
const direita = (texto: string, extra: Record<string, unknown> = {}): TableCell => ({ text: texto, alignment: 'right', ...extra });

// tira os '' dos stacks das células, que viram linhas em branco
const semVazios = (c: TableCell): TableCell => (c && typeof c === 'object' && 'stack' in c && Array.isArray(c.stack) ? ({ ...c, stack: c.stack.filter((x) => x !== '') } as TableCell) : c);

function sinal(d: number | undefined, sufixo = ''): string
{
  if (d === undefined) return '-';
  if (d === 0) return '=';
  return `${d > 0 ? '+' : ''}${(Math.round(d * 10) / 10).toLocaleString('pt-BR')}${sufixo}`;
}

function tendencia(d: number | undefined, melhorSeSobe: boolean): Tendencia
{
  if (d === undefined) return 'neutra';
  if (d === 0) return 'igual';
  return d > 0 === melhorSeSobe ? 'melhorou' : 'piorou';
}

export interface EntradaPdf
{
  dados: Dados;
  ctx: Contexto;
  notas: NotasRelatorio;
  resumo: string;
  modelo: Modelo;
  blocos: Bloco[];
}

export function numeroDoRelatorio(prefixo: string, modelo: Modelo, ctx: Contexto): string
{
  const inicio = ctx.atual.inicio;
  if (ctx.livre) return `${modelo.sigla}-${prefixo}-${inicio.replaceAll('-', '')}-${ctx.fim.replaceAll('-', '')}`;
  return `${modelo.sigla}-${prefixo}-${inicio.slice(0, 4)}-S${String(semanaDoAno(inicio)).padStart(2, '0')}`;
}

export function montarDocumento({ dados, ctx, notas, resumo, modelo, blocos }: EntradaPdf): TDocumentDefinitions
{
  const { atual, anterior, comp, livre } = ctx;
  const abnt = modelo.id === 'diretoria';
  // largura útil da folha: a margem ABNT é maior
  const LARGURA = abnt ? 453 : 515;
  const t: TotaisPainel = atual.foto?.totais ?? {};
  const ta: TotaisPainel = anterior?.foto?.totais ?? {};
  const revisoes = notas.revisoes ?? {};
  const cards = (atual.foto?.cards ?? [])
    .filter((c) => !revisoes[c.codigo]?.fora)
    .map((c) =>
    {
      const revisao = revisoes[c.codigo];
      if (!revisao) return c;
      return { ...c, ...(revisao.titulo !== undefined ? { titulo: revisao.titulo } : {}), ...(revisao.porque !== undefined ? { porque: revisao.porque } : {}) };
    });
  const porCodigo = new Map(cards.map((c) => [c.codigo, c]));
  const nomePessoa = (id?: string) => dados.pessoas.find((p) => p.id === id)?.nome ?? id ?? '-';
  const primeiroNome = (id?: string) => nomePessoa(id).split(' ')[0] ?? '';
  const frasesOcultas = new Set(notas.frasesOcultas ?? []);
  const semaforo = semaforoDoRelatorio(ctx, notas);
  const ident = { ...dados.identificacao, elaboradoPor: normalizarAutorPdf(dados.identificacao.elaboradoPor) };
  const tituloDoc = notas.capa?.titulo?.trim() || modelo.titulo;
  const linhaProjeto = notas.capa?.projeto?.trim() || `Projeto ${dados.prefixo}`;
  const numero = notas.capa?.numero?.trim() || numeroDoRelatorio(dados.prefixo, modelo, ctx);
  const emissao = formatarEmissao(notas.capa?.emissao);
  const periodo = `${dataMedia(atual.inicio)} a ${dataMedia(ctx.fim)}`;
  const linhaPeriodo = notas.capa?.periodo?.trim() || `${livre ? 'Período' : 'Semana'} de ${periodo}`;
  const dePeriodo = `${livre ? 'período' : 'semana'} de ${periodo}`;
  // rótulos de comparação: semana contra semana, ou foto do início contra foto do fim
  const rotuloAntes = livre ? `foto de ${dataCurta(anterior?.foto?.data)}` : `semana de ${dataCurta(anterior?.inicio)}`;
  const rotuloAgora = livre ? `foto de ${dataCurta(atual.foto?.data)}` : `semana de ${dataCurta(atual.inicio)}`;
  const kp = comp.planoAtual;
  const kpa = comp.planoAnterior;
  const conteudo: Content[] = [];
  const titulo = (s: SecaoPadrao) => (!livre && (s === 'execucao' || s === 'analise') ? `${nomesSecoes[s]} da semana` : nomesSecoes[s]);
  const fotosAte = dados.fotos.filter((f) => f.data <= ctx.fim);
  // série semanal do indicador dentro do relatório: no período, só as semanas dele; na semana, todo o histórico até ela
  const serieCompleta = (chave: keyof TotaisPainel) => serieSemanal(fotosAte, chave, segundaDaSemana(ctx.fim)).filter((x) => !livre || x.semana >= segundaDaSemana(atual.inicio));
  const serie = (chave: keyof TotaisPainel) => (livre ? serieCompleta(chave) : serieCompleta(chave).slice(-10));

  let nSecao = 0;
  let nSub = 0;
  let nTabela = 0;
  let nFigura = 0;
  let nAnexo = 0;

  const h1 = (texto: string): Content =>
  {
    nSecao++;
    nSub = 0;
    return {
      stack: [
        { text: `${nSecao}. ${texto}`, style: 'h1', tocItem: true, tocStyle: { bold: true, fontSize: 11, lineHeight: 1.1 }, tocNumberStyle: { bold: true, fontSize: 11, lineHeight: 1.1 }, tocMargin: [0, 3, 0, 0], headlineLevel: 1 },
        { canvas: [{ type: 'line', x1: 0, y1: 3, x2: LARGURA, y2: 3, lineWidth: 1.2, lineColor: cores.marca }] },
      ],
      margin: [0, 18, 0, 8],
    };
  };
  const ultimoTemQuebra = (): boolean =>
  {
    const ult = conteudo.at(-1);
    return !!ult && typeof ult === 'object' && 'pageBreak' in ult && (ult.pageBreak === 'after' || ult.pageBreak === 'before');
  };
  const anexo = (texto: string): Content =>
  {
    const letra = String.fromCharCode(65 + nAnexo++);
    const precisaQuebra = conteudo.length > 0 && !ultimoTemQuebra();
    return {
      stack: [
        { text: `Anexo ${letra}. ${texto}`, style: 'h1', tocItem: true, tocStyle: { bold: true, fontSize: 11, lineHeight: 1.1 }, tocNumberStyle: { bold: true, fontSize: 11, lineHeight: 1.1 }, tocMargin: [0, 3, 0, 0] },
        { canvas: [{ type: 'line', x1: 0, y1: 3, x2: LARGURA, y2: 3, lineWidth: 1.2, lineColor: cores.marca }] },
      ],
      margin: [0, 0, 0, 8],
      ...(precisaQuebra ? { pageBreak: 'before' as const } : {}),
    };
  };
  const h2 = (texto: string): Content =>
  {
    nSub++;
    return { text: `${nSecao}.${nSub} ${texto}`, style: 'h2', tocItem: true, tocMargin: [14, 0, 0, 0], headlineLevel: 2 };
  };
  const p = (texto: string): Content => ({ text: texto, style: 'p' });
  let pulsoImpresso = false;
  const textosPulso = (): TextosSemana =>
  {
    if (notas.pulso && !bloqueiosEmTextoCorrido(notas.pulso.bloqueios)) return notas.pulso;
    const projetoPdf = atual.foto?.pasta ?? dados.prefixo ?? 'DEV';
    return analisarSemana({
      dados,
      projeto: projetoPdf,
      segunda: atual.inicio,
      fotoAtual: atual.foto,
      fotoAnterior: anterior?.foto ?? fotoAnteriorDoProjeto(dados, atual.foto, projetoPdf),
      gov: dados.governancaSemanal?.[atual.inicio] ?? {},
      historico: consolidarMemoriaProjeto(dados, projetoPdf),
      hoje: /^\d{4}-\d{2}-\d{2}/.test(notas.capa?.emissao ?? '') ? notas.capa!.emissao!.slice(0, 10) : hoje(),
    }).textos;
  };
  // cada texto entra uma vez só no documento; linhas com "- " viram lista
  const jaEscritos = new Set<string>();
  const escreverTexto = (texto: string) =>
  {
    const limpo = arrumarNumeros(encurtarFechadas(texto.trim()));
    if (!limpo || jaEscritos.has(limpo)) return;
    jaEscritos.add(limpo);
    let lista: string[] = [];
    const fechar = () =>
    {
      if (lista.length) conteudo.push({ ul: lista, style: 'p' });
      lista = [];
    };
    for (const linha of limpo.split('\n').map((l) => l.trim()).filter(Boolean))
    {
      if (/^[-*]\s+/.test(linha)) lista.push(linha.replace(/^[-*]\s+/, ''));
      else
      {
        fechar();
        conteudo.push(p(linha));
      }
    }
    fechar();
  };
  const escreverPulso = () =>
  {
    if (pulsoImpresso) return;
    pulsoImpresso = true;
    const textos = textosPulso();
    const chance = textos.chance.startsWith(textos.resumo) ? textos.chance.slice(textos.resumo.length) : textos.chance;
    for (const texto of [limparTextoGestao(semListaImportada(notas.resumo)), textos.resumo, textos.oQueAndou, textos.bloqueios, chance]) escreverTexto(texto);
  };
  let explicouSituacao = false;
  const desenharPorque = () =>
  {
    if (explicouSituacao || (modelo.id === 'diretoria' && notas.incluir?.sintese === false)) return;
    const leitura = explicarSituacao(dados, ctx, notas);
    const linhas = leitura.texto.split('\n').map((x) => x.trim()).filter(Boolean);
    if (!linhas.length) return;
    explicouSituacao = true;
    conteudo.push(h2(leitura.nome ? `Por que está ${leitura.nome}` : 'Por que a situação está assim'));
    const bullets = linhas.every((l) => l.startsWith('- ')) ? linhas.map((l) => l.slice(2)) : undefined;
    if (bullets) conteudo.push({ ul: bullets, style: 'p', margin: [0, 0, 0, 6] });
    else for (const parte of linhas) conteudo.push(p(parte));
  };
  const fonte = (texto = 'painel do gestor'): Content => ({ text: `Fonte: ${texto}.`, fontSize: 7, color: cores.suave, italics: true, margin: [0, -4, 0, 10] });
  // headlineLevel faz o pageBreakBefore levar a legenda para a próxima página; dentro de um bloco unbreakable
  // isso gerava página em branco (e o print sumia). Figura é sempre unbreakable; tabela, só quando é curta.
  const legendaTabela = (texto: string, solta = true): Content => ({ text: `Tabela ${++nTabela} - ${texto}`, style: 'legenda', ...(solta ? { headlineLevel: 3 } : {}) });
  const legendaFigura = (texto: string): Content => ({ text: `Figura ${++nFigura} - ${texto}`, style: 'legenda' });

  function tabela(legenda: string, cabecalho: string[], linhas: TableCell[][], larguras: (number | string)[], origem?: string): Content
  {
    return {
      unbreakable: linhas.length <= 6,
      ...(abnt ? { lineHeight: 1.2 } : {}),
      stack: [
        legendaTabela(legenda, linhas.length > 6),
        {
          table: {
            headerRows: 1,
            keepWithHeaderRows: 1,
            dontBreakRows: true,
            widths: larguras,
            body: [cabecalho.map((h, i) => ({ text: h, style: 'th', alignment: i === 0 ? 'left' : 'center', noWrap: !abnt && typeof larguras[i] === 'number' })), ...linhas.map((l) => l.map(semVazios))],
          },
          layout: layoutOficial,
          margin: [0, 0, 0, 6],
        },
        fonte(origem),
      ],
    };
  }

  function figura(legenda: string, svg: string, largura: number, origem?: string): Content
  {
    return { stack: [legendaFigura(legenda), { svg, font: 'Texto', width: largura, alignment: 'center', margin: [0, 2, 0, 6] }, fonte(origem)], unbreakable: true };
  }

  const ficha = (largura: number, linhas: [string, string | TableCell][]): Content => ({
    table: {
      widths: [largura, '*'],
      body: linhas.map(([a, b]) => [{ text: a, bold: true, fontSize: 8.5 }, typeof b === 'string' ? { text: b, fontSize: 8.5 } : b]),
    },
    layout: layoutFicha,
  });
  const situacao: TableCell = notas.capa?.situacao?.trim()
    ? { text: notas.capa.situacao.trim(), bold: true, color: semaforo ? corSemaforo[semaforo] : cores.tinta }
    : semaforo
      ? { text: nomesSemaforo[semaforo], bold: true, color: corSemaforo[semaforo] }
      : { text: 'não definida', color: cores.suave };
  const comparadoCom = livre
    ? (anterior?.foto ? `foto do painel de ${dataMedia(anterior.foto.data)} (${anterior.foto.data < atual.inicio ? 'última antes do início' : 'primeira do período'})` : 'sem foto anterior ao período')
    : (anterior ? `semana de ${dataMedia(anterior.inicio)} a ${dataMedia(somarDias(anterior.inicio, 4))}` : 'sem semana anterior registrada');

  // capa
  if (modelo.id === 'diretoria')
  {
    conteudo.push(
      { text: linhaProjeto, fontSize: 10, bold: true, color: cores.suave, margin: [0, 32, 0, 8] },
      { text: tituloDoc, font: 'Display', fontSize: 26, bold: true, color: cores.tinta, margin: [0, 0, 0, 6] },
      { text: linhaPeriodo, fontSize: 12, color: cores.tinta, margin: [0, 0, 0, 28] },
      ficha(130, [
        ['Elaborado por', [ident.elaboradoPor, ident.cargo].filter(Boolean).join(' - ') || 'Supervisão'],
        ['Destinatário', ident.destinatario || 'Diretoria / Gestão'],
        ['Documento', { text: numero, font: 'Maquina' }],
        ['Situação geral', situacao],
        ['Emissão', emissao],
      ]),
      { text: '', pageBreak: 'after' },
    );
  }
  else if (modelo.capa === 'completa')
  {
    conteudo.push(
      { text: `${ident.area} (${dados.prefixo})`, fontSize: 11, bold: true, color: cores.suave, absolutePosition: { x: 50, y: 60 } },
      { text: tituloDoc, font: 'Display', fontSize: 28, bold: true, color: cores.tinta, absolutePosition: { x: 50, y: 84 } },
      { text: `${livre ? 'Período' : 'Semana'} de ${periodo}`, fontSize: 11, color: cores.tinta, absolutePosition: { x: 50, y: 148 } },
      { text: numero, font: 'Maquina', fontSize: 10, color: cores.suave, absolutePosition: { x: 50, y: 168 } },
      {
        absolutePosition: { x: 50, y: 300 },
        stack: [
          { text: 'IDENTIFICAÇÃO DO DOCUMENTO', font: 'Maquina', bold: true, fontSize: 9, color: cores.tinta, characterSpacing: 1, margin: [0, 0, 0, 6] },
          ficha(150, [
            ['Documento', { text: numero, font: 'Maquina', bold: true }],
            ['Modelo', modelo.nome],
            ['Área', `${ident.area} (${dados.prefixo})`],
            ['Período de referência', periodo],
            ['Foto do painel utilizada', atual.foto ? dataMedia(atual.foto.data) : `sem foto ${livre ? 'no período' : 'nesta semana'}`],
            ['Comparado com', comparadoCom],
            ['Elaborado por', [ident.elaboradoPor, ident.cargo].filter(Boolean).join(' - ') || '-'],
            ['Destinatário', ident.destinatario || '-'],
            ['Data de emissão', emissao],
            ['Classificação', 'Uso interno'],
            ['Situação geral', situacao],
          ]),
        ],
      },
      { text: '', pageBreak: 'after' },
    );
  }
  else
  {
    // capa curta: faixa no topo da primeira página e ficha resumida
    conteudo.push(
      {
        columns: [
          {
            width: '*',
            margin: [0, 0, 8, 0],
            stack: [
              { text: `${ident.area} (${dados.prefixo})`, fontSize: 8.5, color: cores.suave },
              { text: tituloDoc, font: 'Display', fontSize: 16, bold: true, color: cores.tinta, margin: [0, 1, 0, 0] },
            ],
          },
          {
            width: 'auto',
            alignment: 'right',
            stack: [
              { text: numero, font: 'Maquina', fontSize: 8, color: cores.suave, alignment: 'right' },
              { text: periodo, fontSize: 8.5, color: cores.tinta, alignment: 'right', margin: [0, 2, 0, 0] },
            ],
          },
        ],
        margin: [0, 0, 0, 6],
      },
      { canvas: [{ type: 'line', x1: 0, y1: 2, x2: LARGURA, y2: 2, lineWidth: 0.6, lineColor: cores.grade }], margin: [0, 0, 0, 8] },
      {
        margin: [0, 8, 0, 6],
        columns: [
          ficha(80, [['Elaborado por', [ident.elaboradoPor, ident.cargo].filter(Boolean).join(' - ') || '-'], ['Destinatário', ident.destinatario || '-']]),
          ficha(80, [['Emissão', emissao], ['Situação geral', situacao]]),
        ],
        columnGap: 10,
      },
    );
  }

  if (modelo.sumario)
  {
    conteudo.push({
      toc: {
        title: { text: 'SUMÁRIO', style: 'h1', margin: [0, 0, 0, 14] },
        textStyle: { fontSize: 9, lineHeight: 1.1 },
        numberStyle: { fontSize: 9, lineHeight: 1.1 },
      },
    });
    conteudo.push({ text: '', pageBreak: 'after' });
  }

  const frases = ctx.frases.filter((f) => !frasesOcultas.has(f.texto));
  const vs = (d: number | undefined, sobe: boolean, suf = ''): TableCell => direita(sinal(d, suf), { font: 'Maquina', bold: true, color: corTendencia[tendencia(d, sobe)] });
  const dif = (a?: number, b?: number) => (a !== undefined && b !== undefined ? b - a : undefined);
  const porChave = new Map(comp.totais.map((l) => [l.chave, l]));

  // linha anterior x atual de um indicador do painel; usada no comparativo e no bloco de tabela
  function linhaIndicador(chave: keyof TotaisPainel): TableCell[] | undefined
  {
    const l = porChave.get(chave);
    if (!l || l.atual === undefined) return undefined;
    const ehPct = chave.endsWith('Pct');
    const varPct = !ehPct && l.diferenca !== undefined && l.anterior ? (l.diferenca / l.anterior) * 100 : undefined;
    return [
      nomesTotais[chave],
      direita(num(l.anterior, ehPct ? '%' : ''), { color: cores.suave }),
      direita(num(l.atual, ehPct ? '%' : ''), { bold: true }),
      direita(sinal(l.diferenca, ehPct ? ' pp' : ''), { font: 'Maquina', bold: true, color: corTendencia[l.tendencia] }),
      direita(varPct === undefined ? '-' : sinal(varPct, '%'), { font: 'Maquina', color: corTendencia[l.tendencia] }),
    ];
  }
  const tabelaIndicadores = (legenda: string, chaves: (keyof TotaisPainel)[]): Content | undefined =>
  {
    const linhas = chaves.map(linhaIndicador).filter((l): l is TableCell[] => !!l);
    return linhas.length ? tabela(legenda, ['Indicador', 'Anterior', 'Atual', 'Variação', 'Var. %'], linhas, ['*', 62, 62, 62, 55]) : undefined;
  };
  const graficoIndicador = (chave: keyof TotaisPainel, legenda: string, comMeta: boolean, altura = 170): Content | undefined =>
  {
    const s = serie(chave);
    if (s.length < 2) return undefined;
    const ehPct = chave.endsWith('Pct');
    return figura(legenda, svgLinha(s.map((x) => ({ rotulo: dataCurta(x.semana), valor: x.valor })), {
      largura: LARGURA, altura, fonte: 'Texto', ...(comMeta && ctx.meta !== undefined ? { meta: ctx.meta } : {}), ...(ehPct ? { sufixo: '%' } : { cor: cores.tinta }),
    }), LARGURA);
  };

  // prazo que vale para a tarefa: o vencimento do painel ou, na falta dele, a previsão de resolução lida no print
  const prazoDe = (c: CardSnapshot) => c.vencimento ?? c.previsao;
  const donoDoCard = (c: CardSnapshot) => c.responsavelEtapaAtual ?? c.responsaveis[0];
  const aberto = (c: CardSnapshot) => c.situacao !== 'concluido' && c.statusCard !== 'Resolvido';
  const etapasDoCard = (c: CardSnapshot) =>
  {
    const total = c.etapas?.length ?? c.etapasTotal;
    return total ? `${c.etapasConcluidas ?? 0}/${total}` : '-';
  };

  const kpis = (itens: { rotulo: string; valor: string; detalhe: string; cor?: string }[]): Content => ({
    unbreakable: true,
    margin: [0, 2, 0, 10],
    ...(abnt ? { lineHeight: 1.2 } : {}),
    stack: [{ table: {
      widths: itens.map(() => '*'),
      body: [itens.map((item) => ({
        stack: [
          { text: item.rotulo, fontSize: 7, color: cores.suave },
          { text: item.valor, font: 'Maquina', fontSize: 13, bold: true, color: item.cor ?? cores.tinta, margin: [0, 3, 0, 2] },
          { text: item.detalhe, fontSize: 7, color: cores.suave },
        ],
        margin: [6, 6, 6, 6],
      }))],
    },
    layout: {
      hLineWidth: () => 0.4,
      vLineWidth: () => 0.4,
      hLineColor: () => cores.grade,
      vLineColor: () => cores.grade,
      fillColor: () => cores.papel,
    } }],
  });

  const desenhar: Record<SecaoPadrao, () => void> = {
  prazos: () =>
  {
    const abertos = cards.filter((c) => !!prazoDe(c) && aberto(c));
    conteudo.push(h1(titulo('prazos')));
    if (!abertos.length)
    {
      conteudo.push(p('Nenhuma tarefa aberta com prazo lido no painel neste período.'));
      return;
    }
    const grupos: { nome: string; itens: CardSnapshot[]; cor: string }[] = [
      { nome: 'Já passou do prazo', itens: abertos.filter((c) => prazoDe(c)! < atual.inicio), cor: cores.vermelho },
      { nome: `Vence neste período (${periodo})`, itens: abertos.filter((c) => prazoDe(c)! >= atual.inicio && prazoDe(c)! <= ctx.fim), cor: cores.amarelo },
      { nome: 'Vence depois', itens: abertos.filter((c) => prazoDe(c)! > ctx.fim), cor: cores.suave },
    ];
    conteudo.push(p(grupos.map((g) => `${g.nome.replace(/ \(.*\)/, '')}: ${g.itens.length}`).join(' · ') + '.'));
    for (const g of grupos.filter((x) => x.itens.length))
    {
      conteudo.push(h2(g.nome));
      const linhas = [...g.itens].sort((a, b) => prazoDe(a)!.localeCompare(prazoDe(b)!)).map((c) => [
        { text: c.codigo, font: 'Maquina', bold: true },
        { stack: [c.assunto || c.titulo || '-', pequeno([c.statusCard, c.etapaAtual].filter(Boolean).join(' - '))] },
        primeiroNome(donoDoCard(c)),
        direita(dataCurta(prazoDe(c)), { font: 'Maquina', color: g.cor, bold: true }),
        direita(etapasDoCard(c)),
      ]);
      conteudo.push(tabela(`${g.nome}, da data mais próxima para a mais distante`, ['Card', 'Assunto', 'Pessoa', 'Prazo', 'Etapas'], linhas, [58, '*', 70, 58, 44], 'prints do painel'));
    }
  },
  tarefas: () =>
  {
    const ordem = dados.ordemTarefas ?? 'prioridade_maior';
    const comDono = cards.filter((c) => !!donoDoCard(c) && aberto(c));
    const concluidas = cards.filter((c) => !!donoDoCard(c) && !aberto(c)).length;
    conteudo.push(h1(titulo('tarefas')));
    if (!comDono.length)
    {
      conteudo.push(p('Nenhuma tarefa aberta com responsável nos prints deste período.'));
      return;
    }
    conteudo.push(p(`As tarefas abertas de cada pessoa na ordem escolhida no painel: ${nomesOrdemTarefas[ordem]}.${concluidas ? ` Outras ${concluidas} já estão concluídas e saem desta lista.` : ''}`));
    const porPessoa = new Map<string, CardSnapshot[]>();
    for (const c of comDono) porPessoa.set(donoDoCard(c)!, [...(porPessoa.get(donoDoCard(c)!) ?? []), c]);
    for (const [pessoaId, lista] of [...porPessoa].sort((a, b) => nomePessoa(a[0]).localeCompare(nomePessoa(b[0]))))
    {
      const horas = lista.reduce((s, c) => s + (c.horasEstimadas ?? 0), 0);
      conteudo.push(h2(`${nomePessoa(pessoaId)} (${lista.length} ${lista.length === 1 ? 'tarefa' : 'tarefas'}${horas ? `, ~${Math.round(horas)}h` : ''})`));
      const linhas = ordenarCardsResumidos(lista, ordem).map((c) => [
        { text: c.codigo, font: 'Maquina', bold: true },
        { stack: [c.assunto || c.titulo || '-', pequeno([c.prioridadeCard, c.statusCard].filter(Boolean).join(' - '))] },
        { stack: [c.etapaAtual ?? '-', pequeno(etapasDoCard(c) === '-' ? 'sem etapas lidas' : `${etapasDoCard(c)} etapas feitas`)] },
        direita(dataCurta(prazoDe(c)) || '-', { font: 'Maquina' }),
        direita(c.horasEstimadas ? `${c.horasEstimadas}h` : '-'),
      ]);
      conteudo.push(tabela(`Tarefas de ${nomePessoa(pessoaId)} no painel`, ['Card', 'Assunto', 'Etapa atual', 'Prazo', 'Tempo'], linhas, [58, '*', 130, 56, 40], 'prints do painel'));
    }
  },
  extrato: () =>
  {
    const gov = dados.governancaSemanal?.[atual.inicio] ?? {};
    const mes = Number(ctx.fim.slice(5, 7));
    const metaPrazo = mes === 11 ? 75 : mes === 12 ? 80 : 85;
    const prazo = prazoDaFoto(atual.foto).pct;
    const qualidade = t.qualidadePct ?? t.eficienciaQualidade ?? gov.qualidadeManualPct;
    conteudo.push(h1(titulo('extrato')));
    conteudo.push(p(`Para a reunião de segunda: o que entra na semana, quem fica com o quê, as prioridades e os riscos de prazo. Meta do mês: entregas no prazo de pelo menos ${metaPrazo}% (atual: ${prazo !== undefined ? `${prazo}%` : 'sem leitura'}) e qualidade de pelo menos 95% (atual: ${qualidade !== undefined ? `${qualidade}%` : 'sem leitura'}).`));
    const itens = (atual.plano?.pessoas ?? []).flatMap((pp) => pp.itens.map((i) => ({ pp, i })));
    if (itens.length)
    {
      let est = 0;
      let real = 0;
      conteudo.push(h2('Quem fica com o quê'));
      conteudo.push(tabela('Plano da semana com estimado x realizado e etapas', ['Pessoa', 'Card e o que', 'Até', 'Est. / real', 'Etapas', 'Situação'], itens.map(({ pp, i }) =>
      {
        const etapas = etapasDoItem(dados, atual.inicio, i);
        const horasReais = i.horasRealizadas ?? gov.horasReaisPorItem?.[i.id];
        est += i.horasEstimadas ?? 0;
        real += horasReais ?? 0;
        return [
          { text: primeiroNome(pp.pessoaId), bold: true },
          { stack: [{ text: i.cardCodigo ?? 'sem card', bold: true, font: 'Maquina' }, i.descricao, i.objetivo ? pequeno(`para quê: ${i.objetivo}`) : ''] },
          { text: dataCurta(i.ate), font: 'Maquina' },
          direita(`${i.horasEstimadas ?? '-'} h / ${horasReais ?? '-'} h`),
          { text: etapas.length ? `${etapas.filter((e) => e.feita).length}/${etapas.length}: ${etapas.map((e) => `${e.texto}${e.horasEstimadas !== undefined || e.horasReais !== undefined ? ` (${e.horasEstimadas ?? '-'}/${e.horasReais ?? '-'} h)` : ''}`).join(', ')}` : '-', fontSize: 8 },
          marcador(nomesStatus[i.status], corStatus(i.status)),
        ];
      }), [56, '*', 40, 56, 110, 50], 'plano da supervisão'));
      if (est) conteudo.push(p(`Estimado x realizado: ${est} h estimadas e ${real} h realizadas (${Math.round((real / est) * 100)}% do estimado).`));
    }
    const avisos48 = Object.entries(gov.sinalizado48hPorItem ?? {});
    if (ctx.alertas.length || avisos48.length)
    {
      conteudo.push(h2('Riscos de prazo'));
      if (ctx.alertas.length) conteudo.push({ ul: ctx.alertas.map((a) => (a.texto.startsWith(nomePessoa(a.pessoaId)) ? a.texto : `${primeiroNome(a.pessoaId)}: ${a.texto}`)), style: 'p' });
      if (avisos48.length)
      {
        const itemDe = (id: string) => itens.find((x) => x.i.id === id)?.i;
        conteudo.push(p(`Avisos de risco dados com antecedência (meta: pelo menos 48 h antes do prazo): ${avisos48.map(([id, quando]) => `${itemDe(id)?.cardCodigo ?? 'item'} em ${dataCurta(quando.slice(0, 10))}`).join('; ')}.`));
      }
    }
    const historicoFila = historicoDasSemanas(dados, atual.inicio);
    if (historicoFila.some((h) => h.entradas !== undefined || h.saidas !== undefined || h.backlog !== undefined))
    {
      conteudo.push(h2('Semana a semana'));
      conteudo.push(tabela('Entradas, saídas, backlog, prazo e qualidade das últimas semanas', ['Semana', 'Entradas', 'Saídas', 'Saldo', 'Backlog', 'Prazo (meta)', 'Qualidade'], historicoFila.map((h) => [
        { text: dataCurta(h.semana), font: 'Maquina', bold: h.semana === atual.inicio },
        direita(h.entradas !== undefined ? String(h.entradas) : '-'),
        direita(h.saidas !== undefined ? String(h.saidas) : '-'),
        direita(h.saldo !== undefined ? `${h.saldo > 0 ? '+' : ''}${h.saldo}` : '-', { color: h.saidasOk === false ? cores.vermelho : h.saidasOk ? cores.verde : cores.tinta }),
        direita(h.backlog !== undefined ? String(h.backlog) : '-', { color: h.cresceu2Seguidas ? cores.vermelho : cores.tinta }),
        direita(`${h.prazoPct !== undefined ? `${h.prazoPct}%` : '-'} (${metaDoMes(h.semana)}%)`, { color: h.prazoPct !== undefined && h.prazoPct < metaDoMes(h.semana) ? cores.vermelho : cores.tinta }),
        direita(h.qualidadePct !== undefined ? `${h.qualidadePct}%` : '-', { color: h.qualidadePct !== undefined && h.qualidadePct < 95 ? cores.vermelho : cores.tinta }),
      ]), [52, 50, 46, 44, 50, '*', 58], 'diário do painel e governança da semana'));
      const comFila = historicoFila.filter((h) => h.saidasOk !== undefined);
      if (comFila.length) conteudo.push(pequeno(`Saídas maiores ou iguais às entradas em ${comFila.filter((h) => h.saidasOk).length} de ${comFila.length} semanas. ${historicoFila.at(-1)?.cresceu2Seguidas ? 'O backlog cresceu 2 semanas seguidas.' : 'O backlog não cresceu 2 semanas seguidas.'}`));
    }
    if (gov.entradasSemana !== undefined || gov.saidasSemana !== undefined || gov.backlogFimSemana !== undefined)
    {
      conteudo.push(h2('Fila e backlog'));
      conteudo.push(p(`Entradas: ${gov.entradasSemana ?? '-'}. Saídas: ${gov.saidasSemana ?? '-'}${gov.entradasSemana !== undefined && gov.saidasSemana !== undefined ? (gov.saidasSemana >= gov.entradasSemana ? ' (saídas maiores ou iguais às entradas)' : ' (entrou mais do que saiu)') : ''}. Backlog no fim da semana: ${gov.backlogFimSemana ?? '-'}.`));
    }
    const prints = dados.registros
      .filter((r) => r.data >= atual.inicio && r.data <= ctx.fim)
      .flatMap((r) => r.capturas.filter((c) => c.pessoaId && (c.oQueVaiFazer || c.porque)));
    if (prints.length)
    {
      conteudo.push(h2('O que cada pessoa vai fazer e por quê'));
      conteudo.push(tabela('Prints da semana por pessoa', ['Pessoa', 'O que vai fazer', 'Por quê'], prints.map((c) => [{ text: nomePessoa(c.pessoaId), bold: true }, c.oQueVaiFazer ?? '-', c.porque ?? '-']), [90, '*', '*'], 'diário do painel'));
    }
    conteudo.push(pequeno(`Extrato apresentado na segunda: ${gov.extratoSegundaApresentado ? 'sim' : 'ainda não'}${gov.revisaoSextaFeita ? '. Plano revisado na sexta anterior.' : '.'}`));
  },
  extratoSegunda: () =>
  {
    const painel = painelExecutivo(dados, ctx, notas.qualidadePct, notas.revisoes);
    conteudo.push(h1(titulo('extratoSegunda')));
    escreverPulso();
    desenharPorque();
    conteudo.push(kpis([
      { rotulo: 'Demandas da semana', valor: String(painel.demandas), detalhe: 'Abertas na leitura atual' },
      { rotulo: 'Carga estimada', valor: painel.capacidade ? `${painel.horas}h / ${painel.capacidade}h` : `${painel.horas}h`, detalhe: 'Horas estimadas contra a capacidade', cor: painel.capacidade && painel.horas > painel.capacidade ? cores.vermelho : cores.tinta },
      { rotulo: 'Em risco, 48h', valor: String(painel.riscos.length), detalhe: 'Prazo curto, prioridade alta ou sobrecarga', cor: painel.riscos.length ? cores.amarelo : cores.verde },
      { rotulo: 'Backlog', valor: painel.entradas !== undefined || painel.saidas !== undefined ? `${painel.entradas ?? '-'} / ${painel.saidas ?? '-'}` : '-', detalhe: painel.cresceu2 ? 'Cresceu 2 semanas seguidas' : 'Entradas / saídas', cor: painel.cresceu2 ? cores.vermelho : cores.tinta },
    ]));
    conteudo.push(h2('Quem fica com o quê'));
    if (!painel.grupos.length) conteudo.push(p('Nenhuma demanda aberta nesta leitura.'));
    for (const grupo of painel.grupos)
    {
      conteudo.push(h2(grupo.nome));
      conteudo.push(tabela(`O que ${grupo.nome} vai fazer`, ['Demanda', 'Prioridade', 'Prazo e estimativa', 'Por quê vamos fazer', 'Etapas e ações'], grupo.linhas.map((linha) => [
        { stack: [{ text: linha.id, font: 'Maquina', bold: true, fontSize: 8 }, { text: linha.titulo, fontSize: 8 }] },
        { text: linha.prioridade, fontSize: 8 },
        { stack: [{ text: linha.prazo, font: 'Maquina', fontSize: 8 }, pequeno(linha.horas)] },
        { text: linha.porque, fontSize: 8 },
        { text: linha.etapas, fontSize: 8 },
      ]), [110, 52, 62, '*', 110], 'plano da semana'));
    }
    conteudo.push(h2('Riscos com 48h de antecedência'));
    if (!painel.riscos.length) conteudo.push(p('Nenhum card crítico, com prazo em 48h ou com responsável sobrecarregado.'));
    else conteudo.push(tabela('O que pede destrave ainda nesta semana', ['ID', 'Por quê', 'Ação sugerida'], painel.riscos.map((risco) => [
      { text: risco.codigo, font: 'Maquina', bold: true },
      risco.motivo,
      risco.acao,
    ]), [58, '*', 160], 'leitura do período'));
  },
  fechamentoSexta: () =>
  {
    const painel = painelExecutivo(dados, ctx, notas.qualidadePct, notas.revisoes);
    const prazoCor = painel.prazo === undefined ? cores.tinta : painel.prazo >= painel.meta ? cores.verde : cores.vermelho;
    const qualidadeCor = painel.qualidade === undefined ? cores.tinta : painel.qualidade >= 95 ? cores.verde : cores.vermelho;
    const filaCor = painel.saidas !== undefined && painel.entradas !== undefined && painel.saidas < painel.entradas ? cores.vermelho : cores.verde;
    conteudo.push(h1(titulo('fechamentoSexta')));
    escreverPulso();
    desenharPorque();
    conteudo.push(kpis([
      { rotulo: 'Entregas no prazo', valor: painel.prazo !== undefined ? `${painel.prazo}%` : '-', detalhe: `Meta do mês: ${painel.meta}%`, cor: prazoCor },
      { rotulo: 'Qualidade', valor: painel.qualidade !== undefined ? `${painel.qualidade}%` : '-', detalhe: 'Meta: 95%. Sem retrabalho, ou o valor ajustado.', cor: qualidadeCor },
      { rotulo: 'Saídas e entradas', valor: painel.saidas !== undefined || painel.entradas !== undefined ? `${painel.saidas ?? '-'} / ${painel.entradas ?? '-'}` : '-', detalhe: 'Saídas precisam cobrir as entradas', cor: filaCor },
      { rotulo: 'Concluídas', valor: String(painel.comparativo.filter((linha) => linha.realizado === 'Concluído').length), detalhe: `${painel.comparativo.filter((linha) => linha.realizado !== 'Concluído').length} ainda abertas` },
    ]));
    conteudo.push(h2('Estimado e realizado'));
    if (!painel.comparativo.length) conteudo.push(p('Nenhuma demanda lida neste período.'));
    else conteudo.push(tabela('Estimado na segunda e realizado até sexta', ['Demanda', 'Responsável', 'Estimado', 'Realizado', 'Desvio'], painel.comparativo.map((linha) => [
      { stack: [{ text: linha.id, font: 'Maquina', bold: true, fontSize: 8 }, { text: linha.titulo, fontSize: 8 }] },
      { text: linha.responsavel, fontSize: 8 },
      { text: linha.estimado, fontSize: 8 },
      { text: linha.realizado, fontSize: 8, color: linha.realizado.startsWith('Concluído') ? cores.verde : linha.realizado.startsWith('Parado') ? cores.vermelho : cores.tinta },
      { text: linha.desvio, fontSize: 8 },
    ]), [100, 70, '*', 90, 80], 'extrato de segunda e leitura de sexta'));
  },
  diretoria: () =>
  {
    const painel = painelExecutivo(dados, ctx, notas.qualidadePct, notas.revisoes);
    const fila = historicoDasSemanas(dados, atual.inicio);
    const corte = /^\d{4}-\d{2}-\d{2}/.test(notas.capa?.emissao ?? '') ? notas.capa!.emissao!.slice(0, 10) : hoje();
    const auditoria = auditarFila(cards, anterior?.foto ? (anterior.foto.cards ?? []) : undefined, corte, dados.pessoas);
    const tx = (texto: string) => texto.replace(/[—–]/g, ':').replace(/[ \t]{2,}/g, ' ').trim();
    const paragrafos = (texto?: string) => tx(texto ?? '').split(/\n+/).map((linha) => linha.trim()).filter(Boolean);
    const casa = (valor: number) => valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
    const nomeCard = (codigo: string) =>
    {
      const card = porCodigo.get(codigo);
      const titulo = tx((card?.assunto || card?.titulo || '').trim());
      return titulo ? `${codigo}: ${titulo}` : codigo;
    };
    const branco = { text: '', fontSize: 8 };
    const sintese = tx(notas.redacao?.contexto || notas.visao || semListaImportada(notas.resumo));
    const abertura = paragrafos(notas.abertura);
    const citadas = notas.citadas ?? [];
    if (sintese || abertura.length || notas.metaAprovada?.trim() || citadas.length)
    {
      conteudo.push(h1('Abertura e síntese'));
      escreverTexto(sintese);
      for (const linha of abertura) conteudo.push(p(linha));
      if (citadas.length)
      {
        conteudo.push(tabela('Demandas citadas na visão da semana', ['Código', 'Título', 'Por quê'], citadas.map((codigo) =>
        {
          const card = porCodigo.get(codigo);
          const nota = dados.anotacoesDemandas?.[codigo];
          const revisao = notas.revisoes?.[codigo];
          const titulo = tx(revisao?.titulo?.trim() || card?.titulo || card?.assunto || 'Sem título');
          const porque = tx(revisao?.porque?.trim() || card?.porque?.trim() || card?.descricaoCompleta?.trim() || nota?.porque?.trim() || '');
          return [
            { text: codigo, font: 'Maquina', bold: true, fontSize: 8 },
            { text: titulo, fontSize: 8 },
            porque ? { text: porque, fontSize: 8 } : branco,
          ];
        }), [90, '*', '*'], 'visão da semana'));
      }
      if (notas.metaAprovada?.trim())
      {
        const frase = tx(notas.metaAprovada).replace(/[.。]+$/, '');
        const valor = typeof notas.metaValor === 'number' && Number.isFinite(notas.metaValor)
          ? ` Resultado medido nas duas fotos: ${notas.metaValor.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}.`
          : '';
        conteudo.push(p(`Meta aprovada: ${frase}.${valor}`));
      }
    }
    const tema = notas.temaTecnico?.trim() ?? '';
    if (tema)
    {
      conteudo.push(h1('Tema técnico'));
      for (const linha of paragrafos(tema)) conteudo.push(p(linha));
      if (temaCitaNumero(tema, auditoria))
      {
        conteudo.push(figura(`Fila bruta ${casa(auditoria.filaBruta)} e fila real ${casa(auditoria.filaReal)}`, svgBarrasEmpilhadas([
          { rotulo: 'Fila bruta', partes: [{ valor: auditoria.filaBruta, cor: cores.marcaClara }] },
          { rotulo: 'Fila real', partes: [{ valor: auditoria.filaReal, cor: cores.marca }] },
        ], { largura: 450, fonte: 'Texto' }), 450, 'auditoria da fila'));
        conteudo.push(p('Como ler este painel: a fila real desconta o par repetido. O tema entra neste gráfico porque cita um número já auditado.'));
      }
    }
    const comFila = notas.incluir?.fila ?? true;
    const comDemandas = notas.incluir?.demandas ?? true;
    const comCapacidade = notas.incluir?.capacidade ?? true;
    const comGraficos = notas.incluir?.graficos ?? true;
    const comCategorias = notas.incluir?.categorias ?? true;
    const comMovimentacoes = notas.incluir?.movimentacoes ?? true;
    const cardsAnteriores = anterior?.foto?.cards ?? fotoAnteriorDoProjeto(dados, atual.foto, atual.foto?.pasta ?? dados.prefixo)?.cards;
    const analiseCategorias = analisarSemanaPorCategoria(cards, cardsAnteriores, dados.pessoas);
    if (comFila || (comDemandas && auditoria.compromissos.length)) conteudo.push(h1('Fila e prazos'));
    if (comFila)
    {
      for (const frase of frasesDaAuditoria(auditoria)) conteudo.push(p(tx(frase)));
      if (notas.redacao?.fila?.trim()) conteudo.push(p(tx(notas.redacao.fila)));
    }
    const govSemana = dados.governancaSemanal?.[atual.inicio] ?? {};
    const abertasSemanaPdf = cards.filter((c) => !estaConcluido(c));
    const excedenteSemanaPdf = analisarExcedente(abertasSemanaPdf, govSemana.extrato, dados.pessoas);
    const excedentesImpactoPdf = montarExcedentesImpacto(abertasSemanaPdf, govSemana, dados.pessoas, excedenteSemanaPdf.codigosExcedente);
    const cadeiasDepPdf = montarCadeiasDependencia(cards, govSemana, dados.pessoas, corte);
    const quadroPessoasPdf = montarQuadroPessoas(cards, govSemana, dados.pessoas, corte, excedenteSemanaPdf.codigosExcedente);
    if (comDemandas && auditoria.compromissos.length)
    {
      const traco = { text: '-', fontSize: 7.5, color: cores.suave, alignment: 'center' as const };
      const diasEntre = (isoA: string, isoB: string) => Math.round((new Date(`${isoB}T12:00:00Z`).getTime() - new Date(`${isoA}T12:00:00Z`).getTime()) / 86400000);
      const causaDeItem = (item: (typeof auditoria.compromissos)[number], atrasoCalc: number): string =>
      {
        const prioritario = resolverMotivoAtraso(item.codigo, { cards, gov: govSemana, pessoas: dados.pessoas });
        if (prioritario) return prioritario;
        if (item.causa) return ROTULO_CAUSA[item.causa];
        const card = porCodigo.get(item.codigo);
        if (card && classificarDemanda(card) === 'suporte') return 'Demanda de suporte';
        if (atrasoCalc > 0 || card?.situacao === 'atrasado' || card?.ritmoPainel === 'atrasado') return 'Acima do prazo previsto';
        if (card?.etapaAtualStatus === 'parada_na_fila' || /parad|bloquead|aguard/i.test(card?.statusCard ?? '')) return 'Parada na fila';
        return '';
      };
      conteudo.push(tabela('Compromissos com prazo ou dependência', ['Demanda', 'Responsável', 'Prazo', 'Situação', 'O que segura'], auditoria.compromissos.map((item) =>
      {
        const card = porCodigo.get(item.codigo);
        const inicioIso = (card?.inicio || card?.abertura || '').slice(0, 10);
        const prazoIso = (govSemana.prazoAssumido?.[item.codigo] ?? card?.vencimento ?? card?.previsao ?? item.prazo ?? '').slice(0, 10);
        const atrasoCalc = item.atrasoDias ?? (prazoIso && !(card && estaConcluido(card)) ? Math.max(0, diasEntre(prazoIso, corte)) : 0);
        const causa = causaDeItem(item, atrasoCalc);
        const dep = dependenciaExplicita(item.codigo, cards, govSemana) || item.dependencia?.trim() || '';
        const segura = [dep && !/^Travada por/.test(causa) ? `${dep.charAt(0).toUpperCase()}${dep.slice(1)}` : '', causa === 'Acima do prazo previsto' ? '' : causa].filter(Boolean);
        let sit = 'Sem prazo';
        if (card && estaConcluido(card)) sit = 'Concluída';
        else if (atrasoCalc > 0) sit = `Atrasada (${atrasoCalc} ${atrasoCalc === 1 ? 'dia' : 'dias'})`;
        else if (prazoIso)
        {
          const faltam = diasEntre(corte, prazoIso);
          if (faltam === 0) sit = 'Em risco (vence hoje)';
          else if (faltam === 1) sit = 'Em risco (vence amanhã)';
          else sit = 'No prazo';
        }
        else if (card?.situacao === 'atrasado' || card?.ritmoPainel === 'atrasado') sit = 'Atrasada';
        else if (card?.ritmoPainel === 'em_risco') sit = 'Em risco';
        const corSitLinha = sit.startsWith('Atrasada')
          ? cores.vermelho
          : sit.startsWith('Em risco')
            ? cores.amarelo
            : sit === 'Concluída'
              ? cores.verde
              : cores.tinta;
        return [
          { stack: [{ text: item.codigo, font: 'Maquina', bold: true, fontSize: 8 }, ...(item.titulo ? [{ text: tx(item.titulo), fontSize: 9 }] : [])] },
          { text: item.dono.split(' ')[0] || 'Sem dono', fontSize: 8.5 },
          prazoIso || inicioIso
            ? { stack: [{ text: prazoIso ? dataCurta(prazoIso) : '-', fontSize: 8.5, bold: true }, ...(inicioIso ? [{ text: `início ${dataCurta(inicioIso)}`, fontSize: 7.5, color: cores.suave }] : [])], alignment: 'center' as const }
            : traco,
          { text: sit, fontSize: 8.5, bold: sit.startsWith('Atrasada') || sit.startsWith('Em risco'), color: corSitLinha, alignment: 'center' as const },
          segura.length ? { stack: segura.map((texto) => ({ text: tx(texto), fontSize: 8.5 })) } : traco,
        ];
      }), ['*', 50, 46, 60, 84], 'descrição da demanda e governança da semana'));
    }
    if (excedentesImpactoPdf.length)
    {
      conteudo.push(h1('Excedentes e Impacto no Plano'));
      conteudo.push(tabela(
        'Demandas excedentes pós-congelamento e impacto nas entregas da semana',
        ['Card', 'Excedente', 'Resp.', 'Horas', 'Por que entrou', 'O que atrasou'],
        excedentesImpactoPdf.map((item) => [
          { text: item.codigo, font: 'Maquina', bold: true, fontSize: 7.5 },
          { text: tx(item.titulo), fontSize: 7.5 },
          { text: item.responsavel.split(' ')[0] ?? item.responsavel, fontSize: 7.5 },
          direita(item.horas ? `${casa(item.horas)}h` : '—', { font: 'Maquina', fontSize: 7.5 }),
          { text: tx(item.motivo || 'Não informado'), fontSize: 7.5 },
          { text: tx(item.resumoImpacto), fontSize: 7.5 },
        ]),
        [46, '*', 50, 34, 88, 92],
        'governança semanal e extrato congelado',
      ));
    }
    if (cadeiasDepPdf.length)
    {
      const svgDep = svgMapaDependencias(cadeiasDepPdf, 450);
      if (svgDep)
      {
        conteudo.push(h1('Mapa de Dependências'));
        conteudo.push(figura('Cadeias de dependência ativas na semana', svgDep, 450, 'dependências registradas e status das tarefas'));
      }
    }
    if (quadroPessoasPdf.length)
    {
      const resumirAtrasos = (texto: string) =>
      {
        const partes = texto.split(' · ');
        return partes.length > 3 ? `${partes.slice(0, 3).join(' · ')} e mais ${partes.length - 3}` : texto;
      };
      conteudo.push(h1('Números por pessoa'));
      conteudo.push(tabela(
        'Quadro individual de entregas, excedentes, atrasos e ocupação na semana',
        ['Pessoa', 'Planejado', 'Excedente', 'Concl.', 'Em atraso', '% prazo', 'Carga vs. Cap.'],
        quadroPessoasPdf.map((p) => [
          { text: p.nome, fontSize: 7.5 },
          direita(`${p.planejadoQtd} (${casa(p.planejadoHoras)}h)`, { font: 'Maquina', fontSize: 7.5 }),
          direita(p.excedenteQtd ? `${p.excedenteQtd} (${casa(p.excedenteHoras)}h)` : '—', { font: 'Maquina', fontSize: 7.5 }),
          direita(String(p.concluidas), { font: 'Maquina', fontSize: 7.5 }),
          { text: p.emAtraso ? tx(`${p.emAtraso}${p.resumoAtrasos ? ` · ${resumirAtrasos(p.resumoAtrasos)}` : ''}`) : '0', fontSize: 7.5, color: p.emAtraso ? cores.vermelho : cores.suave },
          direita(p.pctNoPrazo === null ? '-' : `${p.pctNoPrazo}%`, { font: 'Maquina', fontSize: 7.5 }),
          direita(p.capacidadeHoras > 0 ? `${casa(p.cargaHoras)}h / ${casa(p.capacidadeHoras)}h · ${p.ocupacaoPct}%` : `${casa(p.cargaHoras)}h`, { font: 'Maquina', fontSize: 7.5, color: p.ocupacaoPct > 100 ? cores.vermelho : cores.tinta }),
        ]),
        [68, 52, 52, 30, '*', 36, 78],
        'leitura da semana e capacidade cadastrada',
      ));
    }
    if (comCategorias && (analiseCategorias.pessoas.length || analiseCategorias.demandas.length))
    {
      const tot = analiseCategorias.totais;
      conteudo.push(h1('Suporte, Ajustes e Sistema por pessoa'));
      conteudo.push(kpis([
        { rotulo: 'Suporte', valor: `${tot.qtdSuporte} · ${casa(tot.horasSuporte)}h`, detalhe: 'Chamados e atendimento' },
        { rotulo: 'Ajustes', valor: `${tot.qtdAjustes} · ${casa(tot.horasAjustes)}h`, detalhe: 'Correções, fixes e melhorias' },
        { rotulo: 'Sistema', valor: `${tot.qtdSistema} · ${casa(tot.horasSistema)}h`, detalhe: 'Evolução e módulos' },
        { rotulo: 'Tempo hábil restante', valor: `${casa(tot.tempoHabilRestante)}h`, detalhe: `Capacidade ${casa(tot.capacidade)}h menos ${casa(tot.horasAlocadas)}h`, cor: tot.tempoHabilRestante < 0 ? cores.vermelho : cores.verde },
      ]));
      if (analiseCategorias.pessoas.length)
      {
        const linhasPessoas: TableCell[][] = [
          ...analiseCategorias.pessoas.map((pessoa) => [
            { text: pessoa.nome, fontSize: 8 },
            direita(`${casa(pessoa.capacidade)}h`, { font: 'Maquina', fontSize: 8 }),
            direita(`${casa(pessoa.horasSuporte)}h (${pessoa.qtdSuporte})`, { font: 'Maquina', fontSize: 8 }),
            direita(`${casa(pessoa.horasAjustes)}h (${pessoa.qtdAjustes})`, { font: 'Maquina', fontSize: 8 }),
            direita(`${casa(pessoa.horasSistema)}h (${pessoa.qtdSistema})`, { font: 'Maquina', fontSize: 8 }),
            direita(`${casa(pessoa.tempoHabilRestante)}h`, { font: 'Maquina', bold: true, fontSize: 8, color: pessoa.tempoHabilRestante < 0 ? cores.vermelho : cores.verde }),
          ]),
          [
            { text: 'Total da equipe', bold: true, fontSize: 8 },
            direita(`${casa(tot.capacidade)}h`, { font: 'Maquina', bold: true, fontSize: 8 }),
            direita(`${casa(tot.horasSuporte)}h (${tot.qtdSuporte})`, { font: 'Maquina', bold: true, fontSize: 8 }),
            direita(`${casa(tot.horasAjustes)}h (${tot.qtdAjustes})`, { font: 'Maquina', bold: true, fontSize: 8 }),
            direita(`${casa(tot.horasSistema)}h (${tot.qtdSistema})`, { font: 'Maquina', bold: true, fontSize: 8 }),
            direita(`${casa(tot.tempoHabilRestante)}h`, { font: 'Maquina', bold: true, fontSize: 8, color: tot.tempoHabilRestante < 0 ? cores.vermelho : cores.verde }),
          ],
        ];
        conteudo.push(tabela(
          'Capacidade semanal, distribuição por categoria e tempo hábil por pessoa',
          ['Pessoa', 'Cap.', 'Suporte', 'Ajustes', 'Sistema', 'Tempo hábil'],
          linhasPessoas,
          ['*', 44, 64, 64, 64, 58],
          'leitura da semana e capacidade cadastrada',
        ));
      }
    }
    if (comCapacidade && auditoria.pessoas.length)
    {
      conteudo.push(h1('Equipe'));
      conteudo.push(tabela('Leitura comparada da fila real', ['Pessoa', 'Total', 'Andamento', 'Paradas', 'Crítica e alta', 'Espera', 'Maior'], auditoria.pessoas.map((pessoa) => [
        { text: pessoa.nome, fontSize: 8 },
        { text: String(pessoa.total), fontSize: 8, alignment: 'center' },
        { text: String(pessoa.emAndamento), fontSize: 8, alignment: 'center' },
        { text: String(pessoa.paradas), fontSize: 8, alignment: 'center' },
        { text: `${pessoa.criticaAlta} de ${pessoa.total}`, fontSize: 8, alignment: 'center' },
        pessoa.esperaMedia !== undefined ? { text: casa(pessoa.esperaMedia), fontSize: 8, alignment: 'center' } : branco,
        pessoa.maiorEspera !== undefined ? { text: casa(pessoa.maiorEspera), fontSize: 8, alignment: 'center' } : branco,
      ]), ['*', 36, 50, 44, 64, 42, 42], 'auditoria da fila'));
      const leitura = tx(notas.redacao?.equipe || leituraDaEquipe(auditoria));
      const observacao = tx(notas.observacaoEquipe ?? '');
      if (leitura) conteudo.push(p(leitura));
      if (observacao && !leitura.includes(observacao))
      {
        if (auditoria.lacunaHoras && /hora/i.test(observacao)) conteudo.push(p('A observação da supervisão não é apontamento de horas.'));
        conteudo.push(p(observacao));
      }
    }
    if (comMovimentacoes && (auditoria.temAnterior || analiseCategorias.movimentacoes.length))
    {
      conteudo.push(h1('Movimentações da semana'));
      if (auditoria.temAnterior)
      {
        const evolucao = tx(notas.redacao?.evolucao || leituraDaEvolucao(auditoria));
        if (evolucao) conteudo.push(p(evolucao));
        if (comGraficos)
        {
          conteudo.push(figura(`Frente à foto anterior: ${auditoria.entraram.length} entradas e ${auditoria.sairam.length} saídas`, svgBarrasEmpilhadas([
            { rotulo: 'Entradas', partes: [{ valor: auditoria.entraram.length, cor: cores.marca }] },
            { rotulo: 'Saídas', partes: [{ valor: auditoria.sairam.length, cor: cores.marcaClara }] },
          ], { largura: 450, fonte: 'Texto' }), 450, 'foto anterior e foto desta semana'));
          conteudo.push(p('Demandas que entraram na fila nesta semana em comparação com as que foram concluídas ou saíram.'));
        }
      }
      if (analiseCategorias.movimentacoes.length)
      {
        conteudo.push(tabela(
          `Inclusões (${analiseCategorias.inclusoes.length}) e exclusões/saídas (${analiseCategorias.exclusoes.length}) da semana`,
          ['Card', 'Demanda', 'Categoria'],
          analiseCategorias.movimentacoes.flatMap((m, i, todas): TableCell[][] =>
          {
            const grupo = (x: typeof m) => `${x.detalhe} · ${x.responsavel}`;
            const linha: TableCell[] = [
              { text: m.codigo, font: 'Maquina', fontSize: 8 },
              { text: tx(m.titulo), fontSize: 8.5 },
              { text: m.categoriaLabel, fontSize: 8, color: cores.suave },
            ];
            const anteriorDaLista = todas[i - 1];
            if (anteriorDaLista && grupo(anteriorDaLista) === grupo(m)) return [linha];
            const qtd = todas.filter((x) => grupo(x) === grupo(m)).length;
            return [[{ text: `${grupo(m)} (${qtd})`, colSpan: 3, bold: true, fontSize: 9, color: m.tipo === 'inclusao' ? cores.verde : cores.tinta }, '', ''], linha];
          }),
          [54, '*', 54],
          'comparativo entre leituras',
        ));
      }
    }
    const destaquesTexto = encurtarFechadas(notas.destaques?.trim() || notas.proximosPassos?.trim() || '');
    if (destaquesTexto)
    {
      conteudo.push(h1('Destaques e próximos passos'));
      const linhasDestaque = destaquesTexto.split('\n').map((l) => l.trim()).filter(Boolean);
      const todosBullets = linhasDestaque.length > 0 && linhasDestaque.every((l) => /^[-*]\s+/.test(l));
      if (todosBullets) conteudo.push({ ul: linhasDestaque.map((l) => tx(l.replace(/^[-*]\s+/, ''))), style: 'p', margin: [0, 0, 0, 6] });
      else for (const linha of linhasDestaque) escreverTexto(tx(linha.replace(/^[-*]\s+/, '')));
    }
    const plano = tx(notas.redacao?.plano || textoDoPlano(notas));
    const decisoes = tx((bloqueiosEmTextoCorrido(notas.decisoes) ? textosPulso().bloqueios : notas.decisoes) ?? '');
    if (plano || (decisoes && !notas.redacao?.plano))
    {
      conteudo.push(h1('Plano'));
      if (plano) conteudo.push(p(plano));
      if (decisoes && !notas.redacao?.plano)
      {
        conteudo.push(h2('Decisões e apoio da diretoria'));
        escreverTexto(decisoes);
      }
    }
    const filaDesenho = fila.map((linha) => ({ ...linha }));
    if (atual.foto)
    {
      const semanaFoto = segundaDaSemana(atual.foto.data);
      const alvo = semanaFoto <= ctx.fim ? semanaFoto : atual.inicio;
      let linha = filaDesenho.find((item) => item.semana === alvo);
      if (!linha)
      {
        linha = { semana: alvo, cresceu2Seguidas: false };
        filaDesenho.push(linha);
        filaDesenho.sort((a, b) => a.semana.localeCompare(b.semana));
      }
      const abertasNaFoto = (atual.foto.cards ?? []).filter((card) => !estaConcluido(card)).length;
      if (linha.entradas === undefined) linha.entradas = 0;
      if (linha.saidas === undefined) linha.saidas = atual.foto.totais.concluidasNoPeriodo ?? 0;
      if (linha.backlog === undefined) linha.backlog = atual.foto.totais.emAbertoAgora ?? atual.foto.totais.demandasEmAndamento ?? abertasNaFoto;
      if (linha.prazoPct === undefined) linha.prazoPct = prazoDaFoto(atual.foto).pct;
    }
    const temLeitura = !!atual.foto || filaDesenho.length > 0 || semanasComLeitura(dados.fotos, ctx.fim) >= 1;
    if ((notas.incluir?.telemetria ?? true) && temLeitura && (comCapacidade || comGraficos))
    {
      conteudo.push(h1('Telemetria da equipe'));
      const horas = painel.horas;
      const capacidade = painel.capacidade || 1;
      if (comCapacidade) conteudo.push(kpis([
        { rotulo: 'Carga da equipe', valor: `${Math.round((horas / capacidade) * 100)}%`, detalhe: `${horas}h de ${painel.capacidade}h`, cor: horas > capacidade ? cores.vermelho : cores.tinta },
        { rotulo: 'Desvios reais', valor: String(painel.riscos.length), detalhe: 'Em risco ou com flag de atenção', cor: painel.riscos.length ? cores.amarelo : cores.verde },
        { rotulo: 'Prazo no mês', valor: painel.prazo !== undefined ? `${painel.prazo}%` : 'Sem base', detalhe: painel.vencidas ? `${painel.vencidas} ${painel.vencidas === 1 ? 'aberta vencida' : 'abertas vencidas'}. Meta ${painel.meta}%` : painel.prazo === undefined ? 'Nenhuma entrega do mês tem prazo registrado' : `Meta ${painel.meta}%` },
        { rotulo: 'Qualidade', valor: painel.qualidade !== undefined ? `${painel.qualidade}%` : 'Sem base', detalhe: painel.qualidade !== undefined ? 'Sem retrabalho, ou o valor do painel' : 'Nenhuma entrega concluída para medir' },
      ]));
      const carga = painel.grupos.length
        ? painel.grupos.map((g) =>
        {
          const estimada = g.linhas.reduce((s, l) => s + Number.parseFloat(l.horas) || 0, 0);
          const pessoa = dados.pessoas.find((p) => p.nome === g.nome);
          return { rotulo: g.nome.split(' ')[0] ?? g.nome, agora: estimada, antes: pessoa?.capacidadeHorasSemana ?? 40 };
        })
        : [{ rotulo: 'Equipe', agora: horas, antes: painel.capacidade || 40 }];
      if (comCapacidade)
      {
        conteudo.push(figura('Carga por pessoa, na capacidade configurada', svgBarrasComparadas(carga, { largura: 450, fonte: 'Texto', max: Math.max(40, ...carga.map((item) => Math.max(item.agora, item.antes ?? 0))), sufixo: 'h', legendaAntes: 'capacidade', legendaAgora: 'estimado' }), 450, 'capacidade cadastrada e horas da semana'));
        conteudo.push(p('Horas planejadas na semana frente à capacidade disponível de cada pessoa.'));
      }
    }
    if ((notas.incluir?.telemetria ?? true) && temLeitura && comGraficos)
    {
      const abertasPdf = cards.filter((c) => !estaConcluido(c));
      const configPdf = configDe(dados.fluxo);
      const slePdf = slePorTipo(fotosDoProjeto(dados, atual.foto?.pasta ?? dados.prefixo, true), configPdf);
      const excedentePdf = analisarExcedente(abertasPdf, govSemana.extrato, dados.pessoas);
      const consumoPdf = analisarConsumoTempo(abertasPdf, excedentePdf.codigosExcedente);
      const pdiPdf = calcularProbabilidadePdi(filaDesenho, abertasPdf, slePdf, metaDoMes(ctx.fim), excedentePdf.totalHoras, analiseCategorias.totais.capacidade);

      conteudo.push(kpis([
        {
          rotulo: `Probabilidade PDI (meta ${pdiPdf.metaPrazo}%)`,
          valor: `${pdiPdf.probabilidadePct}%`,
          detalhe: `Margem de risco: ${pdiPdf.margemRisco} ${pdiPdf.margemRisco === 1 ? 'entrega' : 'entregas'}`,
          cor: pdiPdf.tom === 'success' ? cores.verde : pdiPdf.tom === 'warning' ? cores.amarelo : cores.vermelho,
        },
        {
          rotulo: 'SLE P50 / P85 (Suporte)',
          valor: `${pdiPdf.p50Suporte}d / ${pdiPdf.p85Suporte}d`,
          detalhe: 'Dias úteis até concluir',
        },
        {
          rotulo: 'SLE P50 / P85 (Sistema)',
          valor: `${pdiPdf.p50Sistema}d / ${pdiPdf.p85Sistema}d`,
          detalhe: 'Dias úteis até concluir',
        },
        {
          rotulo: 'Excedente pós-congelamento',
          valor: excedentePdf.extratoCongelado ? `${excedentePdf.totalCards} (${casa(excedentePdf.totalHoras)}h)` : 'Sem extrato',
          detalhe: excedentePdf.totalCards ? 'Entrou após segunda' : 'Dentro do extrato congelado',
          cor: excedentePdf.totalCards ? cores.amarelo : cores.verde,
        },
      ]));
      conteudo.push(p(pdiPdf.resumo));

      if (excedentePdf.totalCards > 0 && excedentePdf.porPessoa.length)
      {
        const barrasExc = excedentePdf.porPessoa.map((pessoa) => ({
          rotulo: pessoa.nome.split(' ')[0] ?? pessoa.nome,
          partes: [
            { valor: pessoa.horasPlanejado, cor: cores.marca },
            { valor: pessoa.horasExcedente, cor: cores.amarelo },
          ],
        }));
        conteudo.push(figura('Planejado e Excedente por pessoa (horas)', svgBarrasEmpilhadas(barrasExc, { largura: 450, fonte: 'Texto' }), 450, 'extrato congelado e leitura atual'));
        conteudo.push(p('Horas planejadas originalmente na segunda-feira (verde) somadas ao excedente que entrou depois (âmbar).'));
      }

      if (consumoPdf.palavrasChave.length)
      {
        const barrasTemas = consumoPdf.palavrasChave.map((item) => ({
          rotulo: item.termo,
          partes: [{ valor: item.horas || item.quantidade, cor: cores.marca }],
        }));
        conteudo.push(figura('Temas e palavras-chave que mais consomem tempo', svgBarrasEmpilhadas(barrasTemas, { largura: 450, fonte: 'Texto' }), 450, 'títulos e horas das demandas abertas'));
        conteudo.push(p('Assuntos recorrentes ordenados pelas horas consumidas na semana.'));
      }

      const fluxo = filaDesenho.filter((h) => h.entradas !== undefined || h.saidas !== undefined);
      const barrasFluxo = (fluxo.length ? fluxo : [{ semana: atual.inicio, entradas: 0, saidas: 0 }]).map((h) => ({ rotulo: dataCurta(h.semana), antes: h.entradas ?? 0, agora: h.saidas ?? 0 }));
      conteudo.push(figura('Entradas e saídas do backlog', svgBarrasComparadas(barrasFluxo, { largura: 450, fonte: 'Texto', max: Math.max(1, ...barrasFluxo.map((h) => Math.max(h.antes, h.agora))), sufixo: '', legendaAntes: 'entradas', legendaAgora: 'saídas' }), 450, 'governança semanal'));
      conteudo.push(p('Quantidade de demandas que entraram na fila em comparação com as concluídas em cada semana.'));
      const comPrazo = filaDesenho.filter((h) => h.prazoPct !== undefined);
      if (comPrazo.length)
      {
        conteudo.push(figura('Evolução do percentual no prazo contra a meta do mês', svgLinhas(comPrazo.map((h) => dataCurta(h.semana)), [
          { nome: 'No prazo', valores: comPrazo.map((h) => h.prazoPct ?? 0), cor: cores.marca },
          { nome: 'Meta', valores: comPrazo.map(() => metaDoMes(ctx.fim)), cor: cores.tinta, tracejado: true },
        ], { largura: 450, fonte: 'Texto', sufixo: '%', max: 100 }), 450, 'fotos do painel'));
        conteudo.push(p('Percentual de entregas feitas dentro do prazo combinado frente à meta mensal da área.'));
      }
      const comBacklog = filaDesenho.filter((h) => h.backlog !== undefined);
      const backlogDesenho = comBacklog.length ? comBacklog : [{ semana: atual.inicio, backlog: (atual.foto?.cards ?? []).filter((card) => !estaConcluido(card)).length }];
      conteudo.push(figura('Evolução do backlog', svgLinhas(backlogDesenho.map((h) => dataCurta(h.semana)), [
        { nome: 'Backlog', valores: backlogDesenho.map((h) => h.backlog ?? 0), cor: cores.tinta },
      ], { largura: 450, fonte: 'Texto' }), 450, 'fotos do painel'));
      conteudo.push(p('Total de demandas em aberto acumuladas ao final de cada semana.'));
    }
    if ((notas.incluir?.fluxo ?? true) && comDemandas && govSemana.extrato)
    {
      const cardsSexta = atual.foto?.cards ?? [];
      const config = configDe(dados.fluxo);
      const sle = slePorTipo(fotosDoProjeto(dados), config);
      const fechamento = fechamentoDaSemana(govSemana.extrato, cardsSexta, govSemana, ctx.fim, metaDoMes(ctx.fim), t.qualidadePct ?? t.eficienciaQualidade);
      const k = fechamento.kpis;
      const comWip = wipPorPessoa(cardsSexta, dados.pessoas, config.wipMax).filter((w) => w.wip > 0);
      const wipMedio = comWip.length ? comWip.reduce((s, w) => s + w.wip, 0) / comWip.length : 0;
      const pctTexto = (v?: number) => (v !== undefined ? `${v}%` : '-');
      conteudo.push(h1('Governança de fluxo e acompanhamento de PDI'));
      conteudo.push(kpis([
        { rotulo: 'Prazo do plano da semana', valor: pctTexto(k.prazoPct), detalhe: `Meta ${k.meta}%. ${k.renegociacoes} ${k.renegociacoes === 1 ? 'renegociada' : 'renegociadas'} com 48h`, cor: k.prazoPct === undefined ? cores.tinta : k.prazoPct >= k.meta ? cores.verde : cores.vermelho },
        { rotulo: 'Qualidade painel x real', valor: `${pctTexto(k.qualidadeAparente)} / ${pctTexto(k.qualidadeReal)}`, detalhe: 'A real desconta o que voltou em outro PR. Meta 95%', cor: k.qualidadeReal === undefined ? cores.tinta : k.qualidadeReal >= 95 ? cores.verde : cores.vermelho },
        { rotulo: 'WIP médio', valor: casa(wipMedio), detalhe: `Em andamento por pessoa. Limite ${config.wipMax}`, cor: wipMedio > config.wipMax ? cores.vermelho : cores.tinta },
        { rotulo: 'SLE P85', valor: `${sle.suporte.p85Dias}d / ${sle.sistema.p85Dias}d`, detalhe: `Suporte / Sistema em dias úteis${sle.sistema.fonte === 'padrao' || sle.suporte.fonte === 'padrao' ? ', com padrão onde falta histórico' : ''}` },
      ]));
      if (fechamento.linhas.length)
      {
        conteudo.push(tabela('Estimado na segunda e realizado na sexta', ['Demanda', 'Responsável', 'Estimado', 'Realizado', 'No prazo?', 'Voltou em PR'], fechamento.linhas.map((l) => [
          { text: nomeCard(l.codigo), fontSize: 8 },
          { text: l.responsavel, fontSize: 8 },
          { text: l.estimado, fontSize: 8 },
          { text: l.realizado, fontSize: 8 },
          { text: NOMES_NO_PRAZO[l.noPrazo], fontSize: 8, bold: l.renegociado, color: l.noPrazo === 'nao' ? cores.vermelho : l.noPrazo === 'aberto' ? cores.suave : cores.verde },
          l.concluido ? { text: l.voltouPr ? 'Sim' : 'Não', fontSize: 8 } : branco,
        ]), ['*', 70, 70, 70, 80, 44], 'extrato de segunda e leitura de sexta'));
        if (k.renegociacoes) conteudo.push(p(`Em negrito, os cards renegociados com pelo menos 48h de antecedência${k.protecaoPct !== undefined ? `: ${k.protecaoPct}% deles saíram dentro do prazo novo` : ''}.`));
      }
      const calibrar = calibracao(dados.governancaSemanal, atual.inicio, config);
      if (calibrar.length)
      {
        conteudo.push(h2('Ações de calibração'));
        for (const c of calibrar) conteudo.push(p(c.recomendacao));
      }
    }
    const conclusao = tx((notas.redacao?.conclusao || notas.conclusao || '').replace(/\s*\n+\s*/g, ' '));
    const impacto = impactoDaConclusao(notas, atual.foto?.cards ?? [], dados.pessoas);
    if (conclusao || impacto.afetadas.length)
    {
      conteudo.push(h1('Conclusão'));
      if (conclusao) conteudo.push(p(conclusao));
      if (impacto.afetadas.length)
      {
        conteudo.push(p(tx(fraseDoImpacto(impacto))));
        conteudo.push(tabela('Impacto no prazo', ['Demanda', 'Com quem', 'Prazo atual', 'Novo prazo', 'Atraso', 'Avaliação'], impacto.afetadas.map((linha) => [
          porCodigo.has(linha.codigo) ? nomeCard(linha.codigo) : (tx(linha.titulo) ? `${linha.codigo}: ${tx(linha.titulo)}` : linha.codigo),
          { text: linha.dono, fontSize: 8 },
          linha.prazo ? { text: dataCurta(linha.prazo), fontSize: 8 } : branco,
          linha.novoPrazo ? { text: dataCurta(linha.novoPrazo), fontSize: 8 } : branco,
          linha.dias ? { text: `+${linha.dias} ${linha.dias === 1 ? 'dia útil' : 'dias úteis'}`, fontSize: 8 } : branco,
          linha.necessario ? { text: 'Necessário', fontSize: 8 } : branco,
        ]), ['*', 70, 55, 55, 62, 62], 'conclusão da semana'));
      }
    }
    {
      const projetoPdf = atual.foto?.pasta ?? dados.prefixo ?? 'DEV';
      const configProb = configDe(dados.fluxo);
      const pessoasAtivasPdf = dados.pessoas.filter((p) => !p.removidaDaOrganizacao);
      const memoriaPdf = consolidarMemoriaProjeto(dados, projetoPdf);
      const prob = montarMotorProbabilistico({
        semana: atual.inicio,
        historico: filaDesenho,
        cardsAbertos: abertasSemanaPdf,
        memoria: memoriaPdf,
        capacidadeTotal: analiseCategorias.totais.capacidade,
        numDevs: pessoasAtivasPdf.length || 1,
        bufferPct: configProb.bufferPct,
        wipMax: configProb.wipMax,
        wipAtualFila: abertasSemanaPdf.length,
        excedenteHoras: excedenteSemanaPdf.totalHoras,
        excedenteCards: excedenteSemanaPdf.totalCards,
        escopoOnda: Math.max(1, abertasSemanaPdf.length || 10),
        regimeRecesso: 'recesso_24_31',
        incluirFeriadoRj: true,
      });
      const moduloTopo = prob.markov.porModulo[0];
      const destaqueModulo = moduloTopo
        ? `${moduloTopo.modulo} (${moduloTopo.probAtrasoPct}% de risco em ${moduloTopo.ocorrencias} ${moduloTopo.ocorrencias === 1 ? 'item' : 'itens'})`
        : prob.markov.tipoMaiorRisco;
      conteudo.push(h1('Previsão probabilística e análise de fluxo (Markov, Lei de Little e Monte Carlo)'));
      conteudo.push(kpis([
        {
          rotulo: 'Risco de atraso (Markov)',
          valor: `${prob.markov.probAtrasoPct}%`,
          detalhe: `Estouro ${prob.markov.probEstouroPct}% · Maior risco: ${higienizarTextoPdf(destaqueModulo)}`,
          cor: prob.markov.probAtrasoPct >= 40 ? cores.vermelho : prob.markov.probAtrasoPct >= 25 ? cores.amarelo : cores.verde,
        },
        {
          rotulo: 'Ciclo médio (Lei de Little)',
          valor: `${casa(prob.impactoWip.cicloAtualDias)} d.u.`,
          detalhe: `WIP ${prob.impactoWip.wipAtual} vs. meta ${prob.impactoWip.wipMeta} (${casa(prob.impactoWip.cicloMetaDias)} d.u.) · vazão ${casa(prob.vazaoDiariaSistema)}/d.u.`,
          cor: prob.impactoWip.wipAtual > prob.impactoWip.wipMeta ? cores.vermelho : cores.verde,
        },
        {
          rotulo: 'Janela segura (Monte Carlo P85)',
          valor: `${prob.cenarioAtivo.p85} entregas`,
          detalhe: `Mediana P50: ${prob.cenarioAtivo.p50} · ${prob.cenarioAtivo.rotulo} (${prob.cenarioAtivo.diasUteis} d.u.)`,
          cor: cores.tinta,
        },
      ]));
      escreverPulso();
      if (prob.cenarios.length)
      {
        conteudo.push(tabela(
          'Cenários probabilísticos de entrega por calendário útil (Monte Carlo, 10.000 simulações)',
          ['Cenário de calendário', 'Dias úteis', 'P85 (seguro 85%)', 'P50 (mediana 50%)', 'P15 (otimista)'],
          prob.cenarios.map((c) => [
            { text: higienizarTextoPdf(`${c.rotulo}${c.subtitulo ? ` (${c.subtitulo})` : ''}`), fontSize: 7.5, bold: c.ativo },
            direita(`${c.diasUteis} d.u.`, { font: 'Maquina', fontSize: 7.5 }),
            direita(`${c.p85} entregas`, { font: 'Maquina', fontSize: 7.5, bold: true }),
            direita(`${c.p50} entregas`, { font: 'Maquina', fontSize: 7.5 }),
            direita(`${c.p15} entregas`, { font: 'Maquina', fontSize: 7.5 }),
          ]),
          ['*', 52, 72, 72, 64],
          'motor probabilístico local calibrado pelo histórico do projeto',
        ));
      }
    }
  },
  resumo: () =>
  {
  conteudo.push(h1(nomesSecoes.resumo));
  if (semaforo)
  {
    conteudo.push({
      table: {
        widths: ['auto', '*'],
        body: [[
          { text: nomesSemaforo[semaforo], bold: true, color: corSemaforo[semaforo], margin: [0, 4, 8, 0] },
          { text: `Situação geral ${livre ? 'do período' : 'da semana'}${ctx.meta !== undefined && t.dentroDoPrazoPct !== undefined ? `: ${t.dentroDoPrazoPct}% dentro do prazo para uma meta de ${ctx.meta}%` : ''}.`, margin: [6, 4, 0, 0] },
        ]],
      },
      layout: 'noBorders',
      margin: [0, 0, 0, 8],
    });
  }
  escreverPulso();
  desenharPorque();
  const registrosResumo = blocos.some((b) => b.tipo === 'anotacao') ? [] : filtrarRegistros(dados.registros, { de: atual.inicio, ate: ctx.fim });
  if (registrosResumo.length)
  {
    conteudo.push({ text: 'Registros do diário no período', style: 'h3', headlineLevel: 3 });
    conteudo.push({ ul: registrosResumo.map((r) => `${dataMedia(r.data)} (${r.pasta}) — ${r.motivo || r.resumo}`), style: 'p' });
  }
  conteudo.push(tabela('Quadro-resumo dos indicadores-chave', ['Indicador', livre ? 'Início' : 'Semana anterior', livre ? 'Fim' : 'Esta semana', 'Variação'], [
    ['Dentro do prazo', direita(num(ta.dentroDoPrazoPct, '%')), direita(num(t.dentroDoPrazoPct, '%'), { bold: true }), vs(dif(ta.dentroDoPrazoPct, t.dentroDoPrazoPct), true, ' pp')],
    ['Concluídos no cronograma', direita(num(ta.concluidos)), direita(num(t.concluidos), { bold: true }), vs(dif(ta.concluidos, t.concluidos), true)],
    ['Eficiência da área', direita(num(ta.eficiencia)), direita(num(t.eficiencia), { bold: true }), vs(dif(ta.eficiencia, t.eficiencia), true)],
    ['Itens do plano feitos', direita(kpa ? `${kpa.feitos}/${kpa.planejados}` : '-'), direita(kp ? `${kp.feitos}/${kp.planejados}` : '-', { bold: true }), vs(dif(kpa?.pctFeitos, kp?.pctFeitos), true, ' pp')],
    ['Itens alterados', direita(num(kpa?.alterados)), direita(num(kp?.alterados), { bold: true }), vs(dif(kpa?.alterados, kp?.alterados), false)],
    ['Continuidade no cronograma', direita(num(kpa?.pctDentroDoCronograma, '%')), direita(num(kp?.pctDentroDoCronograma, '%'), { bold: true }), vs(dif(kpa?.pctDentroDoCronograma, kp?.pctDentroDoCronograma), true, ' pp')],
  ], ['*', 85, 85, 70], 'painel do gestor e plano da supervisão'));
  const principais = [...frases.filter((f) => f.tom === 'atencao'), ...frases.filter((f) => f.tom === 'positivo')].slice(0, 5);
  if (principais.length)
  {
    conteudo.push({ text: 'Principais constatações', style: 'h3', headlineLevel: 3 });
    conteudo.push({ ol: principais.map((f) => f.texto), style: 'p', margin: [0, 0, 0, 6] });
  }
  },

  apresentacao: () =>
  {
    conteudo.push(h1(nomesSecoes.apresentacao));
    conteudo.push(h2('Objetivo'));
    conteudo.push(p(livre
      ? `Este relatório consolida o acompanhamento da área de ${ident.area} (${dados.prefixo}) no período de ${periodo}: a evolução dos indicadores do painel do gestor entre o início e o fim do período, a execução dos planos semanais, os riscos e os compromissos assumidos com a gestão.`
      : `Este relatório registra o acompanhamento semanal da área de ${ident.area} (${dados.prefixo}) no período de ${periodo}: a situação dos indicadores do painel do gestor, a execução do plano da semana, os riscos e os compromissos assumidos com a gestão, comparando com a semana anterior e com o histórico disponível.`));
    conteudo.push(h2('Fontes de dados'));
    const planosNoPeriodo = dados.planos.filter((pl) => pl.inicio >= segundaDaSemana(atual.inicio) && pl.inicio <= ctx.fim).length;
    conteudo.push({
      ul: [
        livre
          ? `Painel do gestor: foto inicial de ${dataMedia(anterior?.foto?.data)} e foto final de ${dataMedia(atual.foto?.data)}, com ${cards.length} cards e ${Object.keys(t).length} indicadores lidos na final.`
          : `Painel do gestor: foto de ${atual.foto ? dataMedia(atual.foto.data) : '(sem foto nesta semana)'}, com ${cards.length} cards e ${Object.keys(t).length} indicadores lidos.`,
        livre
          ? `Planos semanais da supervisão no período: ${planosNoPeriodo}, somando ${kp?.planejados ?? 0} itens planejados.`
          : `Plano da semana da supervisão: ${atual.plano ? `${kp?.planejados ?? 0} itens planejados${atual.plano.confirmadoEm ? `, confirmado em ${dataMedia(atual.plano.confirmadoEm)}` : ''}${atual.plano.fechadoEm ? `, fechado em ${dataMedia(atual.plano.fechadoEm)}` : ', ainda não fechado'}` : 'não registrado'}.`,
        `Histórico: ${new Set(dados.fotos.map((f) => f.data)).size} fotos do painel e ${dados.planos.length} planos semanais registrados.`,
      ],
      style: 'p',
    });
    conteudo.push(h2('Metodologia'));
    conteudo.push({
      ul: [
        'Os números do painel são usados exatamente como aparecem, sem recálculo.',
        livre
          ? 'O período compara a última foto antes do início (ou a primeira do período) com a última foto do período; os planos das semanas do período são somados.'
          : 'A semana é comparada com a semana escolhida para comparação, usando a foto mais recente de cada uma.',
        'Para séries históricas é usada uma foto por semana: a mais recente da semana.',
        'As estatísticas são descritivas (média, mediana, desvio-padrão amostral, mínimo e máximo); a tendência é a inclinação da reta de mínimos quadrados por semana.',
        'Faixa usual de um indicador = média mais ou menos um desvio-padrão; só é avaliada com três semanas ou mais.',
        'Prazos do plano são comparados com a previsão e o vencimento do card no painel; desvios de entrega são contados em dias úteis.',
      ],
      style: 'p',
    });
  },

  comparativo: () =>
  {
    if (!Object.keys(t).length) return;
    conteudo.push(h1(nomesSecoes.comparativo));
    conteudo.push(h2(livre ? 'Comparativo entre o início e o fim do período' : 'Comparativo com a semana anterior'));
    const comparativo = tabelaIndicadores(`Indicadores do painel: ${rotuloAntes} x ${rotuloAgora}`, [
      'dentroDoPrazoPct', 'metaPct', 'itensCronograma', 'concluidos', 'concluidosPct', 'concluidasNoPeriodo', 'demandasEmAndamento', 'ritmoNoRitmo',
      'ritmoEmRisco', 'ritmoAtrasadas', 'atrasadosVencimento', 'vencem15Dias', 'previsaoVencida', 'eficiencia', 'eficienciaPrazo', 'eficienciaVazao', 'eficienciaQualidade',
    ]);
    if (comparativo) conteudo.push(comparativo);
    const operacao = tabelaIndicadores(`Operação do time: ${rotuloAntes} x ${rotuloAgora}`, [
      'etapasConcluidas', 'tempoMedianoEtapaMin', 'ociosoPct', 'ociosoHoras', 'tempoLimpoMedianaH', 'tempoLimpoMediaDias', 'emAbertoAgora', 'foraDoPrazo',
    ]);
    if (operacao)
    {
      conteudo.push(h2('Operação do time'));
      conteudo.push(operacao);
      const vs30 = [
        t.etapasConcluidasVariacao !== undefined && `etapas concluídas ${sinal(t.etapasConcluidasVariacao)}`,
        t.tempoLimpoVariacaoH !== undefined && `tempo limpo ${sinal(t.tempoLimpoVariacaoH, ' h')}`,
      ].filter(Boolean);
      if (vs30.length) conteudo.push(p(`Contra os 30 dias anteriores, segundo o painel: ${vs30.join('; ')}.`));
    }

    const prazo = graficoIndicador('dentroDoPrazoPct', 'Dentro do prazo (%) por semana, com a meta do painel', true);
    const concl = graficoIndicador('concluidos', 'Itens concluídos no cronograma por semana', false, 150);
    if (prazo || concl)
    {
      conteudo.push(h2(livre ? 'Evolução semanal no período' : 'Evolução semanal'));
      if (prazo) conteudo.push(prazo);
      if (concl) conteudo.push(concl);
    }

    const totalRitmo = (t.ritmoNoRitmo ?? 0) + (t.ritmoEmRisco ?? 0) + (t.ritmoAtrasadas ?? 0);
    if (totalRitmo)
    {
      conteudo.push(h2('Distribuição do ritmo das demandas'));
      const pct = (v?: number) => `${(Math.round(((v ?? 0) / totalRitmo) * 1000) / 10).toLocaleString('pt-BR')}%`;
      conteudo.push(tabela('Demandas em andamento por ritmo', ['Ritmo', 'Quantidade', 'Participação'], [
        [marcador('no ritmo', cores.verde), direita(num(t.ritmoNoRitmo)), direita(pct(t.ritmoNoRitmo))],
        [marcador('em risco', cores.amarelo), direita(num(t.ritmoEmRisco)), direita(pct(t.ritmoEmRisco))],
        [marcador('atrasadas', cores.vermelho), direita(num(t.ritmoAtrasadas)), direita(pct(t.ritmoAtrasadas))],
        [{ text: 'Total', bold: true }, direita(num(totalRitmo), { bold: true }), direita('100%', { bold: true })],
      ], ['*', 90, 90]));
    }
  },

  ondas: () =>
  {
    const ondas = atual.foto?.ondas;
    if (!ondas?.length) return;
    conteudo.push(h1(nomesSecoes.ondas));
    conteudo.push(tabela(`Resumo por onda em ${dataMedia(atual.foto!.data)}`, ['Onda', 'Início', 'Fim', 'Itens', 'Concl.', '% concl.', 'Próx. venc.', 'Situação'], ondas.map((o) => [
      { text: o.nome, bold: true },
      { text: dataMedia(o.inicio), font: 'Maquina' },
      { text: dataMedia(o.fim), font: 'Maquina' },
      direita(num(o.itens)),
      direita(num(o.concluidos)),
      direita(num(o.pct, '%'), { bold: true }),
      { text: dataMedia(o.proximoVencimento), font: 'Maquina' },
      marcador(o.situacao ?? '-', o.situacao === 'Em curso' ? cores.verde : cores.suave),
    ]), ['*', 50, 50, 38, 42, 48, 56, 68], 'painel do gestor'));
  },

  fluxo: () =>
  {
    const f = resumoDoFluxo(cards, atual.foto?.data ?? ctx.fim, serieSemanal(fotosAte, 'dentroDoPrazoPct', segundaDaSemana(ctx.fim)), ctx.meta);
    const prioridades = Object.entries(f.tempos.porPrioridade).sort(([, a], [, b]) => b.n - a.n);
    if (!f.projecao && !prioridades.length && !f.gargalos.length) return;
    conteudo.push(h1(nomesSecoes.fluxo));
    if (f.projecao)
    {
      conteudo.push(h2('Projeção da meta de prazo'));
      conteudo.push(p(textoProjecao(f.projecao)));
    }
    if (prioridades.length)
    {
      conteudo.push(h2('Tempo de entrega'));
      conteudo.push(p('Dias corridos da abertura à conclusão, como o painel registra. p50: metade das entregas leva até esse tempo; p85: 85 de cada 100 entregas levam até esse tempo. O p85 é a referência de "normal" para cada prioridade.'));
      conteudo.push(tabela('Tempo de entrega por prioridade', ['Prioridade', 'Entregas', 'p50 (dias)', 'p85 (dias)'], [
        ...prioridades.map(([nome, r]) => [nome, direita(num(r.n)), direita(num(r.p50)), direita(num(r.p85), { bold: true })]),
        ...(f.tempos.geral ? [[{ text: 'Geral', bold: true }, direita(num(f.tempos.geral.n), { bold: true }), direita(num(f.tempos.geral.p50)), direita(num(f.tempos.geral.p85), { bold: true })]] : []),
      ], ['*', 70, 70, 70], 'lista de demandas do painel (CSV exportado)'));
    }
    if (f.parados.length)
    {
      conteudo.push(h2('Parados além do normal'));
      conteudo.push(tabela(`Demandas abertas há mais tempo que o p85 da prioridade (${f.parados.length})`, ['Card', 'Demanda', 'Status', 'Aberto há', 'Normal até'], f.parados.slice(0, 15).map((x) => [
        { text: x.card.codigo, font: 'Maquina' },
        { stack: [x.card.titulo ?? '-', pequeno([x.card.prioridadeCard, x.card.responsaveis.map(nomePessoa).join(', ')].filter(Boolean).join(' - '))] },
        x.card.statusCard ?? '-',
        direita(`${num(x.idadeDias)} d`, { bold: true, color: cores.vermelho }),
        direita(`${num(x.limiteDias)} d`),
      ]), [52, '*', 70, 52, 52], 'lista de demandas do painel'));
    }
    if (f.gargalos.length)
    {
      conteudo.push(h2('Onde as demandas se acumulam'));
      conteudo.push(tabela('Demandas em aberto por etapa atual', ['Etapa', 'Demandas', 'Esperando começar', 'Maior tempo rodando', 'Cards'], f.gargalos.slice(0, 8).map((g) => [
        { text: g.etapa, bold: true },
        direita(num(g.quantidade)),
        direita(num(g.esperando), g.esperando ? { color: cores.amarelo, bold: true } : {}),
        direita(g.maiorRodandoDias === undefined ? '-' : `${num(g.maiorRodandoDias)} d`),
        pequeno(g.codigos.slice(0, 6).join(', ') + (g.codigos.length > 6 ? '...' : '')),
      ]), ['*', 52, 62, 62, 120], 'painel do gestor'));
    }
  },

  estatistica: () =>
  {
    const indicadores: { chave: keyof TotaisPainel; sobe: boolean }[] = [
      { chave: 'dentroDoPrazoPct', sobe: true }, { chave: 'concluidos', sobe: true }, { chave: 'concluidasNoPeriodo', sobe: true },
      { chave: 'demandasEmAndamento', sobe: false }, { chave: 'ritmoNoRitmo', sobe: true }, { chave: 'ritmoEmRisco', sobe: false },
      { chave: 'ritmoAtrasadas', sobe: false }, { chave: 'atrasadosVencimento', sobe: false }, { chave: 'eficiencia', sobe: true },
    ];
    const resumos = indicadores
      .map((i) => ({ ...i, r: resumirSerie(serieCompleta(i.chave).map((x) => x.valor)) }))
      .filter((i): i is typeof i & { r: ResumoSerie } => !!i.r);
    const planosAte = dados.planos.filter((pl) => (livre ? pl.inicio >= segundaDaSemana(atual.inicio) && pl.inicio <= ctx.fim : pl.inicio <= atual.inicio)).sort((a, b) => a.inicio.localeCompare(b.inicio));
    const seriePlano = planosAte
      .map((pl) => kpisDosItens(pl.pessoas.flatMap((pp) => pp.itens), dados.fotos.find((f) => f.data >= pl.inicio && f.data <= ctx.fim)?.cards ?? []).pctFeitos)
      .filter((v): v is number => v !== undefined);
    const rPlano = resumirSerie(seriePlano);
    if (resumos.length || rPlano)
    {
      conteudo.push(h1(titulo('estatistica')));
      conteudo.push(h2('Estatística descritiva da série histórica'));
      const n = Math.max(...resumos.map((x) => x.r.n), rPlano?.n ?? 0);
      conteudo.push(p(`Série de ${n} ${n === 1 ? 'semana' : 'semanas'} ${livre ? `no período de ${periodo}` : `até a semana de ${dataMedia(atual.inicio)}`}.${n < 3 ? ' Com menos de três semanas, as estatísticas servem só como referência inicial; a faixa usual ainda não é avaliada.' : ''}`));
      const linhaEst = (rotulo: string, r: ResumoSerie, sobe: boolean, suf = ''): TableCell[] =>
      {
        const corTend = r.n < 2 || r.inclinacao === 0 ? cores.suave : (r.inclinacao > 0) === sobe ? cores.verde : cores.vermelho;
        const pos = posicaoNaFaixa(r);
        return [
          rotulo,
          direita(String(r.n)),
          direita(num(r.media, suf)),
          direita(num(r.mediana, suf)),
          direita(num(r.desvio)),
          direita(`${num(r.minimo)} / ${num(r.maximo)}`),
          direita(r.n < 2 ? '-' : sinal(r.inclinacao), { font: 'Maquina', bold: true, color: corTend }),
          direita(`${num(r.ultimo, suf)}${pos === 'acima' || pos === 'abaixo' ? ` (${pos})` : ''}`, { bold: true, color: pos === 'acima' || pos === 'abaixo' ? cores.amarelo : cores.tinta }),
        ];
      };
      const linhas = resumos.map((x) => linhaEst(nomesTotais[x.chave], x.r, x.sobe, x.chave.endsWith('Pct') ? '%' : ''));
      if (rPlano) linhas.push(linhaEst('Plano: % de itens feitos', rPlano, true, '%'));
      conteudo.push(tabela('Estatísticas descritivas por indicador', ['Indicador', 'n', 'Média', 'Mediana', 'DP', 'Mín / Máx', 'Tend./sem', 'Atual'], linhas, ['*', 24, 46, 50, 34, 58, 54, 62], 'painel do gestor (uma foto por semana) e planos da supervisão'));
      const leituras: string[] = [];
      for (const x of resumos)
      {
        const pos = posicaoNaFaixa(x.r);
        const suf = x.chave.endsWith('Pct') ? '%' : '';
        const partes: string[] = [];
        if (pos === 'acima' || pos === 'abaixo')
        {
          partes.push(`o valor atual (${num(x.r.ultimo, suf)}) está ${pos} da faixa usual (${num(Math.round((x.r.media - x.r.desvio) * 10) / 10, suf)} a ${num(Math.round((x.r.media + x.r.desvio) * 10) / 10, suf)})`);
        }
        if (x.r.n >= 3 && Math.abs(x.r.inclinacao) >= 0.5)
        {
          const bom = (x.r.inclinacao > 0) === x.sobe;
          partes.push(`tendência de ${x.r.inclinacao > 0 ? 'alta' : 'queda'} de ${num(Math.abs(x.r.inclinacao), suf ? ' pp' : '')} por semana (${bom ? 'favorável' : 'desfavorável'})`);
        }
        if (partes.length) leituras.push(`${nomesTotais[x.chave]}: ${partes.join('; ')}.`);
      }
      if (leituras.length)
      {
        conteudo.push({ text: 'Leitura dos resultados', style: 'h3', headlineLevel: 3 });
        conteudo.push({ ul: leituras, style: 'p' });
      }
    }
  },

  execucao: () =>
  {
    if (!atual.plano) return;
    const e = estatisticasDoPlano(atual.plano, dados.pessoas);
    if (e.total)
    {
      conteudo.push(h1(titulo('execucao')));
      conteudo.push(h2('Situação dos itens'));
      const pct = (v: number) => `${(Math.round((v / e.total) * 1000) / 10).toLocaleString('pt-BR')}%`;
      conteudo.push(tabela('Itens do plano por situação', ['Situação', 'Itens', 'Participação'], [
        ...(Object.keys(e.porStatus) as ItemPlano['status'][]).filter((s) => e.porStatus[s]).map((s) => [marcador(nomesStatus[s], corStatus(s)), direita(String(e.porStatus[s])), direita(pct(e.porStatus[s]))]),
        [{ text: 'Total', bold: true }, direita(String(e.total), { bold: true }), direita('100%', { bold: true })],
      ], ['*', 80, 80], 'plano da supervisão'));

      conteudo.push(h2('Prazo das entregas e capacidade'));
      const d = e.desvioEntrega;
      conteudo.push(tabela('Indicadores de execução', ['Indicador', 'Valor'], [
        ['Entregas no prazo combinado', direita(e.entregasComData ? `${e.entregasNoCombinado} de ${e.entregasComData} (${Math.round((e.entregasNoCombinado / e.entregasComData) * 100)}%)` : '-')],
        ['Desvio médio de entrega (dias úteis)', direita(d ? (d.media ? sinal(d.media) : '0') : '-')],
        ['Desvio mediano de entrega (dias úteis)', direita(d ? (d.mediana ? sinal(d.mediana) : '0') : '-')],
        ['Maior atraso de entrega (dias úteis)', direita(d && d.maximo > 0 ? `${d.maximo}` : '0')],
        ['Continuidade no cronograma do painel', direita(kp?.feitosComLimite ? `${kp.dentroDoCronograma} de ${kp.feitosComLimite} (${kp.pctDentroDoCronograma}%)` : '-')],
        ['Itens não planejados feitos', direita(String(kp?.naoPlanejadosFeitos ?? 0))],
        ['Horas planejadas / capacidade', direita(e.capacidade ? `${e.horasPlanejadas}h / ${e.capacidade}h (${e.utilizacaoPct}%)` : '-')],
      ], ['*', 160], 'plano da supervisão e painel do gestor'));

      if (e.causas.length)
      {
        conteudo.push(h2('Causas dos itens não concluídos (Pareto)'));
        conteudo.push(tabela('Causas por frequência', ['Causa', 'Itens', '%', '% acumulado'], e.causas.map((c) => [
          nomesCausa[c.rotulo] ?? c.rotulo, direita(String(c.qtd)), direita(num(c.pct, '%')), direita(num(c.pctAcumulado, '%')),
        ]), ['*', 50, 60, 75], 'fechamento do plano'));
      }

      const naoSaiu = atual.plano.pessoas.flatMap((pp) => pp.itens.filter((i) => i.status !== 'feito' && (atual.plano?.fechadoEm || i.motivoNaoFeito || i.status === 'adiado' || i.status === 'bloqueado')).map((item) => ({ pessoaId: pp.pessoaId, item })));
      if (naoSaiu.length)
      {
        conteudo.push(h2('Itens não concluídos'));
        conteudo.push(tabela('Itens que não saíram e motivo', ['Responsável', 'Item', 'Situação', 'Causa', 'Motivo'], naoSaiu.map(({ pessoaId, item }) => [
          primeiroNome(pessoaId),
          { text: [{ text: `${item.cardCodigo ?? 'sem card'} `, bold: true }, item.descricao] },
          marcador(nomesStatus[item.status], corStatus(item.status)),
          item.causa ? nomesCausa[item.causa] ?? item.causa : '-',
          item.motivoNaoFeito ?? '-',
        ]), [62, '*', 64, 82, 115], 'fechamento do plano'));
      }
    }
  },

  time: () =>
  {
    const comCarga = comp.pessoas.filter((x) => x.atual.planejados > 0 || x.horas > 0);
    const emExec = cards.filter((c) => c.origens.includes('em_execucao')).map((c) => aplicarControle(c, atual.foto!.data, dados.controle[c.codigo]));
    const ritmo = ritmoPorPessoa(emExec, dados.pessoas).filter((r) => r.contagem.total > 0);
    if (comCarga.length || ritmo.length)
    {
      conteudo.push(h1(titulo('time')));
      if (comCarga.length)
      {
        conteudo.push(h2('Resultado individual'));
        conteudo.push(tabela('Plano, entregas e carga por pessoa', ['Pessoa', 'Feitos', '% feito', 'Anterior', 'Alterados', 'Horas / cap.', 'Utiliz.', 'Alertas'], comCarga.map((x) =>
        {
          const util = x.pessoa.capacidadeHorasSemana ? Math.round((x.horas / x.pessoa.capacidadeHorasSemana) * 100) : undefined;
          return [
            { text: x.pessoa.nome, bold: true },
            direita(`${x.atual.feitos}/${x.atual.planejados}`),
            direita(num(x.atual.pctFeitos, '%'), { bold: true }),
            direita(num(x.anterior?.pctFeitos, '%'), { color: cores.suave }),
            direita(String(x.atual.alterados)),
            direita(`${x.horas}h / ${x.pessoa.capacidadeHorasSemana}h`),
            direita(num(util, '%'), { color: (util ?? 0) > 100 ? cores.vermelho : cores.tinta, bold: (util ?? 0) > 100 }),
            direita(String(x.alertas), { color: x.alertas ? cores.vermelho : cores.suave }),
          ];
        }), ['*', 44, 44, 50, 54, 68, 44, 44], 'plano da supervisão'));
        const comPlano = comCarga.filter((x) => x.atual.planejados > 0);
        if (comPlano.length)
        {
          conteudo.push(figura('% do plano feito por pessoa: semana anterior x esta semana', svgBarrasComparadas(comPlano.map((x) => ({ rotulo: x.pessoa.nome, antes: x.anterior?.pctFeitos, agora: x.atual.pctFeitos ?? 0 })), { largura: LARGURA, fonte: 'Texto' }), LARGURA, 'plano da supervisão'));
        }
      }
      if (ritmo.length)
      {
        conteudo.push(h2('Ritmo das demandas por responsável'));
        conteudo.push(figura('Demandas em execução por ritmo (verde: No ritmo; amarelo: Em risco; vermelho: Atrasado; cinza: sem ritmo)', svgBarrasEmpilhadas(ritmo.map((r) => ({
          rotulo: r.pessoa.nome,
          partes: [
            { valor: r.contagem.no_ritmo, cor: cores.verde },
            { valor: r.contagem.em_risco, cor: cores.amarelo },
            { valor: r.contagem.atrasado, cor: cores.vermelho },
            { valor: r.contagem.semRitmo, cor: cores.cinza },
          ],
        })), { largura: LARGURA, fonte: 'Texto' }), LARGURA));
      }
      const dificuldades = atual.plano?.pessoas.filter((pp) => pp.dificuldade?.trim()) ?? [];
      if (dificuldades.length)
      {
        conteudo.push(h2('Maior dificuldade relatada'));
        conteudo.push(tabela('Dificuldades por pessoa', ['Pessoa', 'Dificuldade'], dificuldades.map((pp) => [{ text: nomePessoa(pp.pessoaId), bold: true }, pp.dificuldade!]), [110, '*'], 'plano da supervisão'));
      }
    }
  },

  analise: () =>
  {
    if (!frases.length) return;
    conteudo.push(h1(titulo('analise')));
    conteudo.push(p('Constatações geradas por regras a partir dos números do painel e do plano, comparando com a semana anterior.'));
    const grupos: [string, typeof frases][] = [
      ['Pontos que pedem atenção', frases.filter((f) => f.tom === 'atencao')],
      ['Pontos positivos', frases.filter((f) => f.tom === 'positivo')],
      ['Outras observações', frases.filter((f) => f.tom === 'neutro')],
    ];
    for (const [rotulo, lista] of grupos.filter(([, l]) => l.length))
    {
      conteudo.push({ text: rotulo, style: 'h3', headlineLevel: 3 });
      conteudo.push({ ul: lista.map((f) => f.texto), style: 'p' });
    }
  },

  frentes: () =>
  {
    if (!atual.plano) return;
    const frentes = mapaDeFrentes(atual.plano);
    const dores = mapaDeDores(atual.plano);
    const pessoas = dados.pessoas.filter((x) => frentes.some((f) => f.porPessoa[x.id]));
    if (frentes.length)
    {
      conteudo.push(h1(titulo('frentes')));
      conteudo.push(tabela('Matriz de frentes por pessoa', ['Frente', ...pessoas.map((x) => x.nome.split(' ')[0]!)], frentes.map((f) => [
        { text: f.frente, bold: true },
        ...pessoas.map((x): TableCell => ({
          stack: (f.porPessoa[x.id] ?? []).map((i) => ({ text: [{ text: `${i.cardCodigo ?? 'sem card'} `, bold: true, color: corStatus(i.status) }, i.descricao], fontSize: 8, margin: [0, 0, 0, 2] })),
        })),
      ]), [90, ...pessoas.map(() => '*')], 'plano da supervisão'));
      if (dores.length)
      {
        conteudo.push(tabela('Dores atacadas na semana', ['Dor', 'Onde e quem'], dores.map((d) => [
          { text: d.dor, bold: true },
          d.itens.map(({ pessoaId, item }) => `${item.cardCodigo ?? 'sem card'} (${primeiroNome(pessoaId)})`).join(', '),
        ]), [200, '*'], 'plano da supervisão'));
      }
    }
  },

  atencao: () =>
  {
    const emRisco = cards
      .filter((c) => c.origens.includes('em_execucao') && (c.ritmoPainel === 'atrasado' || c.ritmoPainel === 'em_risco' || (c.previsao ?? '9999') < atual.inicio))
      .sort((a, b) => (a.previsao ?? '').localeCompare(b.previsao ?? ''));
    if (ctx.alertas.length || emRisco.length)
    {
      conteudo.push(h1(titulo('atencao')));
      if (ctx.alertas.length)
      {
        conteudo.push(h2('Plano além do que o painel espera'));
        conteudo.push(tabela('Alertas do plano', ['Nível', 'Descrição'], ctx.alertas.map((a) => [
          marcador(a.nivel === 'alto' ? 'alto' : 'médio', a.nivel === 'alto' ? cores.vermelho : cores.amarelo),
          a.texto,
        ]), [50, '*'], 'plano da supervisão comparado ao painel'));
      }
      if (emRisco.length)
      {
        conteudo.push(h2('Demandas em risco, atrasadas ou com previsão vencida'));
        conteudo.push(tabela('Demandas que pedem acompanhamento', ['Card', 'Etapa atual / responsável', 'Etapas', 'Previsão', 'Ritmo'], emRisco.map((c) => [
          { stack: [{ text: c.codigo, bold: true, font: 'Maquina' }, pequeno(c.titulo)] },
          { stack: [c.etapaAtual ?? '-', pequeno(nomePessoa(c.responsavelEtapaAtual))] },
          direita(`${c.etapasConcluidas ?? '?'}/${c.etapasTotal ?? '?'}`),
          direita(dataMedia(c.previsao), { color: (c.previsao ?? '9999') < atual.inicio ? cores.vermelho : cores.tinta }),
          c.ritmoPainel ? marcador(nomesRitmo[c.ritmoPainel], corRitmo[c.ritmoPainel]) : '',
        ]), ['*', 115, 44, 58, 60]));
      }
    }
  },

  riscos: () =>
  {
    const riscos = dados.riscos.filter((r) => r.status === 'aberto' || (r.sinalizadoEm >= atual.inicio && r.sinalizadoEm <= ctx.fim));
    if (!riscos.length) return;
    conteudo.push(h1(titulo('riscos')));
    conteudo.push(tabela('Registro de riscos', ['Risco', 'Prob. / impacto', 'Plano B', 'Decisão necessária'], riscos.map((r) => [
      { stack: [{ text: r.descricao, bold: true }, pequeno([r.cardCodigo, r.pessoaId && nomePessoa(r.pessoaId), r.gatilho && `gatilho: ${r.gatilho}`].filter(Boolean).join(' - '))] },
      marcador(`${r.probabilidade} / ${r.impacto}`, r.impacto === 'alto' || r.probabilidade === 'alta' ? cores.vermelho : cores.amarelo),
      r.planoB,
      { stack: [r.decisaoNecessaria ?? '-', r.prazoDecisao ? pequeno(`até ${dataMedia(r.prazoDecisao)}`, cores.vermelho) : ''] },
    ]), ['*', 65, 150, 100], 'supervisão'));
  },

  compromissos: () =>
  {
    const promessas = ctx.promessas;
    if (!promessas.length) return;
    conteudo.push(h1(titulo('compromissos')));
    const anteriores = ctx.promessasAnteriores;
    const cumpridas = anteriores.filter((x) => x.cumprida === true).length;
    if (anteriores.length) conteudo.push(p(`Dos ${anteriores.length} compromissos ${livre ? 'com situação marcada no período' : 'da semana anterior'}, ${cumpridas} ${cumpridas === 1 ? 'foi cumprido' : 'foram cumpridos'} (${Math.round((cumpridas / anteriores.length) * 100)}%).`));
    conteudo.push(tabela('Compromissos assumidos', ['Semana', 'Compromisso', 'Situação'], promessas.map((x) => [
      { text: dataCurta(x.semana), font: 'Maquina' },
      { stack: [x.texto, x.justificativa ? pequeno(x.justificativa) : ''] },
      marcador(x.cumprida === true ? 'cumprido' : x.cumprida === false ? 'não cumprido' : 'em aberto', x.cumprida === true ? cores.verde : x.cumprida === false ? cores.vermelho : cores.suave),
    ]), [55, '*', 75], 'supervisão'));
  },

  notas: () =>
  {
    conteudo.push(h1(titulo('notas')));
    const executivo = (MODELOS_EXECUTIVOS as readonly string[]).includes(modelo.id);
    const auto = executivo ? painelExecutivo(dados, ctx, notas.qualidadePct) : undefined;
    const blocosNotas: [string, string | undefined][] = [
      [`Destaques ${livre ? 'do período' : 'da semana'}`, notas.destaques],
      ['Riscos e decisões', notas.decisoes?.trim() || auto?.decisoes],
      ['Próximos passos', notas.proximosPassos?.trim() || auto?.proximos],
    ];
    const escritos = blocosNotas.filter(([, v]) => v?.trim());
    for (const [rotulo, valor] of escritos)
    {
      conteudo.push(h2(rotulo));
      conteudo.push({ ul: valor!.split('\n').map((l) => l.replace(/^[-*]\s*/, '').trim()).filter(Boolean), style: 'p' });
    }
    if (!escritos.length)
    {
      conteudo.push(p(resumo.trim() || `Sem conclusões registradas pela supervisão para ${livre ? 'este período' : 'esta semana'}.`));
    }
    conteudo.push({
      unbreakable: true,
      margin: [0, 24, 0, 0],
      stack: [
        { text: 'APROVAÇÃO', font: 'Maquina', bold: true, fontSize: 9, characterSpacing: 1, margin: [0, 0, 0, 6] },
        {
          table: {
            widths: ['*', '*'],
            body: [
              [{ text: 'Elaborado por', bold: true, fontSize: 8 }, { text: 'Ciente', bold: true, fontSize: 8 }],
              [
                { stack: [{ text: '\n\n_______________________________', color: cores.suave }, ident.elaboradoPor || ' ', pequeno(ident.cargo)], margin: [0, 4, 0, 4] },
                { stack: [{ text: '\n\n_______________________________', color: cores.suave }, ident.destinatario || ' ', pequeno('')], margin: [0, 4, 0, 4] },
              ],
              [{ text: 'Data: ____/____/______', fontSize: 8 }, { text: 'Data: ____/____/______', fontSize: 8 }],
            ],
          },
          layout: layoutFicha,
        },
      ],
    });
  },

  plano: () =>
  {
    if (!atual.plano) return;
    const comItens = atual.plano.pessoas.filter((pp) => pp.itens.length);
    if (comItens.length)
    {
      conteudo.push(anexo(livre ? 'Planos das semanas do período' : 'Plano detalhado da semana'));
      for (const pp of comItens)
      {
        conteudo.push(tabela(`Plano de ${nomePessoa(pp.pessoaId)}`, ['Card', 'O que', 'Para quê', 'Até', 'Situação'], pp.itens.map((i) =>
        {
          const c = i.cardCodigo ? porCodigo.get(i.cardCodigo) : undefined;
          const alerta = ctx.alertas.some((a) => a.itemId === i.id);
          return [
            { stack: [{ text: i.cardCodigo ?? 'sem card', bold: true, font: 'Maquina' }, pequeno(c?.titulo)] },
            { stack: [i.descricao, i.tipo === 'nao_planejado' ? pequeno('não planejado', cores.amarelo) : '', i.frente ? pequeno(`frente: ${i.frente}`) : ''] },
            { text: i.objetivo ?? '', fontSize: 8.5 },
            {
              stack: [
                { text: dataCurta(i.ate), font: 'Maquina' },
                i.ateOriginal && i.ate !== i.ateOriginal ? pequeno(`era ${dataCurta(i.ateOriginal)}`) : '',
                alerta ? pequeno('passa do painel', cores.vermelho) : '',
              ],
            },
            marcador(nomesStatus[i.status], corStatus(i.status)),
          ];
        }), [95, '*', 105, 52, 62], 'plano da supervisão'));
      }
    }
  },

  movimento: () =>
  {
    const movimento = comp.cards.filter((c) => c.etapasAntes !== c.etapasDepois || c.ritmoAntes !== c.ritmoDepois || c.previsaoAntes !== c.previsaoDepois);
    if (!movimento.length && !comp.entraram.length && !comp.sairam.length) return;
    conteudo.push(anexo('Movimento dos cards'));
    if (movimento.length)
    {
      conteudo.push(tabela(`Cards que mudaram desde a ${livre ? `foto de ${dataMedia(anterior?.foto?.data)}` : `semana de ${dataMedia(anterior?.inicio)}`}`, ['Card', 'Etapas', 'Ritmo', 'Previsão'], movimento.map((c) => [
        { stack: [{ text: c.codigo, bold: true, font: 'Maquina' }, pequeno(c.titulo)] },
        { text: `${c.etapasAntes ?? '?'} > ${c.etapasDepois ?? '?'}${c.etapasTotal ? ` de ${c.etapasTotal}` : ''}`, font: 'Maquina', color: (c.etapasDepois ?? 0) > (c.etapasAntes ?? 0) ? cores.verde : cores.tinta },
        { text: `${c.ritmoAntes ? nomesRitmo[c.ritmoAntes] : '-'} > ${c.ritmoDepois ? nomesRitmo[c.ritmoDepois] : '-'}`, fontSize: 8.5 },
        { text: c.previsaoAntes === c.previsaoDepois ? dataMedia(c.previsaoDepois) : `${dataCurta(c.previsaoAntes)} > ${dataCurta(c.previsaoDepois)}`, font: 'Maquina', color: c.previsaoAntes !== c.previsaoDepois ? cores.vermelho : cores.tinta },
      ]), ['*', 80, 120, 80]));
    }
    if (comp.entraram.length) conteudo.push(p(`Entraram em execução: ${comp.entraram.join(', ')}.`));
    if (comp.sairam.length) conteudo.push(p(`Saíram da execução (concluídos ou pausados): ${comp.sairam.join(', ')}.`));
  },

  glossario: () =>
  {
    conteudo.push(anexo('Glossário dos indicadores'));
    conteudo.push(tabela('Definições', ['Termo', 'Definição'], [...lerDicionario(dados.dicionario), ...glossarioFixo].map(([a, b]) => [{ text: a, bold: true }, b]), [140, '*'], 'supervisão'));
  },
  };

  // bloco de lista de checagem: andamento por fase, pendências, travados e o diário do período do relatório
  function desenharLista(b: Extract<Bloco, { tipo: 'lista' }>)
  {
    const listas = dados.listas.filter((l) => !b.listaId || l.id === b.listaId);
    if (!listas.length)
    {
      conteudo.push(h1(b.titulo || 'Listas de checagem'));
      conteudo.push(p('Nenhuma lista de checagem registrada.'));
      return;
    }
    const nomesSituacaoFase = { concluida: 'concluída', em_execucao: 'em execução', prevista: 'prevista', atrasada: 'atrasada' } as const;
    const corSituacaoFase = { concluida: cores.verde, em_execucao: cores.amarelo, prevista: cores.suave, atrasada: cores.vermelho } as const;
    for (const l of listas)
    {
      const pr = progressoDosItens(l, l.itens);
      conteudo.push(h1(b.titulo && listas.length === 1 ? b.titulo : l.nome));
      if (l.descricao) conteudo.push(p(l.descricao));
      conteudo.push(p(`${pr.concluidos} de ${pr.total} itens concluídos (${pr.pct}%)${pr.cnpjs ? `, ${pr.cnpjsConcluidos} de ${pr.cnpjs} CNPJs` : ''}; ${pr.emAndamento} em andamento, ${pr.travados} ${pr.travados === 1 ? 'travado' : 'travados'} e ${pr.naoIniciados} ${pr.naoIniciados === 1 ? 'não iniciado' : 'não iniciados'}. Etapas que não se aplicam ficam fora da conta.`));

      const grupos = [...l.fases.map((f) => ({ fase: f, itens: itensDaFase(l, f.id) })), { fase: undefined, itens: itensDaFase(l, undefined) }].filter((g) => g.fase || g.itens.length);
      if (l.fases.length)
      {
        conteudo.push(h2('Andamento por fase'));
        conteudo.push(tabela('Itens e CNPJs concluídos por fase', ['Fase', 'Data', 'Situação', 'Itens', 'CNPJs', '%'], grupos.map(({ fase, itens }) =>
        {
          const pf = progressoDosItens(l, itens);
          const sf = fase ? situacaoDaFase(l, fase, ctx.fim) : undefined;
          return [
            { text: fase?.nome ?? 'Sem fase', bold: true },
            { text: dataMedia(fase?.data), font: 'Maquina' },
            sf ? marcador(nomesSituacaoFase[sf], corSituacaoFase[sf]) : '-',
            direita(`${pf.concluidos}/${pf.total}`),
            direita(pf.cnpjs ? `${pf.cnpjsConcluidos}/${pf.cnpjs}` : '-'),
            direita(`${pf.pct}%`, { bold: true }),
          ];
        }), ['*', 60, 80, 50, 50, 40], 'listas de checagem da supervisão'));
      }

      const pendencias = pendenciasPorEtapa(l).filter((x) => x.pendentes.length || x.travados.length);
      if (pendencias.length)
      {
        conteudo.push(h2('Pendências por etapa'));
        conteudo.push(tabela('Itens que ainda faltam em cada etapa', ['Etapa', 'Faltam', 'Travados', 'Quem falta'], pendencias.map((x) => [
          { text: x.etapa.nome, bold: true },
          direita(num(x.pendentes.length)),
          direita(num(x.travados.length), x.travados.length ? { color: cores.vermelho, bold: true } : {}),
          pequeno(x.pendentes.slice(0, 8).map((i) => i.nome).join(', ') + (x.pendentes.length > 8 ? ` e mais ${x.pendentes.length - 8}` : '')),
        ]), [95, 44, 54, '*'], 'listas de checagem da supervisão'));
      }

      const travados = l.itens.flatMap((i) => l.etapas.filter((e) => i.marcas[e.id]?.estado === 'travado').map((e) => ({ i, e, m: i.marcas[e.id]! })));
      if (travados.length)
      {
        conteudo.push(h2('O que está travado'));
        conteudo.push(tabela('Etapas travadas e o motivo', ['Item', 'Etapa', 'Motivo', 'Desde'], travados.map(({ i, e, m }) => [
          { text: i.nome, bold: true },
          e.nome,
          m.motivo ?? '-',
          { text: dataMedia(m.em), font: 'Maquina' },
        ]), [130, 70, '*', 50], 'listas de checagem da supervisão'));
      }

      if (b.comDiario !== false)
      {
        const diario = diarioDoPeriodo([l], atual.inicio, ctx.fim).reverse();
        const feitas = diario.filter((r) => r.tipo === 'feito').length;
        conteudo.push(h2(livre ? 'Diário do período' : 'Diário da semana'));
        conteudo.push(p(diario.length ? `${diario.length} registros de ${dataMedia(atual.inicio)} a ${dataMedia(ctx.fim)}, com ${feitas} ${feitas === 1 ? 'etapa concluída' : 'etapas concluídas'}.` : 'Nenhum registro no período.'));
        if (diario.length)
        {
          const nomesTipo = { nota: 'anotação', feito: 'feito', nao_se_aplica: 'não se aplica', travado: 'travado', desfeito: 'desmarcado', moveu: 'mudou de fase' } as const;
          const corTipo = { nota: cores.tinta, feito: cores.verde, nao_se_aplica: cores.suave, travado: cores.vermelho, desfeito: cores.suave, moveu: cores.amarelo } as const;
          conteudo.push(tabela('Registros do diário', ['Quando', 'Item / etapa', 'O que', 'Anotação'], diario.slice(0, 120).map((r) => [
            { text: `${dataCurta(r.quando)} ${r.quando.slice(11, 16)}`, font: 'Maquina' },
            { stack: [r.item ?? 'geral', pequeno(r.etapa)] },
            marcador(nomesTipo[r.tipo], corTipo[r.tipo]),
            r.tipo === 'moveu' ? `para ${r.texto.replace(/^para /, '')}` : r.texto || '-',
          ]), [62, 120, 70, '*'], 'diário da supervisão'));
          if (diario.length > 120) conteudo.push(p(`Mais ${diario.length - 120} registros ficaram fora da tabela.`));
        }
      }
    }
  }

  // fluxograma da tela Fluxos, reduzido para caber na largura e em uma página
  // 1:1: uma página por pessoa com plano, entregas, carga, cards em execução, dificuldade e alertas
  function desenharPessoa(b: Extract<Bloco, { tipo: 'pessoa' }>)
  {
    const alvos = comp.pessoas.filter((x) => (b.pessoaId ? x.pessoa.id === b.pessoaId : x.atual.planejados > 0 || x.horas > 0));
    alvos.forEach((x, n) =>
    {
      const cabecalho = h1(b.titulo && alvos.length === 1 ? b.titulo : `1:1 - ${x.pessoa.nome}`);
      conteudo.push(n > 0 ? Object.assign(cabecalho, { pageBreak: 'before' }) : cabecalho);
      const util = x.pessoa.capacidadeHorasSemana ? Math.round((x.horas / x.pessoa.capacidadeHorasSemana) * 100) : undefined;
      conteudo.push(p(`Plano: ${x.atual.feitos} de ${x.atual.planejados} itens feitos (${num(x.atual.pctFeitos, '%')}), contra ${num(x.anterior?.pctFeitos, '%')} no período anterior. Carga: ${x.horas}h de ${x.pessoa.capacidadeHorasSemana}h (${num(util, '%')}). Alertas: ${x.alertas}.`));
      const pp = atual.plano?.pessoas.find((q) => q.pessoaId === x.pessoa.id);
      if (pp?.itens.length)
      {
        conteudo.push(h2('Plano e entregas'));
        conteudo.push(tabela(`Plano de ${x.pessoa.nome}`, ['Card', 'O que', 'Até', 'Situação'], pp.itens.map((i) =>
        {
          const c = i.cardCodigo ? porCodigo.get(i.cardCodigo) : undefined;
          return [
            { stack: [{ text: i.cardCodigo ?? 'sem card', bold: true, font: 'Maquina' }, pequeno(c?.titulo)] },
            { stack: [i.descricao, i.tipo === 'nao_planejado' ? pequeno('não planejado', cores.amarelo) : '', i.objetivo ? pequeno(`para quê: ${i.objetivo}`) : ''] },
            { stack: [{ text: dataCurta(i.ate), font: 'Maquina' }, i.ateOriginal && i.ate !== i.ateOriginal ? pequeno(`era ${dataCurta(i.ateOriginal)}`) : ''] },
            marcador(nomesStatus[i.status], corStatus(i.status)),
          ];
        }), ['*', '*', 50, 56], 'plano da supervisão'));
      }
      const emExecucao = cards.filter((c) => c.origens.includes('em_execucao') && (c.responsaveis.includes(x.pessoa.id) || c.responsavelEtapaAtual === x.pessoa.id));
      if (emExecucao.length)
      {
        conteudo.push(h2('Cards em execução'));
        conteudo.push(tabela(`Cards de ${x.pessoa.nome} no painel`, ['Card', 'Etapa', 'Ritmo', 'Previsão'], emExecucao.map((c) => [
          { stack: [{ text: c.codigo, bold: true, font: 'Maquina' }, pequeno(c.titulo)] },
          { text: `${c.etapaAtual ?? '-'}${c.etapasTotal ? ` (${c.etapasConcluidas ?? 0}/${c.etapasTotal})` : ''}`, fontSize: 8.5 },
          { text: c.ritmoPainel ? nomesRitmo[c.ritmoPainel] : '-', fontSize: 8.5, color: c.ritmoPainel === 'atrasado' ? cores.vermelho : c.ritmoPainel === 'em_risco' ? cores.amarelo : cores.tinta },
          { text: dataMedia(c.previsao), font: 'Maquina' },
        ]), ['*', 120, 60, 64], 'painel do gestor'));
      }
      if (pp?.dificuldade?.trim())
      {
        conteudo.push(h2('Maior dificuldade relatada'));
        conteudo.push(p(pp.dificuldade));
      }
      const alertas = ctx.alertas.filter((a) => a.pessoaId === x.pessoa.id);
      if (alertas.length)
      {
        conteudo.push(h2('Alertas'));
        conteudo.push({ ul: alertas.map((a) => a.texto), style: 'p' });
      }
    });
  }

  function desenharFluxograma(b: Extract<Bloco, { tipo: 'fluxograma' }>)
  {
    const fluxos = dados.fluxos.filter((f) => !b.fluxoId || f.id === b.fluxoId);
    if (!fluxos.length)
    {
      conteudo.push(h1(b.titulo || 'Fluxograma'));
      conteudo.push(p('Nenhum fluxograma registrado.'));
      return;
    }
    for (const f of fluxos)
    {
      // título, descrição e desenho na mesma página
      const { svg } = svgDoFluxo(f, 'Texto');
      conteudo.push({
        stack: [h1(b.titulo && fluxos.length === 1 ? b.titulo : f.nome), ...(f.descricao ? [p(f.descricao)] : []), legendaFigura(f.nome), { svg, font: 'Texto', fit: [LARGURA, 540], alignment: 'center', margin: [0, 2, 0, 6] }, fonte('fluxograma da supervisão')],
        unbreakable: true,
      });
    }
  }

  function desenharAnotacao(b: Extract<Bloco, { tipo: 'anotacao' }>)
  {
    const alvos = filtrarRegistros(dados.registros, { pasta: b.pasta, ids: b.registroIds, data: b.data, de: atual.inicio, ate: ctx.fim });
    conteudo.push(h1(b.titulo || 'Registros do diário do painel'));
    if (!alvos.length)
    {
      conteudo.push(p('Nenhum registro do diário neste período.'));
      return;
    }
    for (const r of alvos)
    {
      conteudo.push(h2(`${dataMedia(r.data)} - ${r.pasta}${r.motivo ? ` - ${limparTextoGestao(r.motivo)}` : ''}`));
      const porCodigo = new Map(dados.fotos.flatMap((f) => f.cards).map((c) => [c.codigo, c]));
      const demandas = r.cards.map((codigo) => porCodigo.get(codigo)).filter((c): c is CardSnapshot => !!c);
      if (demandas.length)
      {
        conteudo.push(tabela('Demandas do registro', ['ID', 'Demanda / Por quê', 'Responsável', 'Prioridade', 'Etapas / Estimativa', 'Prazo / Risco'], demandas.map((c) => [
          { text: c.codigo, font: 'Maquina', bold: true, fontSize: 8 },
          { stack: [c.assunto || c.titulo || '-', pequeno(c.porque)] },
          nomePessoa(donoDoCard(c)),
          c.prioridadeCard || '-',
          `${c.etapasConcluidas ?? 0}/${c.etapas?.length ?? c.etapasTotal ?? 0} etapas${c.horasEstimadas ? ` - ${c.horasEstimadas}h` : ''}`,
          { stack: [dataCurta(c.vencimento ?? c.previsao) || '-', pequeno(c.motivosRisco?.length ? c.motivosRisco.join(', ') : (c.ritmoPainel ? nomesRitmo[c.ritmoPainel] : ''))] },
        ]), [52, '*', 70, 58, 78, 70], 'diário do painel'));
      }
      for (const paragrafo of r.texto.split('\n\n').filter(Boolean))
      {
        const linhas = paragrafo.split('\n').map((l) => limparTextoGestao(l)).filter(Boolean);
        const itens = linhas.filter((l) => /^[-*]\s+/.test(l) && !/:\s*[A-Z]{2,}-\d+/.test(l)).map((l) => l.replace(/^[-*]\s+/, ''));
        const outras = linhas.filter((l) => !/^[-*]\s+/.test(l) && !/:\s*[A-Z]{2,}-\d+/.test(l));
        if (outras.length) conteudo.push({ text: outras.join('\n'), style: 'p', bold: itens.length > 0, margin: [0, 4, 0, itens.length ? 3 : 6] });
        if (itens.length) conteudo.push({ ul: itens, style: 'p', margin: [8, 0, 0, 8] });
      }
      if (b.comImagens === false) continue;
      // o pdfmake só aceita JPEG e PNG: outro formato derrubaria o PDF inteiro
      for (const cap of r.capturas.filter((c) => /^data:image\/(jpeg|jpg|png)/i.test(c.imagemDataUrl ?? '')))
      {
        conteudo.push({
          unbreakable: true,
          stack: [
            legendaFigura([
              cap.nome.split(' · ')[0],
              cap.cardPaiManual ? `tarefa ${cap.cardPaiManual}` : '',
              cap.trouxe ? limparTextoGestao(cap.trouxe) : `${cap.cards.length} demandas`,
            ].filter(Boolean).join(' · ')),
            { image: cap.imagemDataUrl!, fit: [LARGURA, 430], alignment: 'center', margin: [0, 2, 0, 4] },
            ...(cap.comentario?.trim() ? [pequeno(`Comentário: ${cap.comentario.trim()}`)] : []),
            fonte(`print do diário em ${dataMedia(r.data)} (${r.pasta})`),
          ],
        });
      }
    }
  }

  // o resumo executivo escrito na tela sempre entra no documento, mesmo em modelo sem a seção de resumo
  const resumoEscrito = notas.resumo?.trim();
  const capaExecutiva = blocos.some((b) => b.tipo === 'secao' && (b.secao === 'extratoSegunda' || b.secao === 'fechamentoSexta' || b.secao === 'diretoria'));
  const explicaNaSecao = blocos.some((b) => b.tipo === 'secao' && (b.secao === 'resumo' || b.secao === 'diretoria' || b.secao === 'extratoSegunda' || b.secao === 'fechamentoSexta'));
  if (resumoEscrito && !pulsoImpresso && !capaExecutiva && !blocos.some((b) => b.tipo === 'secao' && b.secao === 'resumo'))
  {
    conteudo.push(h1(nomesSecoes.resumo));
    conteudo.push(p(resumoEscrito));
    if (!explicaNaSecao) desenharPorque();
  }

  for (const b of blocos)
  {
    if (b.tipo === 'secao') desenhar[b.secao]?.();
    else if (b.tipo === 'lista') desenharLista(b);
    else if (b.tipo === 'fluxograma') desenharFluxograma(b);
    else if (b.tipo === 'pessoa') desenharPessoa(b);
    else if (b.tipo === 'anotacao') desenharAnotacao(b);
    else if (b.tipo === 'quebra') { if (conteudo.length > 0 && !ultimoTemQuebra()) conteudo.push({ text: '', pageBreak: 'before' }); }
    else if (b.tipo === 'texto')
    {
      conteudo.push(h1(b.titulo || 'Observações'));
      // linhas com "-" viram lista; as outras, parágrafos
      let lista: string[] = [];
      const fecharLista = () =>
      {
        if (lista.length) conteudo.push({ ul: lista, style: 'p' });
        lista = [];
      };
      for (const linha of b.texto.split('\n').map((l) => l.trim()))
      {
        if (/^[-*]\s+/.test(linha)) lista.push(linha.replace(/^[-*]\s+/, ''));
        else
        {
          fecharLista();
          if (linha) conteudo.push(p(linha));
        }
      }
      fecharLista();
    }
    else if (b.tipo === 'grafico')
    {
      const g = graficoIndicador(b.indicador, b.titulo || `${nomesTotais[b.indicador]} por semana${b.comMeta ? ', com a meta do painel' : ''}`, !!b.comMeta);
      conteudo.push(g ?? p(`${nomesTotais[b.indicador]}: menos de duas semanas com o indicador registrado, sem gráfico.`));
    }
    else
    {
      const tab = tabelaIndicadores(b.titulo || `Indicadores selecionados: ${rotuloAntes} x ${rotuloAgora}`, b.indicadores);
      if (tab) conteudo.push(tab);
    }
  }

  if (notas.anexarPrints) desenharAnotacao({ tipo: 'anotacao', comImagens: true, titulo: 'Anexo: prints do período' });

  const margemEsquerda = abnt ? 85 : 40;
  const margemDireita = abnt ? 57 : 40;
  const larguraLinha = 595.28 - margemEsquerda - margemDireita;
  return {
    pageSize: 'A4',
    pageMargins: abnt ? [85, 85, 57, 57] : [40, 60, 40, 54],
    info: { title: `Relatório ${numero}`, author: ident.elaboradoPor || ident.cargo, subject: `${tituloDoc} ${periodo}` },
    defaultStyle: { font: 'Texto', fontSize: abnt ? 12 : 9, color: cores.tinta, lineHeight: abnt ? 1.5 : 1.2 },
    styles: {
      th: { font: 'Texto', bold: true, fontSize: abnt ? 8.5 : 7.5, color: cores.tinta },
      h1: { font: 'Display', bold: true, fontSize: abnt ? 14 : 16, color: cores.tinta },
      h2: { font: 'Display', bold: true, fontSize: 12, color: cores.tinta, margin: [0, abnt ? 12 : 10, 0, abnt ? 6 : 5] },
      h3: { bold: true, fontSize: abnt ? 12 : 9.5, margin: [0, 6, 0, 3] },
      p: { fontSize: abnt ? 12 : 9.5, lineHeight: abnt ? 1.5 : 1.35, alignment: abnt ? 'justify' : 'left', margin: [0, 0, 0, abnt ? 8 : 6] },
      legenda: { font: 'Texto', italics: true, fontSize: abnt ? 10 : 8, color: cores.tinta, margin: [0, 4, 0, 3] },
    },
    background: () => null,
    header: (pagina) => (pagina === 1 ? null : {
      margin: [margemEsquerda, abnt ? 36 : 24, margemDireita, 0],
      stack: [
        {
          columns: [
            { text: tituloDoc, bold: true, fontSize: abnt ? 10 : 8 },
            { text: abnt ? String(pagina) : periodo, alignment: 'right', fontSize: abnt ? 12 : 7.5, color: cores.tinta },
          ],
        },
        { canvas: [{ type: 'line', x1: 0, y1: 5, x2: larguraLinha, y2: 5, lineWidth: 0.5, lineColor: cores.grade }] },
      ],
    }),
    footer: (pagina, total) => abnt
      ? {
        margin: [margemEsquerda, 16, margemDireita, 0],
        text: String(pagina),
        alignment: 'right',
        fontSize: 9,
        color: cores.suave,
      }
      : {
        margin: [margemEsquerda, 18, margemDireita, 0],
        columns: [
          { text: `${ident.area} (${dados.prefixo}) - ${dePeriodo}`, fontSize: 7, color: cores.cinza },
          { text: `${pagina} de ${total}`, alignment: 'right', fontSize: 8, color: cores.suave },
        ],
      },
    // título ou legenda no fim da página vai para a próxima junto com o conteúdo (sem gerar página em branco)
    pageBreakBefore: (no) => !!no.headlineLevel && !no.pageBreak && no.startPosition.top > 120 && no.startPosition.verticalRatio > (no.headlineLevel === 1 ? 0.75 : 0.84),
    content: conteudo,
  };
}

export async function gerarPdf(entrada: EntradaPdf): Promise<Blob>
{
  await prepararFontes();
  return pdfMake.createPdf(higienizarDocumentoPdf(montarDocumento(entrada))).getBlob();
}

function limparParteArquivo(texto: string): string
{
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function nomeArquivoPdf(entrada: EntradaPdf): string
{
  const projeto = limparParteArquivo(entrada.ctx.atual.foto?.pasta || entrada.dados.prefixo || 'Projeto').toUpperCase();
  const inicio = dataCurta(entrada.ctx.atual.inicio).replace('/', '-');
  const fim = dataCurta(entrada.ctx.fim).replace('/', '-');
  const tipo = entrada.modelo.id === 'extrato-segunda'
    ? 'Extrato'
    : entrada.modelo.id === 'fechamento-sexta'
      ? 'Fechamento'
      : 'Acompanhamento';
  return `${tipo}-${projeto}-${inicio}-a-${fim}`;
}

export async function baixarPdf(entrada: EntradaPdf): Promise<void>
{
  await prepararFontes();
  const nome = nomeArquivoPdf(entrada);
  await pdfMake.createPdf(higienizarDocumentoPdf(montarDocumento(entrada))).download(`${nome}.pdf`);
}
