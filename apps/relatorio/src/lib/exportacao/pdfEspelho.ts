import pdfMake from 'pdfmake/build/pdfmake';
import type { Content, CustomTableLayout, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces';
import mono400 from '@fontsource/martian-mono/files/martian-mono-latin-400-normal.woff?url';
import mono700 from '@fontsource/martian-mono/files/martian-mono-latin-700-normal.woff?url';
import display600 from '@fontsource/schibsted-grotesk/files/schibsted-grotesk-latin-600-normal.woff?url';
import display700 from '@fontsource/schibsted-grotesk/files/schibsted-grotesk-latin-700-normal.woff?url';
import texto400 from '@fontsource/source-sans-3/files/source-sans-3-latin-400-normal.woff?url';
import texto400i from '@fontsource/source-sans-3/files/source-sans-3-latin-400-italic.woff?url';
import texto600 from '@fontsource/source-sans-3/files/source-sans-3-latin-600-normal.woff?url';
import { cores, svgBarrasComparadas, svgBarrasEmpilhadas, svgLinhas } from '../graficos.ts';
import { higienizarDocumentoPdf, higienizarTextoPdf, normalizarAutorPdf } from './pdfHigiene.ts';
import { svgMapaDependencias } from '../governanca/impactoSemana.ts';
import type { EspelhoSemanaPublico } from './linkVivo.ts';

let fontesProntas: Promise<void> | undefined;

async function base64(url: string): Promise<string>
{
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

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
    fontesProntas = undefined;
    throw e;
  });
  return fontesProntas;
}

const layoutTabela: CustomTableLayout = {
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

const casa = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const direita = (texto: string, extra: Record<string, unknown> = {}): TableCell => ({ text: texto, alignment: 'right', ...extra });
const dataParaArquivo = (iso?: string) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}-${iso.slice(5, 7)}` : '');

export async function baixarPdfEspelho(espelho: EspelhoSemanaPublico): Promise<void>
{
  await prepararFontes();
  const corSit = espelho.situacaoTom === 'brand' ? cores.verde : espelho.situacaoTom === 'warn' ? cores.amarelo : espelho.situacaoTom === 'danger' ? cores.vermelho : cores.tinta;
  const conteudo: Content[] = [];
  let secao = 0;

  const h1 = (texto: string): Content => ({
    stack: [
      { text: `${++secao}. ${texto}`, font: 'Display', bold: true, fontSize: 13, color: cores.tinta },
      { canvas: [{ type: 'line', x1: 0, y1: 3, x2: 453, y2: 3, lineWidth: 1, lineColor: cores.marca }] },
    ],
    margin: [0, 14, 0, 8],
  });

  const tabela = (cabecalho: string[], linhas: TableCell[][], widths: (number | string)[]): Content => ({
    table: {
      headerRows: 1,
      keepWithHeaderRows: 1,
      dontBreakRows: true,
      widths,
      body: [
        cabecalho.map((h, i) => ({ text: h, bold: true, fontSize: 8.5, color: cores.tinta, alignment: i === 0 ? 'left' : 'center' })),
        ...linhas,
      ],
    },
    layout: layoutTabela,
    margin: [0, 0, 0, 10],
  });

  // capa limpa sem título OrbisOS no topo
  conteudo.push(
    { text: `Projeto ${espelho.projeto}`, fontSize: 10, bold: true, color: cores.suave, margin: [0, 24, 0, 6] },
    { text: espelho.titulo, font: 'Display', fontSize: 24, bold: true, color: cores.tinta, margin: [0, 0, 0, 6] },
    { text: espelho.periodo, fontSize: 11, color: cores.tinta, margin: [0, 0, 0, 22] },
    {
      table: {
        widths: [120, '*'],
        body: [
          [{ text: 'Elaborado por', bold: true, fontSize: 8.5 }, { text: normalizarAutorPdf(espelho.elaboradoPor), fontSize: 8.5 }],
          [{ text: 'Destinatário', bold: true, fontSize: 8.5 }, { text: espelho.destinatario, fontSize: 8.5 }],
          [{ text: 'Situação geral', bold: true, fontSize: 8.5 }, { text: espelho.situacaoTexto, bold: true, fontSize: 8.5, color: corSit }],
          [{ text: 'Atualizado em', bold: true, fontSize: 8.5 }, { text: `${espelho.atualizadoEm.slice(8, 10)}/${espelho.atualizadoEm.slice(5, 7)}/${espelho.atualizadoEm.slice(0, 4)} ${espelho.atualizadoEm.slice(11, 16)}`, fontSize: 8.5 }],
        ],
      },
      layout: layoutFicha,
    },
    { text: '', pageBreak: 'after' },
  );

  if (espelho.nota)
  {
    conteudo.push(h1('Nota executiva'));
    for (const paragrafo of espelho.nota.split(/\n+/).map((l) => l.trim()).filter(Boolean))
    {
      conteudo.push({ text: paragrafo, fontSize: 10.5, lineHeight: 1.45, margin: [0, 0, 0, 6] });
    }
  }

  if (espelho.destaques.length)
  {
    conteudo.push(h1('Destaques e próximos passos'));
    conteudo.push({ ul: espelho.destaques, fontSize: 10, lineHeight: 1.4, margin: [0, 0, 0, 8] });
  }

  if (espelho.quadroPessoas?.length)
  {
    conteudo.push(h1('Números por pessoa'));
    conteudo.push(tabela(
      ['Pessoa', 'Planejado', 'Excedente', 'Concl.', 'Em atraso', '% prazo', 'Carga vs. Cap.'],
      espelho.quadroPessoas.map((p) => [
        { text: p.nome, fontSize: 8 },
        direita(`${p.planejadoQtd} (${casa(p.planejadoHoras)}h)`, { font: 'Maquina', fontSize: 7.5 }),
        direita(p.excedenteQtd ? `${p.excedenteQtd} (${casa(p.excedenteHoras)}h)` : '-', { font: 'Maquina', fontSize: 7.5 }),
        direita(String(p.concluidas), { font: 'Maquina', fontSize: 7.5 }),
        { text: p.emAtraso ? `${p.emAtraso}${p.resumoAtrasos ? ` · ${p.resumoAtrasos}` : ''}` : '0', fontSize: 7.5, color: p.emAtraso ? cores.vermelho : cores.suave },
        direita(p.pctNoPrazo === null ? '-' : `${p.pctNoPrazo}%`, { font: 'Maquina', fontSize: 7.5 }),
        direita(p.capacidadeHoras > 0 ? `${casa(p.cargaHoras)}h / ${casa(p.capacidadeHoras)}h · ${p.ocupacaoPct}%` : `${casa(p.cargaHoras)}h`, { font: 'Maquina', fontSize: 7.5, color: p.ocupacaoPct > 100 ? cores.vermelho : cores.tinta }),
      ]),
      [68, 52, 52, 30, '*', 36, 78],
    ));
  }

  if (espelho.excedentesImpacto?.length)
  {
    conteudo.push(h1('Excedentes e Impacto no Plano'));
    conteudo.push(tabela(
      ['Card', 'Excedente', 'Resp.', 'Horas', 'Por que entrou', 'O que atrasou'],
      espelho.excedentesImpacto.map((item) => [
        { text: item.codigo, font: 'Maquina', bold: true, fontSize: 7.5 },
        { text: item.titulo, fontSize: 7.5 },
        { text: item.responsavel.split(' ')[0] ?? item.responsavel, fontSize: 7.5 },
        direita(item.horas ? `${casa(item.horas)}h` : '-', { font: 'Maquina', fontSize: 7.5 }),
        { text: item.motivo || 'Não informado', fontSize: 7.5 },
        { text: item.resumoImpacto, fontSize: 7.5 },
      ]),
      [46, '*', 50, 34, 88, 92],
    ));
  }

  if (espelho.dependencias?.length)
  {
    const svgDep = svgMapaDependencias(espelho.dependencias, 440);
    if (svgDep)
    {
      conteudo.push(h1('Mapa de Dependências'));
      conteudo.push(
        { svg: svgDep, width: 440, alignment: 'center', margin: [0, 4, 0, 6] },
        { text: 'Cadeias de dependência ativas na semana, com status e motivo do atraso por tarefa.', fontSize: 8.5, color: cores.suave, margin: [0, 0, 0, 10] },
      );
    }
  }

  if (espelho.partes.categorias && espelho.analise.pessoas.length)
  {
    const tot = espelho.analise.totais;
    conteudo.push(h1('Suporte, Ajustes e Sistema por pessoa'));
    conteudo.push(tabela(
      ['Pessoa', 'Cap.', 'Suporte', 'Ajustes', 'Sistema', 'Tempo hábil'],
      [
        ...espelho.analise.pessoas.map((p) => [
          { text: p.nome, fontSize: 8 },
          direita(`${casa(p.capacidade)}h`, { font: 'Maquina', fontSize: 8 }),
          direita(`${casa(p.horasSuporte)}h (${p.qtdSuporte})`, { font: 'Maquina', fontSize: 8 }),
          direita(`${casa(p.horasAjustes)}h (${p.qtdAjustes})`, { font: 'Maquina', fontSize: 8 }),
          direita(`${casa(p.horasSistema)}h (${p.qtdSistema})`, { font: 'Maquina', fontSize: 8 }),
          direita(`${casa(p.tempoHabilRestante)}h`, { font: 'Maquina', bold: true, fontSize: 8, color: p.tempoHabilRestante < 0 ? cores.vermelho : cores.verde }),
        ]),
        [
          { text: 'Total da equipe', bold: true, fontSize: 8 },
          direita(`${casa(tot.capacidade)}h`, { font: 'Maquina', bold: true, fontSize: 8 }),
          direita(`${casa(tot.horasSuporte)}h (${tot.qtdSuporte})`, { font: 'Maquina', bold: true, fontSize: 8 }),
          direita(`${casa(tot.horasAjustes)}h (${tot.qtdAjustes})`, { font: 'Maquina', bold: true, fontSize: 8 }),
          direita(`${casa(tot.horasSistema)}h (${tot.qtdSistema})`, { font: 'Maquina', bold: true, fontSize: 8 }),
          direita(`${casa(tot.tempoHabilRestante)}h`, { font: 'Maquina', bold: true, fontSize: 8, color: tot.tempoHabilRestante < 0 ? cores.vermelho : cores.verde }),
        ],
      ],
      ['*', 42, 62, 62, 62, 56],
    ));
  }

  if (espelho.partes.demandas && espelho.compromissos.length)
  {
    conteudo.push(h1('Compromissos com prazo e causa'));
    conteudo.push(tabela(
      ['Demanda', 'Início', 'Prazo estimado', 'Dependência', 'Causa', 'Situação / Atraso'],
      espelho.compromissos.map((c) =>
      {
        const sit = c.situacao || (c.atraso && c.atraso !== '-' ? `Atrasada (${c.atraso})` : 'Sem prazo');
        const corSitLinha = sit.startsWith('Atrasada')
          ? cores.vermelho
          : sit.startsWith('Em risco')
            ? cores.amarelo
            : sit === 'Concluída'
              ? cores.verde
              : cores.tinta;
        return [
          { text: `${c.codigo}: ${c.titulo}`, fontSize: 7.5 },
          { text: c.inicio || '-', font: 'Maquina', fontSize: 7.5, alignment: 'center' },
          { text: c.prazo, font: 'Maquina', fontSize: 7.5, alignment: 'center' },
          { text: c.dependencia, fontSize: 7.5 },
          { text: c.causa, fontSize: 7.5 },
          { text: sit, fontSize: 7.5, bold: sit.startsWith('Atrasada') || sit.startsWith('Em risco'), color: corSitLinha, alignment: 'center' },
        ];
      }),
      ['*', 40, 46, 68, 76, 68],
    ));
  }

  if (espelho.partes.movimentacoes && espelho.analise.movimentacoes.length)
  {
    conteudo.push(h1('Movimentações da semana'));
    conteudo.push(tabela(
      ['Tipo', 'Card', 'Demanda', 'Categoria', 'Responsável', 'Detalhe'],
      espelho.analise.movimentacoes.map((m) => [
        { text: m.tipoLabel, fontSize: 8, bold: true, color: m.tipo === 'inclusao' ? cores.verde : cores.suave },
        { text: m.codigo, font: 'Maquina', bold: true, fontSize: 8 },
        { text: m.titulo, fontSize: 8 },
        { text: m.categoriaLabel, fontSize: 8 },
        { text: m.responsavel.split(' ')[0] ?? m.responsavel, fontSize: 8 },
        { text: m.detalhe, fontSize: 8 },
      ]),
      [62, 50, '*', 48, 58, 62],
    ));
  }

  if (espelho.pdi)
  {
    conteudo.push(h1('Probabilidade de cumprimento do PDI'));
    conteudo.push(
      { text: espelho.pdi.resumo, fontSize: 10.5, bold: true, color: cores.tinta, margin: [0, 0, 0, 4] },
      { text: `Probabilidade estimada: ${espelho.pdi.probabilidadePct}% · Meta do mês: ≥ ${espelho.pdi.metaPrazo}% · Margem de risco: ${espelho.pdi.margemRisco} entrega(s) · SLE Suporte P50 ${espelho.pdi.p50Suporte}d / P85 ${espelho.pdi.p85Suporte}d · Sistema P50 ${espelho.pdi.p50Sistema}d / P85 ${espelho.pdi.p85Sistema}d.`, fontSize: 9, color: cores.suave, margin: [0, 0, 0, 8] },
    );
  }

  if (espelho.partes.graficos)
  {
    const g = espelho.graficos;
    const temAlgum = g.carga.categorias.length || g.fluxo.categorias.length || g.prazo.categorias.length || g.backlog.categorias.length || (g.planejadoExcedente?.categorias.length ?? 0) || (g.palavrasChave?.categorias.length ?? 0);
    if (temAlgum)
    {
      conteudo.push(h1('Telemetria e gráficos'));
      if (espelho.partes.capacidade && g.carga.categorias.length)
      {
        const barras = g.carga.categorias.map((nome, i) => ({
          rotulo: nome.split(' ')[0] ?? nome,
          antes: g.carga.capacidade[i] ?? 40,
          agora: g.carga.estimado[i] ?? 0,
        }));
        conteudo.push(
          { svg: svgBarrasComparadas(barras, { largura: 440, fonte: 'Texto', max: Math.max(40, ...barras.map((b) => Math.max(b.antes, b.agora))), sufixo: 'h', legendaAntes: 'capacidade', legendaAgora: 'estimado' }), width: 440, alignment: 'center', margin: [0, 4, 0, 4] },
          { text: 'Horas planejadas na semana frente à capacidade disponível de cada pessoa.', fontSize: 8.5, color: cores.suave, margin: [0, 0, 0, 10] },
        );
      }
      if (g.planejadoExcedente?.categorias.length)
      {
        const barras = g.planejadoExcedente.categorias.map((nome, i) => ({
          rotulo: nome,
          partes: [
            { valor: Math.round((g.planejadoExcedente!.planejado[i] ?? 0) * 10) / 10, cor: cores.marca },
            { valor: Math.round((g.planejadoExcedente!.excedente[i] ?? 0) * 10) / 10, cor: cores.amarelo },
          ],
        }));
        conteudo.push(
          { svg: svgBarrasEmpilhadas(barras, { largura: 440, fonte: 'Texto' }), width: 440, alignment: 'center', margin: [0, 4, 0, 4] },
          { text: 'Horas planejadas no extrato de segunda (verde) somadas ao excedente pós-congelamento (âmbar) por pessoa.', fontSize: 8.5, color: cores.suave, margin: [0, 0, 0, 10] },
        );
      }
      if (g.palavrasChave?.categorias.length)
      {
        const barras = g.palavrasChave.categorias.map((tema, i) => ({
          rotulo: tema,
          partes: [{ valor: Math.round((g.palavrasChave!.horas[i] ?? 0) * 10) / 10, cor: cores.tinta }],
        }));
        conteudo.push(
          { svg: svgBarrasEmpilhadas(barras, { largura: 440, fonte: 'Texto' }), width: 440, alignment: 'center', margin: [0, 4, 0, 4] },
          { text: 'Temas e palavras-chave recorrentes nas demandas que mais consumiram horas da equipe na semana.', fontSize: 8.5, color: cores.suave, margin: [0, 0, 0, 10] },
        );
      }
      if (g.fluxo.categorias.length)
      {
        const barras = g.fluxo.categorias.map((sem, i) => ({ rotulo: sem, antes: g.fluxo.entradas[i] ?? 0, agora: g.fluxo.saidas[i] ?? 0 }));
        conteudo.push(
          { svg: svgBarrasComparadas(barras, { largura: 440, fonte: 'Texto', max: Math.max(1, ...barras.map((b) => Math.max(b.antes, b.agora))), sufixo: '', legendaAntes: 'entradas', legendaAgora: 'saídas' }), width: 440, alignment: 'center', margin: [0, 4, 0, 4] },
          { text: 'Quantidade de demandas que entraram na fila em comparação com as concluídas em cada semana.', fontSize: 8.5, color: cores.suave, margin: [0, 0, 0, 10] },
        );
      }
      if (g.prazo.categorias.length)
      {
        conteudo.push(
          {
            svg: svgLinhas(g.prazo.categorias, [
              { nome: 'No prazo', valores: g.prazo.valores, cor: cores.marca },
              { nome: 'Meta', valores: g.prazo.metas, cor: cores.tinta, tracejado: true },
            ], { largura: 440, fonte: 'Texto', sufixo: '%', max: 100 }),
            width: 440,
            alignment: 'center',
            margin: [0, 4, 0, 4],
          },
          { text: 'Percentual de entregas feitas dentro do prazo combinado frente à meta mensal da área.', fontSize: 8.5, color: cores.suave, margin: [0, 0, 0, 10] },
        );
      }
      if (g.backlog.categorias.length)
      {
        conteudo.push(
          {
            svg: svgLinhas(g.backlog.categorias, [{ nome: 'Backlog', valores: g.backlog.valores, cor: cores.tinta }], { largura: 440, fonte: 'Texto' }),
            width: 440,
            alignment: 'center',
            margin: [0, 4, 0, 4],
          },
          { text: 'Total de demandas em aberto acumuladas ao final de cada semana.', fontSize: 8.5, color: cores.suave, margin: [0, 0, 0, 10] },
        );
      }
    }
  }

  if (espelho.previsaoProbabilistica)
  {
    const prob = espelho.previsaoProbabilistica;
    const moduloTopo = prob.markov.porModulo[0];
    const destaqueModulo = moduloTopo
      ? `${moduloTopo.modulo} (${moduloTopo.probAtrasoPct}% de risco em ${moduloTopo.ocorrencias} ${moduloTopo.ocorrencias === 1 ? 'item' : 'itens'})`
      : prob.markov.tipoMaiorRisco;
    conteudo.push(h1('Previsão probabilística e análise de fluxo (Markov, Lei de Little e Monte Carlo)'));
    conteudo.push(tabela(
      ['Indicador', 'Leitura atual', 'Referência / Destaque'],
      [
        [
          { text: 'Risco de atraso (Markov)', bold: true, fontSize: 8 },
          { text: `${prob.markov.probAtrasoPct}% atraso · ${prob.markov.probEstouroPct}% estouro`, font: 'Maquina', fontSize: 8, color: prob.markov.probAtrasoPct >= 40 ? cores.vermelho : cores.tinta },
          { text: `Maior risco: ${higienizarTextoPdf(destaqueModulo)}`, fontSize: 8 },
        ],
        [
          { text: 'Ciclo médio (Lei de Little)', bold: true, fontSize: 8 },
          { text: `${casa(prob.impactoWip.cicloAtualDias)} d.u. (WIP ${prob.impactoWip.wipAtual})`, font: 'Maquina', fontSize: 8, color: prob.impactoWip.wipAtual > prob.impactoWip.wipMeta ? cores.vermelho : cores.verde },
          { text: `Na meta (WIP ${prob.impactoWip.wipMeta}): ${casa(prob.impactoWip.cicloMetaDias)} d.u. · vazão ${casa(prob.vazaoDiariaSistema)}/d.u.`, fontSize: 8 },
        ],
        [
          { text: 'Janela de entrega (Monte Carlo)', bold: true, fontSize: 8 },
          { text: `P85: ${prob.cenarioAtivo.p85} entregas · P50: ${prob.cenarioAtivo.p50}`, font: 'Maquina', fontSize: 8 },
          { text: `${prob.cenarioAtivo.rotulo} (${prob.cenarioAtivo.diasUteis} d.u.) · ${prob.chanceEscopoPct}% de cumprir escopo`, fontSize: 8 },
        ],
      ],
      [118, 128, '*'],
    ));
    conteudo.push(
      { text: higienizarTextoPdf(`Markov: ${prob.explicacao.cadeiaMarkov}`), fontSize: 8.5, color: cores.suave, margin: [0, 0, 0, 3] },
      { text: higienizarTextoPdf(`Lei de Little: ${prob.explicacao.leiDeLittle}`), fontSize: 8.5, color: cores.suave, margin: [0, 0, 0, 3] },
      { text: higienizarTextoPdf(`Monte Carlo: ${prob.explicacao.monteCarlo}`), fontSize: 8.5, color: cores.suave, margin: [0, 0, 0, 8] },
    );
    if (prob.cenarios.length)
    {
      conteudo.push(tabela(
        ['Cenário de calendário', 'Dias úteis', 'P85 (seguro 85%)', 'P50 (mediana 50%)', 'P15 (otimista)'],
        prob.cenarios.map((c) => [
          { text: higienizarTextoPdf(`${c.rotulo}${c.subtitulo ? ` (${c.subtitulo})` : ''}`), fontSize: 7.5, bold: c.ativo },
          direita(`${c.diasUteis} d.u.`, { font: 'Maquina', fontSize: 7.5 }),
          direita(`${c.p85} entregas`, { font: 'Maquina', fontSize: 7.5, bold: true }),
          direita(`${c.p50} entregas`, { font: 'Maquina', fontSize: 7.5 }),
          direita(`${c.p15} entregas`, { font: 'Maquina', fontSize: 7.5 }),
        ]),
        ['*', 52, 72, 72, 64],
      ));
    }
  }

  const doc: TDocumentDefinitions = {
    pageSize: 'A4',
    pageMargins: [70, 62, 56, 54],
    defaultStyle: { font: 'Texto', fontSize: 10, color: cores.tinta, lineHeight: 1.35 },
    footer: (pagina, total) => ({
      margin: [70, 14, 56, 0],
      text: `${pagina} / ${total}`,
      alignment: 'right',
      fontSize: 8,
      color: cores.suave,
    }),
    content: conteudo,
  };

  const projetoSlug = espelho.projeto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toUpperCase() || 'PROJETO';
  const nome = `Acompanhamento-${projetoSlug}-${dataParaArquivo(espelho.semana)}-a-${dataParaArquivo(espelho.sexta)}.pdf`;
  await pdfMake.createPdf(higienizarDocumentoPdf(doc)).download(nome);
}
