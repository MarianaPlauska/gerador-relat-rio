import type { OndaPlanoDossie, ParametrosSimulacao } from './typesDossie.ts';

export const NOMES_MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MESES_CURTOS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const DATA_BASE_ANTIGA = '2026-12-10';

export interface JanelaPeriodo
{
  inicio: string;
  fim: string;
  rotulo: string;
}

export interface PeriodoDossie
{
  mesAtual: string;
  mesSeguinte: string;
  fimAtual: string;
  inicioSeguinte: string;
  // último dia que ainda conta no período; depois disso a demanda é futura
  limite: string;
  viraAno: boolean;
  atual: string;
  Atual: string;
  curtoAtual: string;
  seguinte: string;
  Seguinte: string;
  selo: string;
  antesDoFim: string;
  depoisCurto: string;
  futuros: string;
  futurosCurtos: string;
  aPartirDoFuturo: string;
  janelas: Record<OndaPlanoDossie, JanelaPeriodo>;
}

export type BasePeriodo = { dataReferencia?: string; parametros?: Pick<ParametrosSimulacao, 'periodoFim'> };

const maiuscula = (texto: string) => texto[0]!.toUpperCase() + texto.slice(1);
const indiceMes = (mes: string) => Number(mes.slice(5, 7)) - 1;

export function somarMeses(mes: string, quantos: number): string
{
  return new Date(Date.UTC(Number(mes.slice(0, 4)), indiceMes(mes) + quantos, 1)).toISOString().slice(0, 7);
}

export function ultimoDiaDoMes(mes: string): string
{
  return new Date(Date.UTC(Number(mes.slice(0, 4)), indiceMes(mes) + 1, 0)).toISOString().slice(0, 10);
}

export const nomeDoMes = (mes: string) => NOMES_MES[indiceMes(mes)]!;
export const mesCurto = (mes: string) => `${MESES_CURTOS[indiceMes(mes)]}/${mes.slice(2, 4)}`;

function segundaSeguinte(iso: string): string
{
  const dia = new Date(`${iso}T12:00:00Z`);
  while (dia.getUTCDay() !== 1) dia.setUTCDate(dia.getUTCDate() + 1);
  return dia.toISOString().slice(0, 10);
}

function janelasDoAnoNovo(referencia: string, ano: number, periodoFim: string | undefined): Record<OndaPlanoDossie, JanelaPeriodo>
{
  const prox = ano + 1;
  const aa = String(prox).slice(2);
  // depois do dia 23 sobra só o fim do mês, então a janela atual vai até o dia 31
  const sobraDoMes = segundaSeguinte(referencia) > `${ano}-12-23`;
  const fimQ1 = periodoFim && periodoFim > `${prox}-01-22` ? periodoFim : `${prox}-03-31`;
  return {
    DEZ: { inicio: sobraDoMes ? referencia : segundaSeguinte(referencia), fim: `${ano}-12-${sobraDoMes ? 31 : 23}`, rotulo: `Dez/${String(ano).slice(2)} (agora)` },
    VIRADA: { inicio: sobraDoMes ? `${prox}-01-01` : `${ano}-12-28`, fim: `${prox}-01-08`, rotulo: 'Virada' },
    MEIO_JAN: { inicio: `${prox}-01-11`, fim: `${prox}-01-22`, rotulo: `Meio Jan/${aa}` },
    Q1: { inicio: segundaSeguinte(`${prox}-01-23`), fim: fimQ1, rotulo: fimQ1 === `${prox}-03-31` ? `1º TRI/${aa}` : `Até ${mesCurto(fimQ1)}` },
  };
}

function janelasPorMes(referencia: string, periodoFim: string | undefined): Record<OndaPlanoDossie, JanelaPeriodo>
{
  const atual = referencia.slice(0, 7);
  const seguinte = somarMeses(atual, 1);
  const terceiro = somarMeses(atual, 2);
  const fim = periodoFim && periodoFim > ultimoDiaDoMes(terceiro) ? periodoFim : ultimoDiaDoMes(terceiro);
  return {
    DEZ: { inicio: referencia, fim: ultimoDiaDoMes(atual), rotulo: `${mesCurto(atual)} (agora)` },
    VIRADA: { inicio: `${seguinte}-01`, fim: `${seguinte}-15`, rotulo: `1ª quinzena ${mesCurto(seguinte)}` },
    MEIO_JAN: { inicio: `${seguinte}-16`, fim: ultimoDiaDoMes(seguinte), rotulo: `2ª quinzena ${mesCurto(seguinte)}` },
    Q1: { inicio: `${terceiro}-01`, fim, rotulo: fim.slice(0, 7) === terceiro ? mesCurto(terceiro) : `${mesCurto(terceiro)} a ${mesCurto(fim)}` },
  };
}

export function periodoDoDossie({ dataReferencia, parametros }: BasePeriodo): PeriodoDossie
{
  const referencia = (dataReferencia || DATA_BASE_ANTIGA).slice(0, 10);
  const periodoFim = parametros?.periodoFim;
  const mesAtual = referencia.slice(0, 7);
  const mesSeguinte = somarMeses(mesAtual, 1);
  const viraAno = mesAtual.endsWith('-12');
  const limite = periodoFim ?? ultimoDiaDoMes(mesSeguinte);
  const futuro = somarMeses(limite.slice(0, 7), 1);
  const depois = somarMeses(futuro, 1);
  return {
    mesAtual,
    mesSeguinte,
    fimAtual: ultimoDiaDoMes(mesAtual),
    inicioSeguinte: `${mesSeguinte}-01`,
    limite,
    viraAno,
    atual: nomeDoMes(mesAtual),
    Atual: maiuscula(nomeDoMes(mesAtual)),
    curtoAtual: MESES_CURTOS[indiceMes(mesAtual)]!,
    seguinte: nomeDoMes(mesSeguinte),
    Seguinte: maiuscula(nomeDoMes(mesSeguinte)),
    selo: mesCurto(mesAtual).toUpperCase(),
    antesDoFim: viraAno ? 'antes do recesso' : 'antes do fim do mês',
    depoisCurto: limite > ultimoDiaDoMes(mesSeguinte) ? `Depois de ${MESES_CURTOS[indiceMes(mesAtual)]}` : MESES_CURTOS[indiceMes(mesSeguinte)]!,
    futuros: `${nomeDoMes(futuro)} ou ${nomeDoMes(depois)}`,
    futurosCurtos: `${MESES_CURTOS[indiceMes(futuro)]}/${MESES_CURTOS[indiceMes(depois)]}`,
    aPartirDoFuturo: nomeDoMes(futuro),
    janelas: viraAno
      ? janelasDoAnoNovo(referencia, Number(referencia.slice(0, 4)), periodoFim)
      : janelasPorMes(referencia, periodoFim),
  };
}

export interface EscolhaPeriodo
{
  id: string;
  rotulo: string;
  de: string;
  ate: string;
}

export function periodosSugeridos(hoje: string): EscolhaPeriodo[]
{
  const atual = hoje.slice(0, 7);
  const inicioTri = somarMeses(atual, -(indiceMes(atual) % 3));
  const proximoTri = somarMeses(inicioTri, 3);
  const trimestre = (de: string, nome: string): EscolhaPeriodo => ({ id: `tri-${de}`, rotulo: `${indiceMes(de) / 3 + 1}º trimestre de ${de.slice(0, 4)}${nome}`, de, ate: somarMeses(de, 2) });
  const ano = Number(atual.slice(0, 4)) - (indiceMes(atual) < 3 ? 1 : 0);
  return [
    { id: 'virada', rotulo: `Fechamento de dezembro ao 1º trimestre de ${ano + 1}`, de: `${ano}-12`, ate: `${ano + 1}-03` },
    { id: 'mes', rotulo: `Este mês (${nomeDoMes(atual)})`, de: atual, ate: atual },
    { id: 'mes-seguinte', rotulo: `Próximo mês (${nomeDoMes(somarMeses(atual, 1))})`, de: somarMeses(atual, 1), ate: somarMeses(atual, 1) },
    trimestre(inicioTri, ' (atual)'),
    trimestre(proximoTri, ''),
  ];
}

export function rotuloDoPeriodo(de: string, ate: string): string
{
  return de === ate ? mesCurto(de) : `${mesCurto(de)} a ${mesCurto(ate)}`;
}

// a conta parte de hoje quando hoje está no período; período futuro parte do primeiro dia e período passado, do último mês
export function dataDePartida(de: string, ate: string, hoje: string, inicio = `${de}-01`, fim = ultimoDiaDoMes(ate)): string
{
  if (hoje < inicio) return inicio;
  if (hoje <= fim) return hoje;
  return inicio > `${ate}-01` ? inicio : `${ate}-01`;
}

export interface PeriodoEscrito
{
  de: string;
  ate: string;
  inicio: string;
  fim: string;
}

interface Trecho
{
  de: number;
  ate: number;
  ano?: number | undefined;
  dia?: number;
  soAno?: boolean;
}

const MES_ESCRITO = 'jan(?:eiro)?|fev(?:ereiro)?|mar(?:co)?|abr(?:il)?|maio?|jun(?:ho)?|jul(?:ho)?|ago(?:sto)?|set(?:embro)?|out(?:ubro)?|nov(?:embro)?|dez(?:embro)?';
const ANO_ESCRITO = `(?:[\\s,/.-]*(?:d[eo]\\s+)?(\\d{4}|\\d{2})(?![\\d/]|\\.\\d|\\s*(?:de\\s+)?(?:${MES_ESCRITO})\\b))?`;
const ORDEM_ESCRITA = '([1-4]|primeiro|segundo|terceiro|quarto)\\s*[ºo°]?\\s*';
const mesDe = (texto: string) => MESES_CURTOS.findIndex((mes) => texto.startsWith(mes.toLowerCase()));
const ordemDe = (texto: string) => Number(texto) || ['primeiro', 'segundo', 'terceiro', 'quarto'].indexOf(texto) + 1;
const anoDe = (texto?: string) => (texto ? Number(texto.length === 2 ? `20${texto}` : texto) : undefined);
const blocoDe = (ordem: number, meses: number, ano?: string): Trecho => ({ de: (ordem - 1) * meses, ate: ordem * meses - 1, ano: anoDe(ano) });
const diaDe = (dia: string, mes: number, ano?: string): Trecho => ({ de: mes, ate: mes, ano: anoDe(ano), dia: Number(dia) });
const mesRelativo = (mes: string): Trecho => ({ de: indiceMes(mes), ate: indiceMes(mes), ano: Number(mes.slice(0, 4)) });

const LEITORES: [RegExp, (m: RegExpExecArray, hoje: string) => Trecho][] = [
  [/(\d{4})-(\d{2})-(\d{2})(?!\d)/y, (m) => diaDe(m[3]!, Number(m[2]) - 1, m[1])],
  [/(\d{1,2})[/.](\d{1,2})[/.](\d{4}|\d{2})(?!\d)/y, (m) => diaDe(m[1]!, Number(m[2]) - 1, m[3])],
  [/(\d{1,2})[/.](\d{4}|\d{2}|\d)(?!\d)/y, (m) => (Number(m[2]) > 12
    ? { de: Number(m[1]) - 1, ate: Number(m[1]) - 1, ano: anoDe(m[2]) }
    : diaDe(m[1]!, Number(m[2]) - 1))],
  [new RegExp(`${ORDEM_ESCRITA}tri(?:mestre)?\\b${ANO_ESCRITO}`, 'y'), (m) => blocoDe(ordemDe(m[1]!), 3, m[2])],
  [new RegExp(`${ORDEM_ESCRITA}sem(?:estre)?\\b${ANO_ESCRITO}`, 'y'), (m) => blocoDe(ordemDe(m[1]!), 6, m[2])],
  [new RegExp(`(\\d{1,2})[ºo°]?\\s*(?:de\\s+)?(${MES_ESCRITO})\\b${ANO_ESCRITO}`, 'y'), (m) => diaDe(m[1]!, mesDe(m[2]!), m[3])],
  [new RegExp(`(${MES_ESCRITO})\\b${ANO_ESCRITO}`, 'y'), (m) => ({ de: mesDe(m[1]!), ate: mesDe(m[1]!), ano: anoDe(m[2]) })],
  [/(?:este|esse) mes\b|mes atual\b/y, (_, hoje) => mesRelativo(hoje.slice(0, 7))],
  [/proximo mes\b|mes que vem\b|mes seguinte\b/y, (_, hoje) => mesRelativo(somarMeses(hoje.slice(0, 7), 1))],
  [/hoje\b/y, (_, hoje) => diaDe(hoje.slice(8, 10), indiceMes(hoje), hoje.slice(0, 4))],
  [/(20\d{2})(?!\d)/y, (m) => ({ de: 0, ate: 11, ano: Number(m[1]), soAno: true })],
];

function trechosDe(texto: string, hoje: string): Trecho[]
{
  const trechos: Trecho[] = [];
  let posicao = 0;
  while (posicao < texto.length)
  {
    let avanco = 1;
    // só lê a partir do começo de uma palavra ou número, senão "115/01" viraria "15/01"
    if (!posicao || !/[a-z\d]/.test(texto[posicao - 1]!))
    {
      for (const [regra, montar] of LEITORES)
      {
        regra.lastIndex = posicao;
        const achado = regra.exec(texto);
        if (!achado) continue;
        trechos.push(montar(achado, hoje));
        avanco = achado[0].length;
        break;
      }
    }
    posicao += avanco;
  }
  return trechos;
}

// entende o período escrito à mão: "dez a mar", "1º trimestre de 2027", "15/01 a 28/02/2027"
export function lerPeriodoEscrito(texto: string, hoje: string): PeriodoEscrito | undefined
{
  const limpo = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const todos = trechosDe(limpo, hoje);
  const comMes = todos.filter((t) => !t.soAno);
  const usados = comMes.length ? comMes : todos;
  const primeiro = usados[0];
  const ultimo = usados.at(-1);
  if (!primeiro || !ultimo || [primeiro, ultimo].some((t) => t.de < 0 || t.ate > 11)) return undefined;

  const vira = ultimo.ate < primeiro.de ? 1 : 0;
  let anoFim = ultimo.ano ?? (primeiro.ano === undefined ? todos.find((t) => t.soAno)?.ano : primeiro.ano + vira);
  if (anoFim === undefined)
  {
    // sem ano escrito, vale o período mais próximo que ainda não terminou
    anoFim = Number(hoje.slice(0, 4));
    if (ultimo.ate < indiceMes(hoje)) anoFim += 1;
  }
  const chave = (ano: number, mes: number) => `${ano}-${String(mes + 1).padStart(2, '0')}`;
  const de = chave(primeiro.ano ?? anoFim - vira, primeiro.de);
  const ate = chave(anoFim, ultimo.ate);
  const doisDigitos = (dia: number) => String(dia).padStart(2, '0');
  const inicio = `${de}-${doisDigitos(primeiro.dia ?? 1)}`;
  const fim = ultimo.dia && ultimo !== primeiro ? `${ate}-${doisDigitos(ultimo.dia)}` : ultimoDiaDoMes(ate);
  if (inicio > fim || inicio.slice(8) < '01' || inicio > ultimoDiaDoMes(de) || fim > ultimoDiaDoMes(ate)) return undefined;
  return { de, ate, inicio, fim };
}
