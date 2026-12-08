import type { CardSnapshot } from '@supervisao/core';
import type { GovernancaSemana } from '#lib/armazenamento.ts';

export const CAUSAS_RAPIDAS = [
  'Suporte crítico',
  'Dependência externa',
  'Escopo maior que o previsto',
  'Aguardando cliente',
  'Bloqueio técnico',
];

export const OPCOES_CAUSA = [
  { id: '', label: 'Não informado' },
  ...CAUSAS_RAPIDAS.map((c) => ({ id: c, label: c })),
  { id: '__outro__', label: 'Outro (escrever)' },
];

export const OPCOES_CATEGORIA = [
  { id: 'Suporte', label: 'Suporte' },
  { id: 'Ajustes', label: 'Ajustes' },
  { id: 'Sistema', label: 'Sistema' },
];

export const OPCOES_PRIORIDADE = [
  { id: 'Crítica', label: 'Crítica' },
  { id: 'Alta', label: 'Alta' },
  { id: 'Normal', label: 'Normal' },
  { id: 'Baixa', label: 'Baixa' },
];

export const donoDoCard = (card: CardSnapshot): string | undefined =>
  card.responsavelEtapaAtual ?? card.responsaveis[0];

export const prazoCsvDoCard = (card: CardSnapshot): string | undefined =>
  card.vencimento ?? card.previsao;

export const formatarHoras = (n: number): string =>
  n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

export function numeroDe(texto: string): number | undefined
{
  if (texto.trim() === '') return undefined;
  const n = Number(texto.replace(',', '.'));
  return Number.isFinite(n) ? Math.max(0, n) : undefined;
}

export function normalizarTexto(texto?: string): string
{
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function chaveUnicaCard(codigo?: string, titulo?: string): string
{
  const match = (codigo ?? '').match(/\d+/);
  if (match) return `num:${String(parseInt(match[0], 10))}`;
  const texto = normalizarTexto(titulo);
  return texto ? `titulo:${texto}` : '';
}

export const chaveDoCard = (card: CardSnapshot): string =>
  chaveUnicaCard(card.codigo, card.titulo ?? card.assunto);

export function pesoPrioridade(prioridade?: string): number
{
  const p = (prioridade ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/critica|urgent/.test(p)) return 0;
  if (/\balta\b/.test(p)) return 1;
  if (/normal|media/.test(p)) return 2;
  if (/baixa/.test(p)) return 3;
  return 4;
}

export function compararPrioridadeEPrazo(a: CardSnapshot, b: CardSnapshot, gov: GovernancaSemana): number
{
  const pa = pesoPrioridade(a.prioridadeCard);
  const pb = pesoPrioridade(b.prioridadeCard);
  if (pa !== pb) return pa - pb;
  const da = (gov.prazoAssumido?.[a.codigo] ?? prazoCsvDoCard(a) ?? '9999-99-99').slice(0, 10);
  const db = (gov.prazoAssumido?.[b.codigo] ?? prazoCsvDoCard(b) ?? '9999-99-99').slice(0, 10);
  if (da !== db) return da.localeCompare(db);
  return a.codigo.localeCompare(b.codigo, 'pt-BR');
}
