import type { Workbook, Worksheet } from 'exceljs';
import type { AnaliseSemanaCategoria } from '../governanca/classificacao.ts';

const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const COR = {
  cabecalho: 'FF1C2420',
  textoCabecalho: 'FFFFFFFF',
  total: 'FFE7EEE9',
  zebra: 'FFF4F6F4',
  titulo: 'FF1C2420',
  suave: 'FF5E6862',
  alertaFundo: 'FFFCE8E6',
  alertaTexto: 'FF8E3A32',
  inclusaoFundo: 'FFE7F3EC',
  inclusaoTexto: 'FF1E6A44',
  saidaFundo: 'FFF3F4F6',
  saidaTexto: 'FF4B5563',
};

const FORMATO_HORAS = '#,##0.0';

export interface MetadadosExcelSemana
{
  titulo: string;
  projeto: string;
  periodo: string;
  elaboradoPor?: string | undefined;
  destinatario?: string | undefined;
  situacao?: string | undefined;
  semana: string;
  fim?: string | undefined;
}

function aplicarCabecalho(ws: Worksheet, linha: number, titulos: string[]): void
{
  titulos.forEach((texto, idx) =>
  {
    const celula = ws.getCell(linha, idx + 1);
    celula.value = texto;
    celula.font = { bold: true, color: { argb: COR.textoCabecalho }, size: 10 };
    celula.alignment = { horizontal: idx === 0 ? 'left' : 'center', vertical: 'middle', wrapText: true };
    celula.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR.cabecalho } };
  });
  ws.getRow(linha).height = 24;
}

function aplicarTituloAba(ws: Worksheet, titulo: string, subtitulo: string, colunas: number): void
{
  ws.getCell('A1').value = titulo;
  ws.getCell('A1').font = { bold: true, size: 14, color: { argb: COR.titulo } };
  ws.mergeCells(1, 1, 1, colunas);
  ws.getCell('A2').value = subtitulo;
  ws.getCell('A2').font = { italic: true, size: 10, color: { argb: COR.suave } };
  ws.mergeCells(2, 1, 2, colunas);
  ws.getRow(1).height = 22;
  ws.getRow(2).height = 18;
}

function abaResumoPorPessoa(wb: Workbook, analise: AnaliseSemanaCategoria, meta: MetadadosExcelSemana): void
{
  const ws = wb.addWorksheet('Resumo por Pessoa');
  const colunas = [
    'Pessoa',
    'Capacidade (h)',
    'Suporte (h)',
    'Ajustes (h)',
    'Sistema (h)',
    'Total alocado (h)',
    'Tempo hábil restante (h)',
    'Qtd. Suporte',
    'Qtd. Ajustes',
    'Qtd. Sistema',
    'Total demandas',
  ];
  const detalhes = [
    meta.projeto,
    meta.periodo,
    meta.elaboradoPor ? `Elaborado por: ${meta.elaboradoPor}` : '',
    meta.situacao ? `Situação: ${meta.situacao}` : '',
  ].filter(Boolean).join(' · ');
  aplicarTituloAba(ws, meta.titulo || 'Resumo por Pessoa', detalhes, colunas.length);

  const linhaCabecalho = 4;
  aplicarCabecalho(ws, linhaCabecalho, colunas);

  let linha = linhaCabecalho + 1;
  analise.pessoas.forEach((p, idx) =>
  {
    const row = ws.getRow(linha);
    row.values = [
      p.nome,
      p.capacidade,
      p.horasSuporte,
      p.horasAjustes,
      p.horasSistema,
      p.horasAlocadas,
      p.tempoHabilRestante,
      p.qtdSuporte,
      p.qtdAjustes,
      p.qtdSistema,
      p.totalDemandas,
    ];
    for (let col = 2; col <= 7; col++)
    {
      row.getCell(col).numFmt = FORMATO_HORAS;
      row.getCell(col).alignment = { horizontal: 'right', vertical: 'middle' };
    }
    for (let col = 8; col <= 11; col++)
    {
      row.getCell(col).alignment = { horizontal: 'center', vertical: 'middle' };
    }
    if (idx % 2 === 1)
    {
      for (let col = 1; col <= colunas.length; col++)
      {
        row.getCell(col).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR.zebra } };
      }
    }
    if (p.tempoHabilRestante < 0)
    {
      const celulaTempo = row.getCell(7);
      celulaTempo.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR.alertaFundo } };
      celulaTempo.font = { bold: true, color: { argb: COR.alertaTexto } };
    }
    linha++;
  });

  const t = analise.totais;
  const totalRow = ws.getRow(linha);
  totalRow.values = [
    'Total da equipe',
    t.capacidade,
    t.horasSuporte,
    t.horasAjustes,
    t.horasSistema,
    t.horasAlocadas,
    t.tempoHabilRestante,
    t.qtdSuporte,
    t.qtdAjustes,
    t.qtdSistema,
    t.totalDemandas,
  ];
  for (let col = 1; col <= colunas.length; col++)
  {
    const cell = totalRow.getCell(col);
    cell.font = { bold: true, color: { argb: COR.titulo } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR.total } };
    if (col >= 2 && col <= 7)
    {
      cell.numFmt = FORMATO_HORAS;
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    }
    else if (col >= 8)
    {
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    }
  }

  ws.views = [{ state: 'frozen', ySplit: linhaCabecalho }];
  [24, 15, 13, 13, 13, 16, 22, 13, 13, 13, 15].forEach((w, i) =>
  {
    ws.getColumn(i + 1).width = w;
  });
}

function abaDemandasPorCategoria(wb: Workbook, analise: AnaliseSemanaCategoria, meta: MetadadosExcelSemana): void
{
  const ws = wb.addWorksheet('Demandas por Categoria');
  const colunas = [
    'Categoria',
    'Card',
    'Demanda',
    'Responsável',
    'Prioridade',
    'Status',
    'Horas (h)',
    'Prazo',
    'Tipo / Sistema (CSV)',
  ];
  aplicarTituloAba(
    ws,
    'Demandas por Categoria (Suporte · Ajustes · Sistema)',
    `${meta.projeto} · ${meta.periodo} · ${analise.demandas.length} demandas abertas`,
    colunas.length,
  );

  const linhaCabecalho = 4;
  aplicarCabecalho(ws, linhaCabecalho, colunas);

  let linha = linhaCabecalho + 1;
  if (!analise.demandas.length)
  {
    ws.getCell(linha, 1).value = 'Nenhuma demanda aberta nesta leitura.';
    ws.getCell(linha, 1).font = { italic: true, color: { argb: COR.suave } };
  }
  else
  {
    analise.demandas.forEach((d, idx) =>
    {
      const row = ws.getRow(linha);
      row.values = [
        d.categoriaLabel,
        d.codigo,
        d.titulo,
        d.responsavel,
        d.prioridade,
        d.status,
        d.horas,
        d.prazo,
        d.sistema,
      ];
      row.getCell(1).font = { bold: true };
      row.getCell(7).numFmt = FORMATO_HORAS;
      row.getCell(7).alignment = { horizontal: 'right', vertical: 'middle' };
      row.getCell(8).alignment = { horizontal: 'center', vertical: 'middle' };
      if (idx % 2 === 1)
      {
        for (let col = 1; col <= colunas.length; col++)
        {
          row.getCell(col).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR.zebra } };
        }
      }
      linha++;
    });
  }

  ws.autoFilter = {
    from: { row: linhaCabecalho, column: 1 },
    to: { row: Math.max(linhaCabecalho, linha - 1), column: colunas.length },
  };
  ws.views = [{ state: 'frozen', ySplit: linhaCabecalho }];
  [14, 14, 46, 22, 14, 16, 12, 12, 20].forEach((w, i) =>
  {
    ws.getColumn(i + 1).width = w;
  });
}

function abaMovimentacoes(wb: Workbook, analise: AnaliseSemanaCategoria, meta: MetadadosExcelSemana): void
{
  const ws = wb.addWorksheet('Movimentações');
  const colunas = [
    'Movimentação',
    'Card',
    'Demanda',
    'Categoria',
    'Responsável',
    'Prioridade',
    'Horas (h)',
    'Prazo',
    'Detalhe',
  ];
  const sub = analise.temBaseAnterior
    ? `${meta.projeto} · ${meta.periodo} · ${analise.inclusoes.length} inclusões e ${analise.exclusoes.length} exclusões/saídas`
    : `${meta.projeto} · ${meta.periodo} · Sem foto anterior para comparar inclusões`;
  aplicarTituloAba(ws, 'Movimentações da Semana', sub, colunas.length);

  const linhaCabecalho = 4;
  aplicarCabecalho(ws, linhaCabecalho, colunas);

  let linha = linhaCabecalho + 1;
  if (!analise.movimentacoes.length)
  {
    ws.getCell(linha, 1).value = analise.temBaseAnterior
      ? 'Nenhuma inclusão ou exclusão registrada entre a leitura anterior e esta semana.'
      : 'Importe uma leitura anterior para comparar inclusões e exclusões da semana.';
    ws.getCell(linha, 1).font = { italic: true, color: { argb: COR.suave } };
  }
  else
  {
    for (const m of analise.movimentacoes)
    {
      const row = ws.getRow(linha);
      row.values = [
        m.tipoLabel,
        m.codigo,
        m.titulo,
        m.categoriaLabel,
        m.responsavel,
        m.prioridade,
        m.horas,
        m.prazo,
        m.detalhe,
      ];
      const celTipo = row.getCell(1);
      celTipo.font = { bold: true, color: { argb: m.tipo === 'inclusao' ? COR.inclusaoTexto : COR.saidaTexto } };
      celTipo.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: m.tipo === 'inclusao' ? COR.inclusaoFundo : COR.saidaFundo } };
      row.getCell(7).numFmt = FORMATO_HORAS;
      row.getCell(7).alignment = { horizontal: 'right', vertical: 'middle' };
      row.getCell(8).alignment = { horizontal: 'center', vertical: 'middle' };
      linha++;
    }
  }

  ws.autoFilter = {
    from: { row: linhaCabecalho, column: 1 },
    to: { row: Math.max(linhaCabecalho, linha - 1), column: colunas.length },
  };
  ws.views = [{ state: 'frozen', ySplit: linhaCabecalho }];
  [18, 14, 44, 14, 22, 14, 12, 12, 22].forEach((w, i) =>
  {
    ws.getColumn(i + 1).width = w;
  });
}

export async function gerarXlsxSemana(analise: AnaliseSemanaCategoria, meta: MetadadosExcelSemana): Promise<Blob>
{
  const modulo = await import('exceljs');
  const ExcelJS = modulo.default ?? modulo;
  const wb = new ExcelJS.Workbook();
  wb.creator = meta.elaboradoPor?.trim() || 'Supervisão';
  wb.created = new Date();
  abaResumoPorPessoa(wb, analise, meta);
  abaDemandasPorCategoria(wb, analise, meta);
  abaMovimentacoes(wb, analise, meta);
  const buffer = await wb.xlsx.writeBuffer();
  return new Blob([buffer], { type: TIPO_XLSX });
}

function dataParaArquivo(iso?: string): string
{
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return '';
  return `${iso.slice(8, 10)}-${iso.slice(5, 7)}`;
}

export async function baixarXlsxSemana(analise: AnaliseSemanaCategoria, meta: MetadadosExcelSemana): Promise<void>
{
  const blob = await gerarXlsxSemana(analise, meta);
  const projeto = meta.projeto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toUpperCase() || 'PROJETO';
  const inicio = dataParaArquivo(meta.semana);
  const fim = dataParaArquivo(meta.fim);
  const sufixo = inicio && fim ? `${inicio}-a-${fim}` : inicio || meta.semana;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Acompanhamento-${projeto}-${sufixo}.xlsx`;
  link.click();
  URL.revokeObjectURL(url);
}
