import { estaConcluido, type CardSnapshot } from '@supervisao/core';

export interface AnotacaoDemanda
{
  notaInformal?: string;
  porque?: string;
  etapas?: string[];
  justificativaAtraso?: string;
}

export interface SugestaoIa
{
  codigo: string;
  porQueExecutivo: string;
  etapasEspecificas: string[];
  justificativaAtraso: string | null;
}

export interface RespostaIa
{
  demandas: SugestaoIa[];
  resumoGestao: string;
  sustenta: string[];
  encaminhamentos: string;
}

const palavras = (texto: string) => texto.trim().split(/\s+/).filter(Boolean);

export function descricaoDe(card: CardSnapshot): string
{
  return (card.descricaoCompleta || card.porque || card.titulo || card.assunto || '').trim();
}

const vencida = (card: CardSnapshot, hoje: string) =>
{
  const data = card.vencimento ?? card.previsao;
  return !!data && data < hoje;
};

const bandeira = (card: CardSnapshot) =>
  /⚑|🚩|bloqueio|bloquead/i.test(`${descricaoDe(card)} ${(card.avisosLeitura ?? []).join(' ')} ${(card.motivosRisco ?? []).join(' ')}`);

const criticaOuAlta = (card: CardSnapshot) => /cr[ií]t|alta|urgent/i.test(card.prioridadeCard ?? '');

export function separarTriagem(cards: CardSnapshot[], hoje: string)
{
  const abertas = cards.filter((c) => !estaConcluido(c));
  const precisam = abertas.filter((c) => vencida(c, hoje) || bandeira(c) || (criticaOuAlta(c) && palavras(descricaoDe(c)).length <= 8));
  const codigos = new Set(precisam.map((c) => c.codigo));
  const prontas = abertas.filter((c) => !codigos.has(c.codigo) && palavras(descricaoDe(c)).length > 8);
  return { precisam, prontas };
}

export function prazoPelasDatas(cards: CardSnapshot[], hoje: string): { pct?: number; vencidas: number }
{
  const comData = cards.filter((c) => !estaConcluido(c) && (c.vencimento || c.previsao));
  if (!comData.length) return { vencidas: 0 };
  const vencidas = comData.filter((c) => vencida(c, hoje)).length;
  return { pct: Math.round(((comData.length - vencidas) / comData.length) * 100), vencidas };
}

export function montarPedidoIa(cards: CardSnapshot[], hoje: string, notas: Record<string, AnotacaoDemanda>, semana: string)
{
  return {
    semana,
    demandas: cards.filter((c) => !estaConcluido(c)).slice(0, 40).map((c) => ({
      codigo: c.codigo,
      titulo: c.assunto || c.titulo || '',
      descricao: descricaoDe(c),
      prioridade: c.prioridadeCard ?? '',
      prazo: c.vencimento ?? c.previsao ?? '',
      notaInformal: notas[c.codigo]?.notaInformal ?? '',
      vencida: vencida(c, hoje),
      bloqueio: bandeira(c),
    })),
  };
}
