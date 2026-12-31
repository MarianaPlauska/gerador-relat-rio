import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { agruparConfirmacoes, gerarResumoExecutivoPadrao } from './resumoExecutivo.ts';
import { gerarParecerAgente } from './agenteDecisao.ts';
import { gerarNomeArquivoPdfDossie, montarPdfDossie, partirSemViuva, SECOES_PDF_PADRAO, textoSeguroPdfDossie, type OpcoesPdfDossie } from './exportarPdfDossie.ts';
import { criarItensBaselineDevKitu } from './parserAvantExpandido.ts';
import { ARQUIVOS_FONTE_PDF, bytesParaBase64, problemasDaCena, type FontesPdf } from './pdfVetorial/index.ts';
import { EQUIPE_PADRAO_DEV, PARAMETROS_SIMULACAO_PADRAO, type DossieVivo } from './typesDossie.ts';

const fontes = Object.fromEntries(
  ARQUIVOS_FONTE_PDF.map(({ arquivo }) => [arquivo, bytesParaBase64(new Uint8Array(readFileSync(`static/fonts/pdf/${arquivo}`)))]),
) as FontesPdf;

function dossieBase(): DossieVivo
{
  const { mapaItens, ordemCodigos } = criarItensBaselineDevKitu(PARAMETROS_SIMULACAO_PADRAO);
  return {
    id: 'teste',
    titulo: 'Dossiê Executivo DEV/KITU — Dezembro',
    periodo: 'Dez/2026 a Mar/2027',
    projeto: 'DEV/KITU',
    dataReferencia: '2026-12-11',
    versaoAtual: 'v0.2',
    parametros: PARAMETROS_SIMULACAO_PADRAO,
    narrativaExecutiva: { abertura: '', diretrizesAplicadas: ['11/12/2026: mover DEV-176 — 1 TRI (MPlauska)'] },
    equipe: EQUIPE_PADRAO_DEV,
    itens: mapaItens,
    ordemCodigos,
    criadoEm: '2026-12-11T10:00:00Z',
    updatedAt: '2026-12-11T10:00:00Z',
    updatedBy: 'MPlauska',
  };
}

const TITULO_LONGO = 'Demanda com um título bastante comprido que precisa ser reduzido sem quebrar nenhuma palavra no meio da coluna do quadro';

async function gerar(preparar: (dossie: DossieVivo) => void = () => undefined, extras: Partial<OpcoesPdfDossie> = {})
{
  const { jsPDF } = await import('jspdf');
  const dossie = dossieBase();
  preparar(dossie);
  const parecer = gerarParecerAgente(dossie);
  return montarPdfDossie(jsPDF, fontes, {
    dossie,
    parecer,
    resumoExibido: 'Dezembro passa do teto seguro — decisão hoje.',
    itensOrdenados: dossie.ordemCodigos.map((c) => dossie.itens[c]!),
    profundidade: 'completa',
    ...extras,
  }, false);
}

describe('exportarPdfDossie (higiene de texto e nome de arquivo)', () =>
{
  it('elimina travessões, meias-riscas e símbolos fora do conjunto PDF preservando acentos do português', () =>
  {
    const limpo = textoSeguroPdfDossie('Dossiê DEV/KITU — Dezembro/2026 – ⚑ Votação eletrônica → ≥ 85% por MPlauska');
    expect(limpo).not.toMatch(/[—–→≥≤⚑🚩]/);
    expect(limpo).toContain('Votação eletrônica');
    expect(limpo).toContain('>= 85%');
    expect(limpo).toContain('Mariana Coutinho');
    expect(limpo).not.toContain('MPlauska');
  });

  it('gera nome de arquivo .pdf determinístico e limpo', () =>
  {
    expect(gerarNomeArquivoPdfDossie({ projeto: 'DEV/KITU', versaoAtual: 'v1.2', dataReferencia: '2026-12-08' }))
      .toBe('dossie-executivo-dev-kitu-v1.2-2026-12-08.pdf');
  });
});

describe('auditoria do stream PDF', () =>
{
  it('os 4 gráficos saem como vetor (re, f, S) com texto (BT, Tj) nas páginas certas', async () =>
  {
    const { doc, paginasGraficos } = await gerar();
    const paginas = (doc as unknown as { internal: { pages: string[][] } }).internal.pages;
    for (const grafico of ['capacidade', 'linhaTempo', 'gantt', 'kanban'] as const)
    {
      expect(paginasGraficos[grafico].length, grafico).toBeGreaterThan(0);
      for (const n of paginasGraficos[grafico])
      {
        const conteudo = paginas[n]!.join('\n');
        expect(conteudo, `${grafico} re`).toMatch(/ re\n/);
        expect(conteudo, `${grafico} f`).toMatch(/\nf\n/);
        expect(conteudo, `${grafico} S`).toMatch(/\nS\n/);
        expect(conteudo, `${grafico} BT`).toMatch(/\nBT\n/);
        expect(conteudo, `${grafico} Tj`).toMatch(/ Tj\n/);
      }
    }
  });

  it('retrato na página 1, paisagem nos gráficos 2 a 4 e retrato no fechamento', async () =>
  {
    const { doc, paginasGraficos } = await gerar();
    const paisagem = (n: number) =>
    {
      doc.setPage(n);
      return doc.internal.pageSize.getWidth() > doc.internal.pageSize.getHeight();
    };
    expect(doc.getNumberOfPages()).toBeLessThanOrEqual(5);
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(4);
    expect(paginasGraficos.capacidade.every((n) => !paisagem(n))).toBe(true);
    for (const n of [...paginasGraficos.linhaTempo, ...paginasGraficos.gantt, ...paginasGraficos.kanban]) expect(paisagem(n)).toBe(true);
    expect(paisagem(doc.getNumberOfPages())).toBe(false);
  });

  it('mostra o nome das tarefas na capacidade e nas decisões, com dias inteiros', async () =>
  {
    const { textos, cenas } = await gerar((dossie) =>
    {
      for (const item of Object.values(dossie.itens)) item.titulo = `Nome${item.codigo.slice(4)}`;
    });
    const capacidade = cenas.find((c) => c.id === 'capacidade')!.prims.flatMap((p) => p.t === 'text' ? [p.texto] : []);
    expect(capacidade.filter((t) => /^(?:DEV|SST)-(\d+) Nome\1 · [\d,]+ h$/.test(t)).length).toBeGreaterThan(3);
    const decisoes = textos.slice(textos.indexOf('Por que decidimos assim'), textos.findIndex((t) => t.endsWith('Plano de ação')));
    const comNome = decisoes.flatMap((t, i) => /^(?:DEV|SST)-(\d+) Nome\1$/.test(t) ? [decisoes[i + 1]] : []);
    expect(comNome.length).toBeGreaterThan(3);
    for (const prazo of comNome) expect(prazo).toMatch(/^(?:(?:Até|Venceu|Era) )?\d{2}\/\d{2}$|^Sem data$/);
    expect(textos).toContain('28 dias');
    expect(textos).toContain('cerca de 20 dias');
  });

  it.each([[27, 5], [35, 6]])('Tabela completa com %i demandas ocupa 1 página e o PDF fica em até %i', async (quantidade, limite) =>
  {
    expect(SECOES_PDF_PADRAO.tabela).toBe(false);
    const { doc, textosPorPagina } = await gerar((dossie) =>
    {
      const modelo = dossie.itens['DEV-343']!;
      dossie.itens = {};
      dossie.ordemCodigos = [];
      for (let i = quantidade - 1; i >= 0; i--)
      {
        const codigo = `DEV-${String(95 + i).padStart(3, '0')}`;
        dossie.itens[codigo] = {
          ...modelo,
          codigo,
          numeroUnico: 95 + i,
          titulo: TITULO_LONGO,
          responsavel: EQUIPE_PADRAO_DEV[i % EQUIPE_PADRAO_DEV.length]!.nome,
          ondaPlanejada: (['DEZ', 'DEZ', 'VIRADA', 'MEIO_JAN', 'Q1'] as const)[i % 5]!,
        };
        dossie.ordemCodigos.push(codigo);
      }
    }, { secoes: { tabela: true } });
    const daTabela = textosPorPagina.filter((textos) => textos.includes('Tabela completa'));
    expect(daTabela).toHaveLength(1);
    const celulas = daTabela[0]!.slice(daTabela[0]!.indexOf('Tabela completa') + 1);
    expect(celulas.slice(0, 6)).toEqual(['Código', 'Demanda', 'Janela', 'Responsável', 'Prazo', 'Horas']);
    expect(celulas).toHaveLength((quantidade + 1) * 6);
    for (const prazo of celulas.filter((_, i) => i >= 6 && i % 6 === 4)) expect(prazo).toMatch(/^(?:(?:Até|Venceu|Era) )?\d{2}\/\d{2}$|^Sem data$/);
    const codigos = celulas.filter((_, i) => i >= 6 && i % 6 === 0);
    expect(codigos).toEqual(Array.from({ length: quantidade }, (_, i) => `DEV-${String(95 + i).padStart(3, '0')}`));
    for (const titulo of celulas.filter((_, i) => i >= 6 && i % 6 === 1))
    {
      expect(titulo).toMatch(/\.\.\.$/);
      expect(`${TITULO_LONGO} `.startsWith(`${titulo.slice(0, -3)} `), titulo).toBe(true);
    }
    expect(doc.getNumberOfPages()).toBeLessThanOrEqual(limite);
  });

  it('confirmações da gestão seguem a edição e somem quando vazias ou ocultas', async () =>
  {
    const titulo = 'Confirmações pendentes da gestão';
    const base = gerarResumoExecutivoPadrao(dossieBase());
    const { textos } = await gerar(undefined, { resumoExecutivo: { ...base, confirmacoesGestao: ['Fechar data com o Marzano.'] } });
    expect(textos).toContain(titulo);
    expect(textos).toContain('Fechar data com o Marzano.');
    expect((await gerar(undefined, { resumoExecutivo: { ...base, confirmacoesGestao: [] } })).textos).not.toContain(titulo);
    expect((await gerar(undefined, { resumoExecutivo: { ...base, ocultarConfirmacoesPdf: true } })).textos).not.toContain(titulo);
  });

  it('diretrizes e anotações entram uma por linha e somem quando vazias', async () =>
  {
    const { textos } = await gerar((dossie) =>
    {
      dossie.narrativaExecutiva.diretrizesSupervisao = 'Suporte crítico passa na frente';
      dossie.narrativaExecutiva.observacoesGestao = '- Fechar o escopo até sexta\n\nRever a meta em fevereiro';
    });
    const depois = textos.slice(textos.indexOf('Diretrizes da supervisão'));
    expect(depois.slice(0, 5)).toEqual(['Diretrizes da supervisão', 'Suporte crítico passa na frente', 'Anotações e combinados', 'Fechar o escopo até sexta', 'Rever a meta em fevereiro']);
    const vazio = (await gerar()).textos;
    expect(vazio).not.toContain('Diretrizes da supervisão');
    expect(vazio).not.toContain('Anotações e combinados');
  });

  it('só a tarefa com texto escrito entra no detalhe das tarefas', async () =>
  {
    let codigo = '';
    const { textos } = await gerar((dossie) =>
    {
      codigo = dossie.ordemCodigos[0]!;
      dossie.itens[codigo] = { ...dossie.itens[codigo]!, descricao: 'Texto longo que fica só no sistema', textoPdf: 'Primeira linha do texto\nSegunda linha do texto' };
    });
    const inicio = textos.findIndex((t) => /^\d+\. Detalhe das tarefas$/.test(t));
    expect(inicio).toBeGreaterThan(0);
    expect(textos[inicio + 1]).toContain(codigo);
    expect(textos).toContain('Segunda linha do texto');
    expect(textos.join(' ')).not.toContain('Texto longo que fica só no sistema');
    expect((await gerar()).textos.join(' ')).not.toContain('Detalhe das tarefas');
  });

  it('confirmações iguais viram uma linha com os códigos juntos', async () =>
  {
    const linhas = agruparConfirmacoes([
      'DEV-901: confirmar compromisso de dezembro e data de entrega.',
      'DEV-901: confirmar responsável externo e data limite do bloqueio.',
      'Fechar data com a área.',
      'DEV-902: confirmar responsável externo e data limite do bloqueio.',
    ]);
    expect(linhas).toEqual([
      'Confirmar compromisso de dezembro e data de entrega: DEV-901.',
      'Confirmar responsável externo e data limite do bloqueio: DEV-901, DEV-902.',
      'Fechar data com a área.',
    ]);
    expect(agruparConfirmacoes(linhas)).toEqual(linhas);
    const { textos } = await gerar(undefined, { resumoExecutivo: { ...gerarResumoExecutivoPadrao(dossieBase()), confirmacoesGestao: linhas } });
    expect(textos).toContain('DEV-901, DEV-902.');
  });

  it('motivo da página 4 não repete a anotação crua da reunião', async () =>
  {
    const { textos } = await gerar((dossie) =>
    {
      for (const item of Object.values(dossie.itens)) item.notaDecisao = 'Anotação da gestão: "Douglas: DEV-045 (Vacinas) COLOCAR PARA FIM DE JANEIRO".';
    });
    const texto = textos.join(' ');
    expect(texto).not.toMatch(/Anotação da gestão|COLOCAR PARA/);
    expect(texto).toMatch(/conforme alinhamento da gestão/i);
  });

  it('lista cancelados e prorrogados com a situação', async () =>
  {
    expect((await gerar()).textos.join(' ')).not.toContain('Cancelados e prorrogados');
    let codigos: string[] = [];
    const { textos } = await gerar((dossie) =>
    {
      codigos = dossie.ordemCodigos.slice(0, 2);
      dossie.itens[codigos[0]!] = { ...dossie.itens[codigos[0]!]!, situacao: 'cancelada', concluida: false };
      dossie.itens[codigos[1]!] = { ...dossie.itens[codigos[1]!]!, situacao: 'prorrogada', concluida: false };
    });
    const texto = textos.join(' ');
    expect(texto).toContain('Cancelados e prorrogados (2)');
    expect(texto).toMatch(new RegExp(`${codigos[0]} .*Cancelada`));
    expect(texto).toMatch(new RegExp(`${codigos[1]} .*Prorrogada`));
  });

  it('sem imagem raster, sem travessão, sem MPlauska e com fonte TTF embutida', async () =>
  {
    const { doc, textos, cenas, textosPorPagina } = await gerar();
    const bruto = doc.output();
    expect(bruto).not.toMatch(/\/Subtype\s*\/Image/);
    expect(bruto).not.toMatch(/\/XObject\s*<<\s*\/[A-Za-z]/);
    expect(bruto).toMatch(/\/FontFile2/);
    expect(bruto).toMatch(/SourceSans3/);
    const cmap = [...bruto.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)].map((m) => m[1]).join('');
    expect(cmap).not.toMatch(/<201[34]>/);
    expect(textos.join(' ')).not.toMatch(/[—–]|MPlauska/);
    expect(textos.join(' ')).toContain('Elaborado por Mariana Coutinho');
    expect(textosPorPagina.at(-1)!.length).toBeGreaterThan(3);
    expect(partirSemViuva(['a', 'b', 'c', 'd', 'e'], 4)).toEqual([['a', 'b', 'c', 'd', 'e']]);
    for (const c of cenas) expect(problemasDaCena(c), c.id).toEqual([]);
  });
});
