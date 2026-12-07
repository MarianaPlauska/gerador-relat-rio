import type { CardSnapshot, EtapaCard } from '@supervisao/core';
import type { GovernancaSemana } from '#lib/armazenamento.ts';
import type { EtapaItem } from '#lib/governanca.ts';

export function etapasVisiveis(card: CardSnapshot, gov: GovernancaSemana): EtapaItem[]
{
  const salvas = gov.etapasPorItem?.[card.codigo];
  if (salvas) return salvas;
  return (card.etapas ?? []).map((etapa) => ({
    texto: etapa.nome,
    feita: etapa.situacao === 'concluida',
    ...(etapa.horasEstimadas !== undefined ? { horasEstimadas: etapa.horasEstimadas } : {}),
  }));
}

export function cardComEtapas(card: CardSnapshot, etapas: EtapaItem[]): CardSnapshot
{
  const soma = etapas.reduce((total, etapa) => total + (etapa.horasEstimadas ?? 0), 0);
  const mapeadas: EtapaCard[] = etapas.map((etapa, indice) => ({
    ordem: indice + 1,
    nome: etapa.texto || `Etapa ${indice + 1}`,
    situacao: etapa.feita ? 'concluida' : 'nao_iniciada',
    ...(etapa.horasEstimadas !== undefined ? { horasEstimadas: etapa.horasEstimadas } : {}),
    origemEtapa: 'manual',
  }));
  return {
    ...card,
    etapas: mapeadas,
    etapasTotal: mapeadas.length,
    etapasConcluidas: mapeadas.filter((etapa) => etapa.situacao === 'concluida').length,
    ...(soma > 0 ? { horasEstimadas: Math.round(soma * 10) / 10 } : {}),
  };
}

export function aplicarEtapas(cards: CardSnapshot[], gov: GovernancaSemana): CardSnapshot[]
{
  return cards.map((card) =>
  {
    const etapas = gov.etapasPorItem?.[card.codigo];
    return etapas ? cardComEtapas(card, etapas) : card;
  });
}
