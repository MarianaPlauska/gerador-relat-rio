import { diasUteisEntre, ehDiaUtil, somarDias } from '@supervisao/core';
import type { SlotDiario } from '../armazenamento.ts';
import { criarRng } from '../previsao/motorProbabilistico.ts';

// heurística inspirada em Weinberg e Parnin: perda por card acima de 2 no mesmo dia, com teto; não é medição do time
export const MATRIZ = {
  fatorPlanejavel: 0.7,
  cardsSemPerda: 2,
  perdaPorCard: 0.12,
  tetoPerda: 0.6,
  // ritmo de fechamento por dia da equipe enquanto a semana não tem 2 dias com fechamento registrado
  ritmoEstimado: [1, 5] as const,
  simulacoes: 10_000,
  semente: 20261214,
} as const;

export interface PessoaMatriz
{
  id: string;
  nome: string;
  capacidadeHorasSemana: number;
}

export function diasDaMatriz(segunda: string, comFimDeSemana: boolean): string[]
{
  return Array.from({ length: comFimDeSemana ? 7 : 5 }, (_, i) => somarDias(segunda, i));
}

export const ativo = (slot: SlotDiario) => slot.estadoDia !== 'cancelada';
export const feito = (slot: SlotDiario) => slot.estadoDia === 'feita';

export function slotsAtivos(slots: Record<string, SlotDiario> | undefined): SlotDiario[]
{
  return Object.values(slots ?? {}).filter(ativo);
}

// dias úteis que passaram desde o dia em que o item foi posto, enquanto não foi feito; calculado, nunca gravado
export function diasSemFazer(slot: SlotDiario, hoje: string): number
{
  if (!ativo(slot) || feito(slot)) return 0;
  const origem = slot.diaOriginal ?? slot.dia;
  if (origem >= hoje) return 0;
  return Math.max(0, diasUteisEntre(origem, hoje, []) - (ehDiaUtil(hoje, []) ? 1 : 0) + (ehDiaUtil(origem, []) ? 1 : 0));
}

export const atrasado = (slot: SlotDiario, hoje: string) => diasSemFazer(slot, hoje) > 0 && slot.dia < hoje;

export interface CelulaMatriz
{
  pessoa: string;
  dia: string;
  slots: SlotDiario[];
  abertos: number;
  planejavelH: number;
  perda: number;
  utilH: number;
  porCardH: number;
  estouro: boolean;
}

export function planejavelDia(pessoa: PessoaMatriz): number
{
  return (pessoa.capacidadeHorasSemana || 40) * MATRIZ.fatorPlanejavel / 5;
}

export function perdaDeTroca(cards: number): number
{
  return Math.min(MATRIZ.tetoPerda, MATRIZ.perdaPorCard * Math.max(0, cards - MATRIZ.cardsSemPerda));
}

export function celula(pessoa: PessoaMatriz, dia: string, slots: SlotDiario[]): CelulaMatriz
{
  const daCelula = slots
    .filter((s) => s.pessoa === pessoa.id && s.dia === dia && ativo(s))
    .sort((a, b) => Number(b.origem === 'gestao') - Number(a.origem === 'gestao') || a.codigo.localeCompare(b.codigo));
  const abertos = daCelula.filter((s) => !feito(s)).length;
  const cards = daCelula.length;
  const planejavelH = planejavelDia(pessoa);
  const perda = perdaDeTroca(cards);
  const utilH = planejavelH * (1 - perda);
  return {
    pessoa: pessoa.id,
    dia,
    slots: daCelula,
    abertos,
    planejavelH,
    perda,
    utilH,
    porCardH: cards ? utilH / cards : 0,
    estouro: cards > MATRIZ.cardsSemPerda,
  };
}

export interface ColunaDia
{
  dia: string;
  cards: number;
  utilH: number;
  perda: number;
  estouro: boolean;
}

export function colunaDia(dia: string, celulas: CelulaMatriz[]): ColunaDia
{
  const doDia = celulas.filter((c) => c.dia === dia && c.slots.length > 0);
  const planejavel = doDia.reduce((soma, c) => soma + c.planejavelH, 0);
  const util = doDia.reduce((soma, c) => soma + c.utilH, 0);
  return {
    dia,
    cards: doDia.reduce((soma, c) => soma + c.slots.length, 0),
    utilH: util,
    perda: planejavel > 0 ? 1 - util / planejavel : 0,
    estouro: doDia.some((c) => c.estouro),
  };
}

export interface ResumoMatriz
{
  planejado: number;
  feitos: number;
  feitoPct: number;
  semFazer: number;
  gestao: number;
  autoincluido: number;
  autoincluidoAcimaDaMetade: boolean;
}

export function resumoMatriz(slots: SlotDiario[], hoje: string): ResumoMatriz
{
  const ativos = slots.filter(ativo);
  const feitos = ativos.filter(feito).length;
  const gestao = ativos.filter((s) => s.origem === 'gestao').length;
  return {
    planejado: ativos.length,
    feitos,
    feitoPct: ativos.length ? feitos / ativos.length : 0,
    semFazer: ativos.filter((s) => atrasado(s, hoje)).length,
    gestao,
    autoincluido: ativos.length - gestao,
    autoincluidoAcimaDaMetade: ativos.length > 0 && (ativos.length - gestao) / ativos.length > 0.5,
  };
}

export interface Movimento
{
  id: string;
  codigo: string;
  pessoa: string;
  de: string;
  para: string;
  motivo: string;
}

// move só item não travado, não feito e de hoje em diante, de dia acima de 2 cards para o dia útil seguinte mais leve
// da mesma pessoa, sem passar do último dia da matriz nem do prazo do card, e sem deixar o destino acima do teto
export function redistribuirExcedente(
  slots: SlotDiario[],
  pessoas: PessoaMatriz[],
  dias: string[],
  hoje: string,
  prazoDe: (codigo: string) => string | undefined = () => undefined,
): Movimento[]
{
  const copia = slots.filter(ativo).map((s) => ({ ...s }));
  const movimentos: Movimento[] = [];
  const uteis = dias.filter((d) => d >= hoje && ehDiaUtil(d, []));
  const nomeDe = (id: string) => pessoas.find((p) => p.id === id)?.nome ?? id;
  for (const pessoa of pessoas)
  {
    for (const dia of uteis)
    {
      const daCelula = () => copia.filter((s) => s.pessoa === pessoa.id && s.dia === dia);
      const moviveis = daCelula()
        .filter((s) => s.origem !== 'gestao' && !feito(s))
        .sort((a, b) => (prazoDe(b.codigo) ?? '9999').localeCompare(prazoDe(a.codigo) ?? '9999') || b.codigo.localeCompare(a.codigo));
      for (const slot of moviveis)
      {
        if (daCelula().length <= MATRIZ.cardsSemPerda) break;
        const prazo = prazoDe(slot.codigo);
        const destinos = uteis
          .filter((d) => d > dia && (!prazo || d <= prazo))
          .map((d) => ({ d, n: copia.filter((s) => s.pessoa === pessoa.id && s.dia === d).length }))
          .filter((x) => x.n < MATRIZ.cardsSemPerda)
          .sort((a, b) => a.n - b.n || a.d.localeCompare(b.d));
        const alvo = destinos[0];
        if (!alvo) continue;
        const antes = daCelula().length;
        slot.dia = alvo.d;
        movimentos.push({
          id: slot.id,
          codigo: slot.codigo,
          pessoa: pessoa.id,
          de: dia,
          para: alvo.d,
          motivo: `${nomeDe(pessoa.id)} tinha ${antes} cards no dia (perda de troca ${Math.round(perdaDeTroca(antes) * 100)}%); o destino tinha ${alvo.n}${prazo ? ` e fica dentro do prazo ${prazo}` : ''}.`,
        });
      }
    }
  }
  return movimentos;
}

export interface ChanceTravados
{
  travadosAbertos: number;
  abertos: number;
  diasRestantes: number;
  chanceTravados: number;
  chanceTodos: number;
  p50: number;
  p85: number;
  estimativa: boolean;
  ritmo: number[];
}

// fechamentos por dia útil já registrados na semana (feitoEm); com menos de 2 dias, usa a faixa estimada
export function ritmoDaSemana(slots: SlotDiario[], dias: string[], hoje: string): number[]
{
  const passados = dias.filter((d) => d < hoje && ehDiaUtil(d, []));
  return passados.map((d) => slots.filter((s) => feito(s) && (s.feitoEm ?? '').slice(0, 10) === d).length);
}

export function chanceDeFecharTravados(slots: SlotDiario[], dias: string[], hoje: string): ChanceTravados
{
  const ativos = slots.filter(ativo);
  const abertos = ativos.filter((s) => !feito(s)).length;
  const travadosAbertos = ativos.filter((s) => s.origem === 'gestao' && !feito(s)).length;
  const ultimo = dias.filter((d) => ehDiaUtil(d, [])).at(-1) ?? hoje;
  const diasRestantes = hoje > ultimo ? 0 : dias.filter((d) => d >= hoje && d <= ultimo && ehDiaUtil(d, [])).length;
  const historico = ritmoDaSemana(slots, dias, hoje);
  const estimativa = historico.filter((n) => n > 0).length < 2;
  const [min, max] = MATRIZ.ritmoEstimado;
  const rng = criarRng(MATRIZ.semente);
  const totais: number[] = [];
  for (let i = 0; i < MATRIZ.simulacoes; i++)
  {
    let total = 0;
    for (let d = 0; d < diasRestantes; d++)
    {
      total += estimativa
        ? min + Math.floor(rng() * (max - min + 1))
        : historico[Math.floor(rng() * historico.length)]!;
    }
    totais.push(total);
  }
  totais.sort((a, b) => a - b);
  const pelo = (k: number) => (k <= 0 ? 1 : totais.filter((t) => t >= k).length / totais.length);
  return {
    travadosAbertos,
    abertos,
    diasRestantes,
    // os travados vêm primeiro: fecham se o total do resto da semana cobre os travados
    chanceTravados: pelo(travadosAbertos),
    chanceTodos: pelo(abertos),
    p50: totais[Math.floor(totais.length * 0.5)] ?? 0,
    p85: totais[Math.floor(totais.length * 0.15)] ?? 0,
    estimativa,
    ritmo: historico,
  };
}
