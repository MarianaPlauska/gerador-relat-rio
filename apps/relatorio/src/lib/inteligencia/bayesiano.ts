import { criarRng, simularMonteCarlo } from '../fluxo/monteCarlo.ts';
import { contarDiasUteisDossie } from '../dossie/parserAvantExpandido.ts';
import type { RegimeCalendario } from '../dossie/typesDossie.ts';

export interface PosteriorGamma
{
  alfa: number;
  beta: number;
  media: number;
  ic90: [number, number];
}

export interface PreditivaEntregas
{
  diasUteis: number;
  p95: number;
  p85: number;
  p50: number;
  histograma: number[];
  amostras: number;
}

export interface PosteriorBeta
{
  a: number;
  b: number;
  taxaMedia: number;
  ic90: [number, number];
  qualidadeReal: number;
  qualidadeAparente: number;
  distanciaPontos: number;
}

const arred2 = (n: number) => Math.round(n * 100) / 100;
const arred3 = (n: number) => Math.round(n * 1000) / 1000;

const LANCZOS = [
  676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
];

export function lnGamma(x: number): number
{
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lnGamma(1 - x);
  const z = x - 1;
  let soma = 0.99999999999980993;
  for (let i = 0; i < LANCZOS.length; i++) soma += LANCZOS[i]! / (z + i + 1);
  const t = z + LANCZOS.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(soma);
}

// Gamma incompleta regularizada P(a, x): serie para x < a + 1, fracao continua no resto.
export function gammaRegularizada(a: number, x: number): number
{
  if (x <= 0) return 0;
  const lnPrefixo = a * Math.log(x) - x - lnGamma(a);
  if (x < a + 1)
  {
    let termo = 1 / a;
    let soma = termo;
    for (let n = 1; n < 500; n++)
    {
      termo *= x / (a + n);
      soma += termo;
      if (Math.abs(termo) < Math.abs(soma) * 1e-14) break;
    }
    return soma * Math.exp(lnPrefixo);
  }
  let b = x + 1 - a;
  let c = 1 / 1e-300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 500; i++)
  {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < 1e-14) break;
  }
  return 1 - Math.exp(lnPrefixo) * h;
}

function fracaoContinuaBeta(a: number, b: number, x: number): number
{
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < 1e-300) d = 1e-300;
  d = 1 / d;
  let h = d;
  for (let m = 1; m < 500; m++)
  {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((a + m2 - 1) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < 1e-14) break;
  }
  return h;
}

export function betaRegularizada(a: number, b: number, x: number): number
{
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const lnFrente = lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x);
  if (x < (a + 1) / (a + b + 2)) return (Math.exp(lnFrente) * fracaoContinuaBeta(a, b, x)) / a;
  return 1 - (Math.exp(lnFrente) * fracaoContinuaBeta(b, a, 1 - x)) / b;
}

function quantilPorBisseccao(cdf: (x: number) => number, p: number, min: number, max: number): number
{
  let lo = min;
  let hi = max;
  for (let i = 0; i < 200; i++)
  {
    const meio = (lo + hi) / 2;
    if (cdf(meio) < p) lo = meio;
    else hi = meio;
  }
  return (lo + hi) / 2;
}

export function atualizarGammaPoisson(alfa0: number, beta0: number, entregasPorSemana: number[]): PosteriorGamma
{
  const alfa = alfa0 + entregasPorSemana.reduce((s, k) => s + k, 0);
  const beta = beta0 + entregasPorSemana.length;
  const cdf = (x: number) => gammaRegularizada(alfa, x * beta);
  const teto = (alfa / beta) * 10 + 10;
  return {
    alfa,
    beta,
    media: arred2(alfa / beta),
    ic90: [arred2(quantilPorBisseccao(cdf, 0.05, 0, teto)), arred2(quantilPorBisseccao(cdf, 0.95, 0, teto))],
  };
}

function normalPadrao(rand: () => number): number
{
  const u = Math.max(rand(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

// Marsaglia e Tsang; para forma < 1 usa o reforco Gamma(a+1) * U^(1/a).
export function amostrarGamma(forma: number, taxa: number, rand: () => number): number
{
  if (forma < 1) return amostrarGamma(forma + 1, taxa, rand) * Math.pow(Math.max(rand(), 1e-12), 1 / forma);
  const d = forma - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;)
  {
    const z = normalPadrao(rand);
    const v = (1 + c * z) ** 3;
    if (v <= 0) continue;
    const u = rand();
    if (Math.log(Math.max(u, 1e-300)) < 0.5 * z * z + d - d * v + d * Math.log(v)) return (d * v) / taxa;
  }
}

export function amostrarPoisson(media: number, rand: () => number): number
{
  let restante = media;
  let total = 0;
  while (restante > 0)
  {
    const fatia = Math.min(restante, 30);
    restante -= fatia;
    const limite = Math.exp(-fatia);
    let p = rand();
    while (p > limite)
    {
      total += 1;
      p *= rand();
    }
  }
  return total;
}

export function diasUteisDaJanela(
  inicioIso: string,
  fimIso: string,
  opcoes: { incluirFeriadoRj?: boolean; regime?: RegimeCalendario } = {},
): number
{
  return contarDiasUteisDossie(inicioIso, fimIso, {
    incluirFeriadoRj: opcoes.incluirFeriadoRj ?? true,
    ...(opcoes.regime ? { regime: opcoes.regime } : {}),
    considerarRecesso: Boolean(opcoes.regime),
  });
}

// Binomial Negativa por composicao: taxa semanal ~ Gamma posterior, entregas ~ Poisson(taxa x dias / 5).
export function simularPreditivaEntregas(
  posterior: Pick<PosteriorGamma, 'alfa' | 'beta'>,
  diasUteis: number,
  opcoes: { amostras?: number; semente?: number } = {},
): PreditivaEntregas
{
  const amostras = opcoes.amostras ?? 10_000;
  const rand = criarRng(opcoes.semente ?? 20261211);
  const resultados = new Int32Array(amostras);
  for (let i = 0; i < amostras; i++)
  {
    const taxaSemanal = amostrarGamma(posterior.alfa, posterior.beta, rand);
    resultados[i] = amostrarPoisson((taxaSemanal * diasUteis) / 5, rand);
  }
  resultados.sort();
  const maximo = resultados[amostras - 1] ?? 0;
  const histograma = new Array<number>(maximo + 1).fill(0);
  for (const r of resultados) histograma[r]! += 1;
  return {
    diasUteis,
    p95: resultados[Math.floor(amostras * 0.05)] ?? 0,
    p85: resultados[Math.floor(amostras * 0.15)] ?? 0,
    p50: resultados[Math.floor(amostras * 0.5)] ?? 0,
    histograma,
    amostras,
  };
}

export function chanceAoMenos(preditiva: PreditivaEntregas, k: number): number
{
  const acima = preditiva.histograma.slice(Math.max(0, k)).reduce((s, v) => s + v, 0);
  return arred3(acima / preditiva.amostras);
}

export function compararEmpiricoBayesiano(
  entregasPorSemana: number[],
  posterior: Pick<PosteriorGamma, 'alfa' | 'beta'>,
  diasUteis: number,
  alvo: number,
  semente = 20261211,
): { empiricoPct: number; bayesianoPct: number; p85Empirico: number; p85Bayesiano: number }
{
  const empirico = simularMonteCarlo(diasUteis, entregasPorSemana, { escopoAlvo: alvo, semente });
  const preditiva = simularPreditivaEntregas(posterior, diasUteis, { semente });
  return {
    empiricoPct: empirico.chanceEscopoPct,
    bayesianoPct: Math.round(chanceAoMenos(preditiva, alvo) * 100),
    p85Empirico: empirico.p85,
    p85Bayesiano: preditiva.p85,
  };
}

export function atualizarBetaBinomial(
  a0: number,
  b0: number,
  retornos: number,
  entregas: number,
  qualidadeAparente = 1,
): PosteriorBeta
{
  const a = a0 + retornos;
  const b = b0 + Math.max(0, entregas - retornos);
  const cdf = (x: number) => betaRegularizada(a, b, x);
  const taxaMedia = a / (a + b);
  return {
    a,
    b,
    taxaMedia: arred3(taxaMedia),
    ic90: [arred3(quantilPorBisseccao(cdf, 0.05, 0, 1)), arred3(quantilPorBisseccao(cdf, 0.95, 0, 1))],
    qualidadeReal: arred3(1 - taxaMedia),
    qualidadeAparente,
    distanciaPontos: arred2((qualidadeAparente - (1 - taxaMedia)) * 100),
  };
}
