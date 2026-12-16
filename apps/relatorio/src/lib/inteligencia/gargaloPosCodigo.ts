import { estaConcluido, type CardSnapshot } from '@supervisao/core';

export type EtapaFluxo = 'desenvolvimento' | 'revisao' | 'homologacao' | 'publicacao';

export const ETAPAS_FLUXO: { id: EtapaFluxo; nome: string; regex: RegExp }[] = [
  { id: 'desenvolvimento', nome: 'Desenvolvimento', regex: /desenv|codif|implement|program|\bdev\b|execu/ },
  { id: 'revisao', nome: 'Revisão / PR', regex: /revis|review|\bpr\b|pull|code\s*review|aprova/ },
  { id: 'homologacao', nome: 'Homologação / Staging', regex: /homolog|staging|\bteste|\bqa\b|valida/ },
  { id: 'publicacao', nome: 'Publicação', regex: /publica|deploy|produc|release|subir|go\s*live/ },
];

// quando o nome cita duas etapas, vale a mais adiantada: "deploy em staging" é Publicação
const ORDEM_TESTE: EtapaFluxo[] = ['publicacao', 'homologacao', 'revisao', 'desenvolvimento'];

export interface ColunaGargalo
{
  id: EtapaFluxo;
  nome: string;
  cards: number;
  diasNaEtapa: number;
  mediaDias: number;
  parados: number;
  codigos: string[];
}

export interface RadarGargalo
{
  colunas: ColunaGargalo[];
  foraDoMapa: number;
  gargalo?: EtapaFluxo | undefined;
  leitura: string;
}

const limpo = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function etapaDoCard(card: CardSnapshot): EtapaFluxo | undefined
{
  const texto = limpo(`${card.etapaAtual ?? ''} ${card.etapaAtual ? '' : card.statusCard ?? ''}`);
  if (!texto.trim()) return undefined;
  return ORDEM_TESTE.find((id) => ETAPAS_FLUXO.find((e) => e.id === id)!.regex.test(texto));
}

function diasNaEtapa(card: CardSnapshot, hoje: string): number
{
  if (typeof card.etapaAtualRodandoHaDias === 'number') return card.etapaAtualRodandoHaDias;
  const desde = card.etapas?.find((e) => e.situacao === 'rodando')?.desde;
  if (!desde || !/^\d{4}-\d{2}-\d{2}/.test(desde)) return 0;
  return Math.max(0, Math.round((Date.parse(`${hoje.slice(0, 10)}T00:00:00Z`) - Date.parse(`${desde.slice(0, 10)}T00:00:00Z`)) / 86_400_000));
}

export function radarGargalo(cards: CardSnapshot[], hoje: string): RadarGargalo
{
  const ativos = cards.filter((card) => !estaConcluido(card) && !/cancel/i.test(card.statusCard ?? ''));
  const colunas: ColunaGargalo[] = ETAPAS_FLUXO.map(({ id, nome }) => ({ id, nome, cards: 0, diasNaEtapa: 0, mediaDias: 0, parados: 0, codigos: [] }));
  let foraDoMapa = 0;
  for (const card of ativos)
  {
    const etapa = etapaDoCard(card);
    const coluna = colunas.find((c) => c.id === etapa);
    if (!coluna) { foraDoMapa += 1; continue; }
    coluna.cards += 1;
    coluna.diasNaEtapa += diasNaEtapa(card, hoje);
    if (card.etapaAtualStatus === 'parada_na_fila') coluna.parados += 1;
    coluna.codigos.push(card.codigo);
  }
  for (const c of colunas) c.mediaDias = c.cards ? Math.round((c.diasNaEtapa / c.cards) * 10) / 10 : 0;

  // represa = mais card-dias esperando na etapa; sem dias lidos, vale a contagem
  const candidata = [...colunas].filter((c) => c.cards >= 2)
    .sort((a, b) => b.diasNaEtapa - a.diasNaEtapa || b.cards - a.cards)[0];
  if (!candidata) return { colunas, foraDoMapa, leitura: 'Sem fila acumulada em nenhuma etapa.' };
  const dias = candidata.mediaDias ? `, média de ${candidata.mediaDias.toLocaleString('pt-BR')} dias na etapa` : '';
  const leitura = candidata.id === 'desenvolvimento'
    ? `A fila está no desenvolvimento: ${candidata.cards} cards${dias}. Depois do código o fluxo anda.`
    : `Represa em ${candidata.nome}: ${candidata.cards} cards${dias}${candidata.parados ? `, ${candidata.parados} ${candidata.parados === 1 ? 'parado' : 'parados'}` : ''}.`;
  return { colunas, foraDoMapa, gargalo: candidata.id, leitura };
}
