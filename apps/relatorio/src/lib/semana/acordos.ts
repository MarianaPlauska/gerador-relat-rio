import { estaConcluido, somarDias, type Ata, type CardSnapshot } from '@supervisao/core';
import type { GovernancaSemana, IntercorrenciaSemana, SlotDiario } from '../armazenamento.ts';
import { slotsAtivos } from './matrizSemana.ts';

export const ACORDOS = {
  maxCardsDia: 2,
  horasSemDono: 48,
  retrabalhoMax: 0.08,
  focoInicioMin: 9 * 60,
  focoFimMin: 11 * 60,
  duracaoReuniaoMin: 60,
  ocupacaoPesada: 85,
  criticosPesada: 3,
} as const;

export type IdAcordo = 'cards_dia' | 'sem_dono' | 'retrabalho' | 'foco';

export interface QuebraAcordo
{
  codigo?: string | undefined;
  texto: string;
}

export interface Acordo
{
  id: IdAcordo;
  nome: string;
  ok: boolean;
  // sem nada para medir: não acende nem conta como cumprido
  semDados: boolean;
  quebras: QuebraAcordo[];
}

export interface EntradaAcordos
{
  segunda: string;
  hoje: string;
  agora: string;
  cards: CardSnapshot[];
  gov: GovernancaSemana;
  atas: Ata[];
  nomeDaPessoa: (id: string) => string;
}

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const diaCurto = (iso: string) => `${DIAS[new Date(`${iso.slice(0, 10)}T12:00:00Z`).getUTCDay()]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

function minutoDoDia(texto: string | undefined): number | undefined
{
  const achado = /(\d{1,2})[:h](\d{2})/.exec(texto ?? '');
  if (!achado) return undefined;
  return Number(achado[1]) * 60 + Number(achado[2]);
}

function horasEntre(inicio: string, fim: string): number
{
  const emMs = (iso: string) => Date.parse(`${iso.slice(0, 10)}T${iso.slice(11, 16) || '00:00'}:00Z`);
  return (emMs(fim) - emMs(inicio)) / 3_600_000;
}

const semDono = (card: CardSnapshot) => !card.responsavelEtapaAtual?.trim() && !(card.responsaveis ?? []).some((r) => r.trim());
const cancelado = (card: CardSnapshot) => /cancel/i.test(card.statusCard ?? '');

export function acordoCardsDia(slots: SlotDiario[], hoje: string, nomeDaPessoa: (id: string) => string): Acordo
{
  const porCelula = new Map<string, SlotDiario[]>();
  for (const slot of slots)
  {
    if (slot.dia < hoje || slot.estadoDia === 'feita') continue;
    const chave = `${slot.pessoa}|${slot.dia}`;
    porCelula.set(chave, [...(porCelula.get(chave) ?? []), slot]);
  }
  const quebras = [...porCelula.values()]
    .filter((lista) => lista.length > ACORDOS.maxCardsDia)
    .sort((a, b) => a[0]!.dia.localeCompare(b[0]!.dia))
    .map((lista) => ({
      texto: `${nomeDaPessoa(lista[0]!.pessoa)}, ${diaCurto(lista[0]!.dia)}: ${lista.length} cards (${lista.map((s) => s.codigo).join(', ')})`,
    }));
  return { id: 'cards_dia', nome: `No máximo ${ACORDOS.maxCardsDia} cards por pessoa por dia`, ok: !quebras.length, semDados: !slots.length, quebras };
}

export function acordoSemDono(cards: CardSnapshot[], agora: string): Acordo
{
  const abertos = cards.filter((card) => !estaConcluido(card) && !cancelado(card));
  const quebras: QuebraAcordo[] = [];
  for (const card of abertos)
  {
    if (!semDono(card)) continue;
    const desde = card.etapas?.find((e) => e.situacao === 'rodando' || e.situacao === 'nao_iniciada')?.desde ?? card.abertura;
    if (!desde || !/^\d{4}-\d{2}-\d{2}/.test(desde)) continue;
    const horas = horasEntre(desde, agora);
    if (horas < ACORDOS.horasSemDono) continue;
    quebras.push({ codigo: card.codigo, texto: `${card.codigo} sem dono há ${Math.floor(horas / 24)} dias` });
  }
  return { id: 'sem_dono', nome: `Nenhum card sem dono por mais de ${ACORDOS.horasSemDono}h`, ok: !quebras.length, semDados: !abertos.length, quebras };
}

// retrabalho = cards reabertos ou que voltaram do PR ÷ cards entregues (concluídos ou reabertos)
export function taxaRetrabalho(cards: CardSnapshot[], gov: GovernancaSemana): { refeitos: CardSnapshot[]; entregues: number; taxa: number | undefined }
{
  const refeitos = cards.filter((card) => card.reaberto || gov.fechamento?.[card.codigo]?.voltouPr);
  const entregues = cards.filter((card) => estaConcluido(card) || card.reaberto || gov.fechamento?.[card.codigo]?.voltouPr).length;
  return { refeitos, entregues, taxa: entregues ? refeitos.length / entregues : undefined };
}

export function acordoRetrabalho(cards: CardSnapshot[], gov: GovernancaSemana): Acordo
{
  const { refeitos, entregues, taxa } = taxaRetrabalho(cards, gov);
  const pct = Math.round(ACORDOS.retrabalhoMax * 100);
  const ok = taxa === undefined || taxa < ACORDOS.retrabalhoMax;
  const quebras = ok ? [] : [
    { texto: `${Math.round(taxa * 100)}% de retrabalho: ${refeitos.length} de ${entregues} entregues` },
    ...refeitos.map((card) => ({ codigo: card.codigo, texto: `${card.codigo} ${card.reaberto ? 'reaberto' : 'voltou do PR'}` })),
  ];
  return { id: 'retrabalho', nome: `Retrabalho abaixo de ${pct}%`, ok, semDados: taxa === undefined, quebras };
}

export function acordoFoco(atas: Ata[], intercorrencias: IntercorrenciaSemana[], segunda: string, hoje: string): Acordo
{
  const sexta = somarDias(segunda, 4);
  const naSemana = (dia: string) => dia >= segunda && dia <= sexta && dia <= hoje;
  const invade = (inicio: number, fim: number) => inicio < ACORDOS.focoFimMin && fim > ACORDOS.focoInicioMin;
  const quebras: QuebraAcordo[] = [];
  for (const ata of atas)
  {
    const dia = ata.data.slice(0, 10);
    const inicio = minutoDoDia(ata.horario);
    if (!naSemana(dia) || inicio === undefined) continue;
    const fimTexto = /(\d{1,2}[:h]\d{2}).*?(\d{1,2}[:h]\d{2})/.exec(ata.horario ?? '')?.[2];
    const fim = minutoDoDia(fimTexto) ?? inicio + ACORDOS.duracaoReuniaoMin;
    if (invade(inicio, fim)) quebras.push({ texto: `Reunião "${ata.titulo}", ${diaCurto(dia)} às ${ata.horario}` });
  }
  for (const item of intercorrencias)
  {
    const dia = item.em.slice(0, 10);
    const minuto = minutoDoDia(item.em.slice(11, 16));
    if (!naSemana(dia) || minuto === undefined || !invade(minuto, minuto + 1)) continue;
    quebras.push({ texto: `Intercorrência de ${item.pessoa} registrada ${diaCurto(dia)} às ${item.em.slice(11, 16)}: ${item.descricao}` });
  }
  return { id: 'foco', nome: 'Bloco de foco das 9h às 11h sem reunião nem intercorrência', ok: !quebras.length, semDados: false, quebras };
}

export function avaliarAcordos(entrada: EntradaAcordos): Acordo[]
{
  return [
    acordoCardsDia(slotsAtivos(entrada.gov.slotsDia), entrada.hoje, entrada.nomeDaPessoa),
    acordoSemDono(entrada.cards, entrada.agora),
    acordoRetrabalho(entrada.cards, entrada.gov),
    acordoFoco(entrada.atas, entrada.gov.intercorrencias ?? [], entrada.segunda, entrada.hoje),
  ];
}

export interface EntradaSemanaPesada
{
  semana: string;
  ocupacaoPct: number;
  horasSuporte: number;
  bufferSuporteH: number;
  criticosAbertos: number;
}

export interface SemanaPesada
{
  semana: string;
  pesada: boolean;
  motivos: string[];
}

export function avaliarSemanaPesada(entrada: EntradaSemanaPesada): SemanaPesada
{
  const motivos: string[] = [];
  if (entrada.ocupacaoPct > ACORDOS.ocupacaoPesada) motivos.push(`ocupação de ${Math.round(entrada.ocupacaoPct)}%`);
  if (entrada.bufferSuporteH > 0 && entrada.horasSuporte > entrada.bufferSuporteH)
    motivos.push(`suporte de ${entrada.horasSuporte.toLocaleString('pt-BR')}h acima do buffer de ${entrada.bufferSuporteH.toLocaleString('pt-BR')}h`);
  if (entrada.criticosAbertos >= ACORDOS.criticosPesada) motivos.push(`${entrada.criticosAbertos} itens críticos abertos`);
  return { semana: entrada.semana, pesada: motivos.length > 0, motivos };
}

export const ehCritico = (card: CardSnapshot) =>
  card.criticidade === 3 || /crit|urgent/i.test((card.prioridadeCard ?? '').normalize('NFD').replace(/[̀-ͯ]/g, ''));
