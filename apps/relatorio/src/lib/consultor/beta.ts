// P(theta > x) para Beta(alpha, beta) com parâmetros inteiros.
// Identidade: a soma binomial até alpha-1 em n = alpha+beta-1 ensaios.
const casa = (n: number) => Math.round(n * 10000) / 10000;

export function probabilidadeAcima(x: number, alpha: number, beta: number): number | undefined
{
  const a = Math.round(alpha);
  const b = Math.round(beta);
  if (!Number.isFinite(x) || x <= 0 || x >= 1 || a < 1 || b < 1) return undefined;
  const n = a + b - 1;
  const falha = 1 - x;
  let logTermo = n * Math.log(falha);
  let soma = Math.exp(logTermo);
  for (let i = 0; i < a - 1; i++)
  {
    logTermo += Math.log(n - i) - Math.log(i + 1) + Math.log(x) - Math.log(falha);
    const termo = Math.exp(logTermo);
    if (Number.isFinite(termo)) soma += termo;
  }
  if (!Number.isFinite(soma)) return undefined;
  return casa(Math.min(1, Math.max(0, soma)));
}
