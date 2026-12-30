import { scaleLinear, scaleTime } from 'd3-scale';
import { classificarPrioridade, cabeAoResponsavel } from '../agenteDecisao.ts';
import { tituloLimpoDemanda } from '../guiaDossie.ts';
import { calendarioDe, descreverDiaNaoUtilBrRj, formatarDataBrDossie, somarDiasIsoDossie, somarDiasUteisDossie } from '../parserAvantExpandido.ts';
import { itemCanceladoOuProrrogado, itemForaDaCargaAtiva, type ItemDossie } from '../typesDossie.ts';
import {
  estimarLargura,
  limparTextoCena,
  OPACIDADE_SECUNDARIA,
  PALETA_IMPRESSAO as P,
  quebrarTexto,
  truncarPorPalavra,
  truncarTexto,
  type Cena,
  type CorImpressao,
  type Primitiva,
} from './cena.ts';
import {
  cargaPorPessoaNaJanela,
  CORES_ONDA,
  dependenciasDoItem,
  horasProjetadas,
  janelasDasOndas,
  ondaExecutivaDoItem,
  ORDEM_ONDAS_EXECUTIVAS,
  primeiroNome,
  problemaDeData,
  resumirOndas,
  rotulosDasOndas,
  terceiroDoItem,
  type DossiePdf,
  type OndaExecutiva,
} from './ondas.ts';
import { periodoDoDossie } from '../periodoDossie.ts';
import { fmtHoras, type PessoaPeriodo } from '../analisePeriodo.ts';

const fmt = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const dataLocal = (iso: string) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
const ddmm = (iso: string) => formatarDataBrDossie(iso).slice(0, 5);
const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function texto(x: number, y: number, t: string, tam: number, extra: Partial<Extract<Primitiva, { t: 'text' }>> = {}): Primitiva
{
  return { t: 'text', x, y, texto: limparTextoCena(t), tam, ...extra };
}

export function faixasNaoUteis(
  inicio: string,
  fim: string,
  dossie: Pick<DossiePdf, 'parametros'>,
): Array<{ inicio: string; fim: string; rotulo: string }>
{
  const opcoes = calendarioDe(dossie.parametros);
  const faixas: Array<{ inicio: string; fim: string; rotulo: string }> = [];
  let dia = inicio;
  while (dia <= fim)
  {
    const motivo = descreverDiaNaoUtilBrRj(dia, opcoes);
    if (motivo && motivo !== 'Sábado' && motivo !== 'Domingo')
    {
      const ultima = faixas[faixas.length - 1];
      let ponte = ultima ? somarDiasIsoDossie(ultima.fim, 1) : '';
      while (ultima && ponte < dia && /Sábado|Domingo/.test(descreverDiaNaoUtilBrRj(ponte, opcoes) ?? '')) ponte = somarDiasIsoDossie(ponte, 1);
      if (ultima && ponte === dia) ultima.fim = dia;
      else faixas.push({ inicio: dia, fim: dia, rotulo: motivo.startsWith('Recesso') ? 'Recesso' : motivo });
    }
    dia = somarDiasIsoDossie(dia, 1);
  }
  return faixas;
}

function eixoTempo(
  prims: Primitiva[],
  x: (iso: string) => number,
  inicio: string,
  fim: string,
  yTopo: number,
  yBase: number,
  dataReferencia: string,
  dossie: Pick<DossiePdf, 'parametros'>,
  respiro = 0,
): void
{
  for (const f of faixasNaoUteis(inicio, fim, dossie))
  {
    const x0 = x(f.inicio);
    const x1 = x(somarDiasIsoDossie(f.fim, 1));
    prims.push({ t: 'rect', x: x0, y: yTopo, w: Math.max(1.5, x1 - x0), h: yBase - yTopo, fill: P.estrutura, op: 0.45 });
  }
  const xHoje = x(dataReferencia);
  // o eixo começa em hoje: o rótulo de hoje fica à esquerda e a data de segunda cede lugar ao nome do mês
  const meses: number[] = [];
  for (let d = inicio; d <= fim; d = somarDiasIsoDossie(d, 1)) if (d.endsWith('-01')) meses.push(x(d));
  const mesAntes = meses.find((m) => m < xHoje && m > xHoje - 80);
  const segundaCabe = (pos: number) => pos > xHoje + (mesAntes === undefined ? 12 : 90) && meses.every((m) => pos + 12 < m || pos - 12 > m + 32);
  let dia = inicio;
  let contadorSegunda = 0;
  while (dia <= fim)
  {
    const d = dataLocal(dia);
    const yData = yTopo - 16 - respiro;
    if (d.getDate() === 1)
    {
      prims.push({ t: 'line', x1: x(dia), y1: yTopo, x2: x(dia), y2: yBase, stroke: P.estrutura, sw: 0.8 });
      prims.push(texto(x(dia) + 4, yData, `${MESES[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`, 7.2, { peso: 'bold' }));
    }
    if (d.getDay() === 1)
    {
      if (contadorSegunda % 2 === 0 && segundaCabe(x(dia)))
      {
        prims.push({ t: 'line', x1: x(dia), y1: yData + 3, x2: x(dia), y2: yData + 8, stroke: P.tinta, sw: 0.5, op: OPACIDADE_SECUNDARIA });
        prims.push(texto(x(dia), yData, ddmm(dia), 6.4, { ancora: 'middle', op: OPACIDADE_SECUNDARIA }));
      }
      contadorSegunda += 1;
    }
    dia = somarDiasIsoDossie(dia, 1);
  }
  const yHoje = yTopo - 16 - respiro;
  prims.push({ t: 'line', x1: xHoje, y1: yTopo, x2: xHoje, y2: yBase, stroke: P.estouro, sw: 1, dash: [3, 2] });
  prims.push({ t: 'line', x1: xHoje, y1: yHoje + 3, x2: xHoje, y2: yHoje + 8, stroke: P.estouro, sw: 1, dash: [3, 2] });
  const rotuloHoje = `Hoje ${ddmm(dataReferencia)}`;
  prims.push(mesAntes === undefined
    ? texto(xHoje - 4, yHoje, rotuloHoje, 6.6, { ancora: 'end', peso: 'bold', cor: P.estouro })
    : texto(Math.max(xHoje + 4, mesAntes + 36), yHoje, rotuloHoje, 6.6, { peso: 'bold', cor: P.estouro }));
}

// Gráfico 1: capacidade por pessoa na janela de dezembro (planejável x reserva de suporte).
export function graficoCapacidade(dossie: DossiePdf, largura = 515): Cena
{
  const { diasUteis, pessoas } = cargaPorPessoaNaJanela(dossie);
  const janela = janelasDasOndas(dossie).DEZ;
  const reserva = dossie.parametros.reservaSuportePct;
  const colNome = 118;
  const colValor = 112;
  const alturaLinha = 48;
  const alturaTarefa = 10;
  const topo = 20;
  const maximo = Math.max(1, ...pessoas.map((p) => Math.max(p.capacidadeTotal, p.horas)));
  const x = scaleLinear().domain([0, maximo]).range([colNome, largura - colValor]);
  const prims: Primitiva[] = [
    texto(0, 9, `Janela de ${ddmm(janela.inicio)} a ${ddmm(janela.fim)}: ${diasUteis} dias úteis, já sem recesso e feriados`, 7.6, { op: OPACIDADE_SECUNDARIA }),
  ];

  let yPessoa = topo;
  for (const p of pessoas)
  {
    const y0 = yPessoa;
    const yBarra = y0 + 16;
    const hBarra = 18;
    prims.push(texto(0, yBarra + 7, truncarTexto(p.nome, colNome - 8, 9, 'bold'), 9, { peso: 'bold' }));
    prims.push(texto(0, yBarra + 17, `${fmt(p.horasSemanais)} h por semana`, 7, { op: OPACIDADE_SECUNDARIA }));

    prims.push({ t: 'rect', x: x(0), y: yBarra, w: x(p.capacidadeTotal) - x(0), h: hBarra, fill: P.fundo, stroke: P.estrutura, sw: 0.75 });
    prims.push({ t: 'rect', x: x(p.capacidadePlanejavel), y: yBarra, w: x(p.capacidadeTotal) - x(p.capacidadePlanejavel), h: hBarra, fill: P.estrutura, op: 0.55 });

    let acumulado = 0;
    const xCorte = x(p.capacidadePlanejavel);
    const larguraTarefa = (p.capacidadePlanejavel > 0 ? xCorte : largura) - colNome - 12;
    p.blocos.forEach((bloco, idx) =>
    {
      const ini = acumulado;
      const fim = acumulado + bloco.horas;
      acumulado = fim;
      const corBase: CorImpressao = bloco.tipo === 'p2' ? P.atencao : P.seguro;
      const pedacos: Array<[number, number, CorImpressao]> = [];
      if (ini < p.capacidadePlanejavel) pedacos.push([ini, Math.min(fim, p.capacidadePlanejavel), corBase]);
      if (fim > p.capacidadePlanejavel) pedacos.push([Math.max(ini, p.capacidadePlanejavel), fim, P.estouro]);
      for (const [a, b, cor] of pedacos)
      {
        const w = x(b) - x(a);
        prims.push({ t: 'rect', x: x(a), y: yBarra + 2, w: w > 1.6 ? w - 0.8 : w, h: hBarra - 4, fill: cor });
      }
      const largBloco = x(fim) - x(ini) - 0.8;
      if (largBloco >= estimarLargura(bloco.codigo, 6.2, 'bold', 'mono') + 6)
      {
        prims.push(texto(x(ini) + 3, yBarra + hBarra / 2 + 2.2, bloco.codigo, 6.2, { peso: 'bold', fonte: 'mono', cor: P.fundo }));
      }

      const yTarefa = yBarra + hBarra + 13 + idx * alturaTarefa;
      const horasTarefa = ` · ${fmt(bloco.horas)} h`;
      // estimarLargura superestima a fonte em cerca de 25%.
      const larguraTitulo = larguraTarefa * 1.25 - estimarLargura(horasTarefa, 7);
      const nomeTarefa = limparTextoCena(`${bloco.codigo} ${tituloLimpoDemanda(dossie.itens[bloco.codigo]?.titulo ?? '')}`);
      const nomeCurto = truncarPorPalavra(nomeTarefa, (trecho) => estimarLargura(trecho, 7) <= larguraTitulo);
      prims.push({ t: 'rect', x: colNome, y: yTarefa - 5, w: 5, h: 5, fill: fim > p.capacidadePlanejavel ? P.estouro : corBase });
      prims.push(texto(colNome + 8, yTarefa, `${nomeCurto}${horasTarefa}`, 7));
    });

    prims.push({ t: 'line', x1: xCorte, y1: yBarra - 3, x2: xCorte, y2: yBarra + hBarra + 3, stroke: P.tinta, sw: 1, dash: [3, 2] });
    const rotuloCorte = `Corte ${100 - reserva}%: ${fmt(p.capacidadePlanejavel)} h`;
    const largRotulo = estimarLargura(rotuloCorte, 6.6);
    const xRotulo = Math.min(Math.max(xCorte, colNome + largRotulo / 2), largura - colValor - largRotulo / 2);
    prims.push(texto(xRotulo, yBarra - 5, rotuloCorte, 6.6, { ancora: 'middle', op: OPACIDADE_SECUNDARIA }));

    const corPct: CorImpressao = p.ocupacaoPct > 100 ? P.estouro : p.ocupacaoPct >= 85 ? P.atencao : P.tinta;
    const xValor = largura - colValor + 10;
    prims.push(texto(xValor, yBarra + 7, `${fmt(p.horas)} h de ${fmt(p.capacidadePlanejavel)} h`, 8.4, { peso: 'bold' }));
    prims.push(texto(xValor, yBarra + 17, diasUteis ? `${p.ocupacaoPct}% do planejável` : 'sem dia útil na janela', 7.2, { cor: corPct, peso: corPct === P.tinta ? 'normal' : 'bold' }));
    yPessoa += alturaLinha + p.blocos.length * alturaTarefa;
  }

  const yLegenda = yPessoa + 6;
  const legenda: Array<{ tipo: 'bloco' | 'faixa' | 'traco'; cor: CorImpressao; op?: number; rotulo: string }> = [
    { tipo: 'bloco', cor: P.seguro, rotulo: `Dentro do planejável (${100 - reserva}% da jornada)` },
    { tipo: 'bloco', cor: P.estouro, rotulo: 'Acima do planejável: risco de atraso' },
    { tipo: 'bloco', cor: P.atencao, rotulo: 'Prazo futuro em execução: deveria estar pausado' },
    { tipo: 'faixa', cor: P.estrutura, op: 0.55, rotulo: `Reserva de suporte e imprevistos (${reserva}%)` },
    { tipo: 'traco', cor: P.tinta, rotulo: `Linha tracejada: corte de ${100 - reserva}% da jornada` },
  ];
  const colLegenda = largura / 2;
  legenda.forEach((l, i) =>
  {
    const lx = (i % 2) * colLegenda;
    const ly = yLegenda + Math.floor(i / 2) * 13;
    if (l.tipo === 'traco') prims.push({ t: 'line', x1: lx + 4, y1: ly - 1, x2: lx + 4, y2: ly + 8, stroke: l.cor, sw: 1, dash: [3, 2] });
    else prims.push({ t: 'rect', x: lx, y: ly, w: 9, h: 7, fill: l.cor, ...(l.op ? { op: l.op } : {}), ...(l.tipo === 'faixa' ? { stroke: P.estrutura, sw: 0.5 } : {}) });
    prims.push(texto(lx + 14, ly + 6.2, l.rotulo, 7.4));
  });

  return { id: 'capacidade', titulo: 'Capacidade por pessoa', largura, altura: yLegenda + Math.ceil(legenda.length / 2) * 13 + 4, prims };
}

// Gráfico da equipe: horas do período por pessoa, divididas entre projeto e suporte, com o esforço em aberto por cima.
export function graficoEquipe(equipe: PessoaPeriodo[], reservaPct: number, largura = 515): Cena
{
  const colNome = 128;
  const colValor = 128;
  const alturaLinha = 27;
  const hBarra = 12;
  const maximo = Math.max(1, ...equipe.map((p) => Math.max(p.horasPeriodo, p.horasAbertas)));
  const x = scaleLinear().domain([0, maximo]).range([colNome, largura - colValor]);
  const prims: Primitiva[] = [];
  equipe.forEach((p, i) =>
  {
    const yBarra = i * alturaLinha + 4;
    const barra = (de: number, ate: number, cor: CorImpressao, op = 1): void =>
    {
      const w = x(ate) - x(de);
      if (w > 0) prims.push({ t: 'rect', x: x(de), y: yBarra + 2, w: Math.max(0.6, w - 0.8), h: hBarra - 4, fill: cor, op });
    };
    prims.push(texto(0, yBarra + 5, truncarTexto(p.nome, colNome - 8, 8.4, 'bold'), 8.4, { peso: 'bold' }));
    prims.push(texto(0, yBarra + 14.5, `${p.abertas} em aberto · ${p.criticasAltas} críticas ou altas`, 6.8, { op: OPACIDADE_SECUNDARIA }));
    prims.push({ t: 'rect', x: x(0), y: yBarra, w: x(p.horasPeriodo) - x(0), h: hBarra, fill: P.fundo, stroke: P.estrutura, sw: 0.75 });
    prims.push({ t: 'rect', x: x(p.horasLivres), y: yBarra, w: x(p.horasPeriodo) - x(p.horasLivres), h: hBarra, fill: P.estrutura, op: 0.55 });
    barra(0, Math.min(p.horasAbertas, p.horasLivres), P.seguro);
    barra(p.horasLivres, p.horasAbertas, P.estouro);
    const acima = p.horasAbertas > p.horasLivres;
    prims.push(texto(largura - colValor + 10, yBarra + 5, `${fmtHoras(p.horasAbertas)}h de ${fmtHoras(p.horasLivres)}h livres`, 8, { peso: 'bold' }));
    prims.push(texto(largura - colValor + 10, yBarra + 14.5, acima ? `Passa em ${fmtHoras(p.horasAbertas - p.horasLivres)}h` : `Sobram ${fmtHoras(p.horasLivres - p.horasAbertas)}h`, 6.8, acima ? { peso: 'bold', cor: P.estouro } : { op: OPACIDADE_SECUNDARIA }));
  });
  const yLegenda = equipe.length * alturaLinha + 4;
  const legenda: Array<{ cor: CorImpressao; op?: number; borda?: boolean; rotulo: string }> = [
    { cor: P.seguro, rotulo: 'Em aberto' },
    { cor: P.estouro, rotulo: 'Acima do limite' },
    { cor: P.fundo, borda: true, rotulo: 'Livre para projetos' },
    { cor: P.estrutura, op: 0.55, borda: true, rotulo: `Suporte (${reservaPct}%)` },
  ];
  legenda.forEach((l, i) =>
  {
    const lx = colNome + i * 92;
    prims.push({ t: 'rect', x: lx, y: yLegenda, w: 8, h: 6, fill: l.cor, ...(l.op ? { op: l.op } : {}), ...(l.borda ? { stroke: P.estrutura, sw: 0.5 } : {}) });
    prims.push(texto(lx + 12, yLegenda + 5.6, l.rotulo, 7));
  });
  return { id: 'equipe', titulo: 'Horas da equipe no período', largura, altura: yLegenda + 10, prims };
}

interface BarraRaia
{
  item: ItemDossie;
  inicio: string;
  fim: string;
  raia: 0 | 1;
  colisao: boolean;
  atrasada: boolean;
}

// Item vencido e ainda aberto entra a partir de hoje, com a duração estimada pelas horas (horasPorDia na raia).
export function distribuirEmRaias(
  itens: ItemDossie[],
  dossie: Pick<DossiePdf, 'dataReferencia' | 'parametros'>,
  horasPorDia: number,
): { barras: BarraRaia[]; semData: string[] }
{
  const semData: string[] = [];
  const semDataItens: ItemDossie[] = [];
  const candidatas: Array<{ item: ItemDossie; inicio: string; fim: string; atrasada: boolean }> = [];
  const hoje = dossie.dataReferencia;
  for (const item of itens)
  {
    const ini = item.inicio ?? item.vencimento;
    const fimBruto = item.vencimento ?? item.inicio;
    if (!ini || !fimBruto)
    {
      semData.push(item.codigo);
      semDataItens.push(item);
      continue;
    }
    const atrasada = fimBruto < hoje;
    const inicio = ini < hoje ? hoje : ini;
    const dias = Math.min(15, Math.max(1, Math.ceil(horasProjetadas(item, dossie) / Math.max(0.5, horasPorDia))));
    const fim = atrasada ? somarDiasUteisDossie(inicio, dias - 1, dossie.parametros.incluirFeriadoRj) : fimBruto;
    candidatas.push({ item, inicio, fim, atrasada });
  }
  candidatas.sort((a, b) => a.inicio.localeCompare(b.inicio) || a.fim.localeCompare(b.fim));
  const fimRaia: [string, string] = ['', ''];
  const barras = candidatas.map((c) =>
  {
    const livre = fimRaia.findIndex((f) => f < c.inicio);
    const raia = (livre >= 0 ? livre : fimRaia[0] <= fimRaia[1] ? 0 : 1) as 0 | 1;
    fimRaia[raia] = c.fim > fimRaia[raia] ? c.fim : fimRaia[raia];
    return { ...c, raia, colisao: livre < 0 };
  });
  for (const item of semDataItens)
  {
    const raia = (fimRaia[0] <= fimRaia[1] ? 0 : 1) as 0 | 1;
    const inicio = fimRaia[raia]
      ? somarDiasUteisDossie(fimRaia[raia], 1, dossie.parametros.incluirFeriadoRj)
      : hoje;
    const dias = Math.min(15, Math.max(1, Math.ceil(horasProjetadas(item, dossie) / Math.max(0.5, horasPorDia))));
    const fim = somarDiasUteisDossie(inicio, dias - 1, dossie.parametros.incluirFeriadoRj);
    fimRaia[raia] = fim;
    barras.push({ item, inicio, fim, raia, colisao: false, atrasada: false });
  }
  return { barras, semData };
}

interface BarraComNome
{
  barra: BarraRaia;
  linha: number;
  x0: number;
  w: number;
  nome: string;
  xNome: number;
  ancora: 'start' | 'end';
}

// cada barra leva o nome ao lado; a que não couber na linha desce para a seguinte
function encaixarBarras(barras: BarraRaia[], x: (iso: string) => number, xMin: number, xMax: number): { colocadas: BarraComNome[]; linhas: number }
{
  const ocupado: Array<Array<[number, number]>> = [];
  const colocadas = barras.map((barra) =>
  {
    const x0 = x(barra.inicio);
    const w = Math.max(2, Math.min(xMax, x(somarDiasIsoDossie(barra.fim, 1))) - x0 - 0.8);
    const nome = truncarTexto(`${barra.item.codigo} ${tituloLimpoDemanda(barra.item.titulo)}`, 128, 6.4);
    const larguraNome = estimarLargura(nome, 6.4);
    const aDireita = x0 + w + 3 + larguraNome <= xMax || x0 - 3 - larguraNome < xMin;
    const faixa: [number, number] = aDireita ? [x0, x0 + w + 3 + larguraNome] : [x0 - 3 - larguraNome, x0 + w];
    let linha = ocupado.findIndex((usados) => usados.every(([a, b]) => faixa[1] + 5 <= a || faixa[0] - 5 >= b));
    if (linha < 0) linha = ocupado.push([]) - 1;
    ocupado[linha]!.push(faixa);
    return { barra, linha, x0, w, nome, xNome: aDireita ? x0 + w + 3 : x0 - 3, ancora: aDireita ? 'start' as const : 'end' as const };
  });
  return { colocadas, linhas: Math.max(1, ocupado.length) };
}

// Gráfico 2: linha do tempo por pessoa, com 2 sub-raias de trabalho simultâneo.
export function graficoLinhaTempo(dossie: DossiePdf, largura = 770): Cena
{
  const janelas = janelasDasOndas(dossie);
  const inicio = dossie.dataReferencia;
  const fim = janelas.Q1.fim;
  const colNome = 92;
  const topo = 48;
  const passoLinha = 12.5;
  const escala = scaleTime().domain([dataLocal(inicio), dataLocal(somarDiasIsoDossie(fim, 1))]).range([colNome, largura - 4]);
  const x = (iso: string) => escala(dataLocal(iso));
  const prims: Primitiva[] = [];

  for (const onda of ORDEM_ONDAS_EXECUTIVAS)
  {
    const j = janelas[onda];
    const x0 = x(j.inicio < inicio ? inicio : j.inicio);
    const x1 = x(somarDiasIsoDossie(j.fim, 1));
    const rotuloOnda = rotulosDasOndas(dossie)[onda];
    const larguraRotulo = estimarLargura(rotuloOnda, 6.8, 'bold');
    prims.push({ t: 'rect', x: x0, y: 22, w: Math.max(1, x1 - x0), h: 12, fill: CORES_ONDA[onda].cor, op: 0.22 * CORES_ONDA[onda].op + 0.1 });
    if (x1 - x0 >= larguraRotulo + 8) prims.push(texto(x0 + Math.max(4, (x1 - x0 - larguraRotulo) / 2), 30.5, rotuloOnda, 6.8, { peso: 'bold' }));
  }

  const semDataGeral: string[] = [];
  const pessoasDesenhadas: Array<{ pessoa: DossiePdf['equipe'][number]; y0: number; colocadas: BarraComNome[] }> = [];
  let yCursor = topo;
  for (const pessoa of dossie.equipe)
  {
    const itens = Object.values(dossie.itens).filter((i) => i.onda !== 'pausado_p2' && !itemCanceladoOuProrrogado(i) && cabeAoResponsavel(i.responsavel, pessoa.nome));
    const horasPorDia = (pessoa.horasSemanais * (1 - dossie.parametros.reservaSuportePct / 100)) / 5 / Math.max(1, dossie.parametros.limiteSimultaneasPorPessoa);
    const { barras, semData } = distribuirEmRaias(itens, dossie, horasPorDia);
    semDataGeral.push(...semData);
    const { colocadas, linhas } = encaixarBarras(barras, x, colNome, largura - 4);
    pessoasDesenhadas.push({ pessoa, y0: yCursor, colocadas });
    yCursor += Math.max(36, 10 + linhas * passoLinha);
  }
  const yBase = yCursor;
  eixoTempo(prims, x, inicio, fim, topo, yBase, dossie.dataReferencia, dossie, 22);

  for (const faixa of pessoasDesenhadas)
  {
    const { pessoa, y0, colocadas } = faixa;
    prims.push({ t: 'line', x1: 0, y1: y0, x2: largura, y2: y0, stroke: P.estrutura, sw: 0.75 });
    prims.push(texto(0, y0 + 16, primeiroNome(pessoa.nome), 9.2, { peso: 'bold' }));
    prims.push(texto(0, y0 + 27, `${colocadas.length} ${colocadas.length === 1 ? 'tarefa' : 'tarefas'}`, 6.8, { op: OPACIDADE_SECUNDARIA }));

    for (const { barra: b, linha, x0, w, nome, xNome, ancora } of colocadas)
    {
      const onda = ondaExecutivaDoItem(b.item, janelas);
      const yBarra = y0 + 6 + linha * passoLinha;
      prims.push({
        t: 'rect', x: x0, y: yBarra, w, h: 8, fill: CORES_ONDA[onda].cor, op: itemForaDaCargaAtiva(b.item) ? 0.35 : CORES_ONDA[onda].op, rx: 2,
        ...(b.colisao || b.atrasada ? { stroke: P.estouro, sw: 1.2, ...(b.atrasada ? { dash: [2, 1.5] } : {}) } : {}),
      });
      prims.push(texto(xNome, yBarra + 6.3, nome, 6.4, ancora === 'end' ? { ancora } : {}));
    }
  }
  prims.push({ t: 'line', x1: 0, y1: yBase, x2: largura, y2: yBase, stroke: P.estrutura, sw: 0.75 });

  const notas = [
    'Contorno vermelho: mais de 2 tarefas da mesma pessoa ao mesmo tempo. Tracejado: data que já passou, com o tempo estimado contado de hoje.',
    ...(semDataGeral.length ? [`Sem data no AVANT (fora da linha do tempo): ${semDataGeral.join(', ')}.`] : []),
  ];
  notas.forEach((n, i) => prims.push(texto(0, yBase + 14 + i * 11, n, 7.2, { op: OPACIDADE_SECUNDARIA })));

  return { id: 'linha-tempo', titulo: 'Linha do tempo por pessoa', largura, altura: yBase + 14 + notas.length * 11, prims };
}

// Gráfico 3: Gantt por onda, com coluna fixa de 230 pt e paginação acima de 22 linhas.
export function graficoGantt(dossie: DossiePdf, largura = 770, linhasPorPagina = 22): Cena[]
{
  const janelas = janelasDasOndas(dossie);
  const resumo = resumirOndas(dossie);
  const colEsq = 230;
  const topo = 34;
  const alturaLinha = 17;
  const alturaGrupo = 16;
  const inicio = somarDiasIsoDossie(dossie.dataReferencia, -7);
  const fim = janelas.Q1.fim;
  const escala = scaleTime().domain([dataLocal(inicio), dataLocal(somarDiasIsoDossie(fim, 1))]).range([colEsq + 6, largura - 6]);
  const x = (iso: string) => escala(dataLocal(iso < inicio ? inicio : iso > fim ? somarDiasIsoDossie(fim, 1) : iso));

  type Linha = { tipo: 'grupo'; onda: OndaExecutiva; continua: boolean } | { tipo: 'item'; item: ItemDossie };
  const paginas: Linha[][] = [];
  let atual: Linha[] = [];
  let itensNaPagina = 0;
  for (const r of resumo)
  {
    if (!r.itens.length) continue;
    atual.push({ tipo: 'grupo', onda: r.onda, continua: false });
    for (const item of r.itens)
    {
      if (itensNaPagina === linhasPorPagina)
      {
        paginas.push(atual);
        atual = [{ tipo: 'grupo', onda: r.onda, continua: true }];
        itensNaPagina = 0;
      }
      atual.push({ tipo: 'item', item });
      itensNaPagina += 1;
    }
  }
  if (atual.length) paginas.push(atual);

  return paginas.map((linhas, pagina) =>
  {
    const prims: Primitiva[] = [];
    const altura = topo + linhas.reduce((s, l) => s + (l.tipo === 'grupo' ? alturaGrupo : alturaLinha), 0);
    prims.push(texto(4, topo - 6, 'Demanda', 7, { peso: 'bold', op: OPACIDADE_SECUNDARIA }));
    prims.push(texto(colEsq - 4, topo - 6, 'Dono', 7, { peso: 'bold', ancora: 'end', op: OPACIDADE_SECUNDARIA }));
    eixoTempo(prims, x, inicio, fim, topo, altura, dossie.dataReferencia, dossie);

    const centroY = new Map<string, number>();
    const extremos = new Map<string, { x0: number; x1: number }>();
    let y = topo;
    for (const l of linhas)
    {
      if (l.tipo === 'grupo')
      {
        const r = resumo.find((g) => g.onda === l.onda)!;
        prims.push({ t: 'rect', x: 0, y, w: largura, h: alturaGrupo, fill: P.estrutura, op: 0.3 });
        prims.push({ t: 'rect', x: 0, y, w: 3, h: alturaGrupo, fill: CORES_ONDA[l.onda].cor, op: CORES_ONDA[l.onda].op });
        prims.push(texto(8, y + 11, `${rotulosDasOndas(dossie)[l.onda]}${l.continua ? ' (continuação)' : ''} · ${r.itens.length} ${r.itens.length === 1 ? 'demanda' : 'demandas'} · ${fmt(r.horas)} h`, 7.8, { peso: 'bold' }));
        y += alturaGrupo;
        continue;
      }
      const item = l.item;
      const onda = ondaExecutivaDoItem(item, janelas);
      const yMeio = y + alturaLinha / 2;
      prims.push(texto(4, yMeio + 2.6, item.codigo, 7, { fonte: 'mono', peso: 'bold' }));
      const dono = truncarTexto(primeiroNome(item.responsavel), 50, 7.2);
      prims.push(texto(colEsq - 4, yMeio + 2.6, dono, 7.2, { ancora: 'end', op: OPACIDADE_SECUNDARIA }));
      prims.push(texto(52, yMeio + 2.6, truncarTexto(tituloLimpoDemanda(item.titulo), colEsq - 52 - 4 - estimarLargura(dono, 7.2) - 8, 7.6), 7.6));

      const ini = item.inicio ?? item.vencimento;
      const fimItem = item.vencimento ?? item.inicio;
      let xFimTexto = colEsq + 8;
      if (ini && fimItem)
      {
        const x0 = x(ini);
        const x1 = Math.max(x0 + 2, x(somarDiasIsoDossie(fimItem < ini ? ini : fimItem, 1)));
        prims.push({ t: 'rect', x: x0, y: yMeio - 6, w: x1 - x0, h: 12, fill: CORES_ONDA[onda].cor, op: CORES_ONDA[onda].op, rx: 2 });
        centroY.set(item.codigo, yMeio);
        extremos.set(item.codigo, { x0, x1 });
        xFimTexto = x1 + 4;
      }
      else prims.push(texto(colEsq + 8, yMeio + 2.6, 'Sem data', 7, { op: OPACIDADE_SECUNDARIA }));

      if (problemaDeData(item, dossie))
      {
        prims.push(texto(xFimTexto, yMeio + 3, '!', 9, { peso: 'bold', cor: P.estouro }));
        xFimTexto += 7;
      }
      const terceiro = terceiroDoItem(item);
      if (terceiro) prims.push(texto(xFimTexto, yMeio + 2.6, `Dep. ${terceiro}`, 6.6, { cor: P.atencao, peso: 'bold' }));
      prims.push({ t: 'line', x1: 0, y1: y + alturaLinha, x2: largura, y2: y + alturaLinha, stroke: P.estrutura, sw: 0.4 });
      y += alturaLinha;
    }

    for (const l of linhas)
    {
      if (l.tipo !== 'item') continue;
      const destino = extremos.get(l.item.codigo);
      if (!destino) continue;
      for (const dep of dependenciasDoItem(l.item, dossie))
      {
        const origem = extremos.get(dep);
        const yO = centroY.get(dep);
        const yD = centroY.get(l.item.codigo);
        if (!origem || yO === undefined || yD === undefined) continue;
        const xCotovelo = Math.max(origem.x1 + 5, Math.min(destino.x0 - 5, origem.x1 + 12));
        prims.push({ t: 'path', pontos: [[origem.x1, yO], [xCotovelo, yO], [xCotovelo, yD], [destino.x0, yD]], stroke: P.tinta, sw: 0.8 });
        prims.push({ t: 'circle', cx: destino.x0, cy: yD, r: 1.8, fill: P.tinta });
      }
    }

    return { id: `gantt-${pagina + 1}`, titulo: 'Cronograma por onda', largura, altura, prims };
  });
}

const corPrioridade = (item: ItemDossie): CorImpressao =>
{
  const p = classificarPrioridade(item);
  if (p === 'critica') return P.estouro;
  if (p === 'alta' || item.bloqueioExterno) return P.atencao;
  if (p === 'normal') return P.seguro;
  return P.estrutura;
};

// Gráfico 4: kanban executivo por onda, com teto seguro no cabeçalho.
export function graficoKanban(dossie: DossiePdf, largura = 770, altura = 470): Cena
{
  const resumo = resumirOndas(dossie);
  const janelas = janelasDasOndas(dossie);
  const vao = 10;
  const colW = (largura - vao * 3) / 4;
  const alturaCabecalho = 54;
  const alturaCartao = 54;
  const vaoCartao = 6;
  const areaCartoes = altura - alturaCabecalho - 8;
  // quando os cartões não cabem, o quadro vira lista de uma linha por tarefa
  const compacto = resumo.some((r) => r.itens.length * (alturaCartao + vaoCartao) > areaCartoes);
  const passo = compacto ? 12.4 : alturaCartao + vaoCartao;
  const cabem = Math.max(1, Math.floor(areaCartoes / passo));
  const prims: Primitiva[] = [];

  resumo.forEach((r, idx) =>
  {
    const x0 = idx * (colW + vao);
    const corOcup: CorImpressao = r.ocupacaoPct > 100 || r.itens.length > r.tetoSeguro ? P.estouro : r.ocupacaoPct >= 85 ? P.atencao : P.seguro;
    prims.push({ t: 'rect', x: x0, y: 0, w: colW, h: alturaCabecalho, fill: P.fundo, stroke: P.estrutura, sw: 0.75 });
    prims.push({ t: 'rect', x: x0, y: 0, w: colW, h: 3, fill: CORES_ONDA[r.onda].cor, op: CORES_ONDA[r.onda].op });
    prims.push(texto(x0 + 8, 16, rotulosDasOndas(dossie)[r.onda], 9.6, { peso: 'bold' }));
    prims.push(texto(x0 + 8, 27, `${ddmm(r.janela.inicio)} a ${ddmm(r.janela.fim)} · ${r.janela.diasUteis} dias úteis`, 7, { op: OPACIDADE_SECUNDARIA }));
    prims.push(texto(x0 + 8, 38, `Teto seguro: ${r.tetoSeguro} · Planejado: ${r.itens.length}`, 7.6, { peso: 'bold', cor: r.itens.length > r.tetoSeguro ? P.estouro : P.tinta }));
    prims.push(texto(x0 + 8, 48, r.janela.diasUteis ? `Ocupação: ${r.ocupacaoPct}% (${fmt(r.horas)} h de ${fmt(r.capacidadeHoras)} h)` : `Sem dia útil para ${fmt(r.horas)} h`, 7, { cor: corOcup }));

    const visiveis = r.itens.length > cabem ? r.itens.slice(0, cabem - 1) : r.itens;
    visiveis.forEach((item, i) =>
    {
      const y = alturaCabecalho + 8 + i * passo;
      const terceiro = terceiroDoItem(item);
      if (compacto)
      {
        const dono = terceiro ? `Dep. ${terceiro}` : primeiroNome(item.responsavel);
        const selo = item.compromissoDezembro ? periodoDoDossie(dossie).selo : '';
        const xDono = x0 + colW - 2;
        const xSelo = xDono - estimarLargura(dono, 6.6) - 5;
        const xFim = xSelo - (selo ? estimarLargura(selo, 6.2, 'bold') + 5 : 0);
        prims.push({ t: 'rect', x: x0, y: y + 1, w: 3, h: 9, fill: corPrioridade(item) });
        prims.push(texto(x0 + 7, y + 8, item.codigo, 6.4, { fonte: 'mono', peso: 'bold' }));
        prims.push(texto(x0 + 44, y + 8, truncarTexto(tituloLimpoDemanda(item.titulo), xFim - x0 - 44, 6.8), 6.8));
        prims.push(texto(xDono, y + 8, dono, 6.6, { ancora: 'end', ...(terceiro ? { cor: P.atencao, peso: 'bold' as const } : { op: OPACIDADE_SECUNDARIA }) }));
        if (selo) prims.push(texto(xSelo, y + 8, selo, 6.2, { ancora: 'end', peso: 'bold', cor: ondaExecutivaDoItem(item, janelas) === 'DEZ' ? P.tinta : P.estouro }));
        return;
      }
      prims.push({ t: 'rect', x: x0, y, w: colW, h: alturaCartao, fill: P.fundo, stroke: P.estrutura, sw: 0.75, rx: 3 });
      prims.push({ t: 'rect', x: x0, y, w: 3, h: alturaCartao, fill: corPrioridade(item) });
      prims.push(texto(x0 + 9, y + 11, item.codigo, 7, { fonte: 'mono', peso: 'bold' }));
      prims.push(texto(x0 + colW - 6, y + 11, `${primeiroNome(item.responsavel)} · ${fmt(horasProjetadas(item, dossie))} h`, 7, { ancora: 'end', op: OPACIDADE_SECUNDARIA }));
      quebrarTexto(tituloLimpoDemanda(item.titulo), colW - 16, 7.8, 2).forEach((linha, l) => prims.push(texto(x0 + 9, y + 23 + l * 9.4, linha, 7.8)));

      const selos: Array<{ rotulo: string; cor: CorImpressao }> = [];
      if (item.compromissoDezembro) selos.push({ rotulo: periodoDoDossie(dossie).selo, cor: ondaExecutivaDoItem(item, janelas) === 'DEZ' ? P.tinta : P.estouro });
      if (terceiro) selos.push({ rotulo: `Dep. ${terceiro}`, cor: P.atencao });
      let xs = x0 + 9;
      for (const s of selos)
      {
        const w = estimarLargura(s.rotulo, 6.2, 'bold') + 8;
        prims.push({ t: 'rect', x: xs, y: y + alturaCartao - 13, w, h: 9, fill: P.fundo, stroke: s.cor, sw: 0.6, rx: 2 });
        prims.push(texto(xs + 4, y + alturaCartao - 6.6, s.rotulo, 6.2, { peso: 'bold', cor: s.cor }));
        xs += w + 4;
      }
    });
    if (r.itens.length > visiveis.length)
    {
      const y = alturaCabecalho + 8 + visiveis.length * passo;
      const resto = r.itens.length - visiveis.length;
      prims.push(texto(x0 + 9, y + (compacto ? 8 : 12), `+${resto} ${resto === 1 ? 'tarefa' : 'tarefas'} na lista de decisões`, 7, { peso: 'bold', op: OPACIDADE_SECUNDARIA }));
    }
    if (!r.itens.length) prims.push(texto(x0 + 9, alturaCabecalho + 20, 'Sem demandas nesta onda', 7.6, { op: OPACIDADE_SECUNDARIA }));
  });

  const legenda: Array<[CorImpressao, string]> = [
    [P.estouro, 'Crítica'],
    [P.atencao, 'Alta ou com dependência externa'],
    [P.seguro, 'Normal'],
    [P.estrutura, 'Baixa'],
  ];
  let xl = 0;
  for (const [cor, rotulo] of legenda)
  {
    prims.push({ t: 'rect', x: xl, y: altura + 4, w: 3, h: 9, fill: cor });
    prims.push(texto(xl + 7, altura + 11, rotulo, 7.2));
    xl += estimarLargura(rotulo, 7.2) + 22;
  }
  prims.push(texto(xl + 6, altura + 11, 'O teto seguro é quantas tarefas a equipe costuma fechar na janela, com folga para imprevisto.', 7.2, { op: OPACIDADE_SECUNDARIA }));
  const temSeloFora = Object.values(dossie.itens).some((i) => i.compromissoDezembro && !itemForaDaCargaAtiva(i) && ondaExecutivaDoItem(i, janelas) !== 'DEZ');
  if (temSeloFora) prims.push(texto(0, altura + 22, `Selo ${periodoDoDossie(dossie).selo} em vermelho: compromisso contratual fora de ${periodoDoDossie(dossie).atual}.`, 7.2, { op: OPACIDADE_SECUNDARIA }));

  return { id: 'kanban', titulo: 'Kanban executivo por onda', largura, altura: altura + (temSeloFora ? 27 : 16), prims };
}

// Marca Orbis (opção A: anel deslocado) amostrada como polilinha para desenho vetorial direto.
export function cenaMarcaOrbis(tamanho = 10): Cena
{
  const arco = (cx: number, cy: number, r: number, a0: number, a1: number): Array<[number, number]> =>
  {
    const passos = 28;
    return Array.from({ length: passos + 1 }, (_, i) =>
    {
      const a = a0 + ((a1 - a0) * i) / passos;
      return [((cx + r * Math.cos(a)) * tamanho) / 24, ((cy + r * Math.sin(a)) * tamanho) / 24] as [number, number];
    });
  };
  return {
    id: 'marca',
    titulo: 'OrbisOS',
    largura: tamanho,
    altura: tamanho,
    prims: [
      { t: 'path', pontos: arco(12, 12, 7, 0, (3 * Math.PI) / 2), stroke: P.tinta, sw: (2.4 * tamanho) / 24 },
      { t: 'path', pontos: arco(15, 9, 7, -Math.PI / 2, 0), stroke: P.seguro, sw: (2.4 * tamanho) / 24 },
    ],
  };
}
