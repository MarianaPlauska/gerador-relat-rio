import { estaConcluido, type CardSnapshot } from '@supervisao/core';
import type { GovernancaSemana, SlotDiario } from '../armazenamento.ts';
import { taxaRetrabalho } from '../semana/acordos.ts';
import { celula, type PessoaMatriz } from '../semana/matrizSemana.ts';
import { horasDaDemanda } from '../visao.ts';
import { atualizarBetaBinomial } from './bayesiano.ts';
import { calcularPontoFila } from './filaPreemptiva.ts';

export const CHAVE_CUSTO_HORA = 'orbisos-custo-hora';

export interface EntradaCustoInvisivel
{
  custoHora: number;
  slots: SlotDiario[];
  pessoas: PessoaMatriz[];
  dias: string[];
  chamadosSemana: number;
  cards: CardSnapshot[];
  gov: GovernancaSemana;
}

export interface LinhaCusto
{
  id: 'contexto' | 'retrabalho' | 'parado';
  horas: number;
  reais: number;
  texto: string;
}

export interface CustoInvisivel
{
  totalHoras: number;
  totalReais: number;
  linhas: LinhaCusto[];
}

const umaCasa = (n: number) => Math.round(n * 10) / 10;
const h = (n: number) => `${umaCasa(n).toLocaleString('pt-BR')} h`;

export const estaParado = (card: CardSnapshot) =>
  !estaConcluido(card) && (card.etapaAtualStatus === 'parada_na_fila' || /parad|bloquead|aguard/i.test(card.statusCard ?? ''));

export function calcularCustoInvisivel(e: EntradaCustoInvisivel): CustoInvisivel
{
  const matrizH = e.pessoas
    .flatMap((pessoa) => e.dias.map((dia) => celula(pessoa, dia, e.slots)))
    .reduce((soma, c) => soma + c.planejavelH * c.perda, 0);
  const interrupcoesH = calcularPontoFila(e.chamadosSemana).perdaContextoHorasSemana;
  const contextoH = matrizH + interrupcoesH;

  const { refeitos, entregues } = taxaRetrabalho(e.cards, e.gov);
  const horasEntregues = e.cards
    .filter((card) => estaConcluido(card) || refeitos.includes(card))
    .reduce((soma, card) => soma + horasDaDemanda(card), 0);
  const taxa = entregues ? atualizarBetaBinomial(1, 1, refeitos.length, entregues).taxaMedia : 0;
  const retrabalhoH = taxa * horasEntregues;

  const parados = e.cards.filter(estaParado);
  const paradoH = parados.reduce((soma, card) => soma + horasDaDemanda(card), 0);

  const linha = (id: LinhaCusto['id'], horas: number, texto: string): LinhaCusto =>
    ({ id, horas: umaCasa(horas), reais: Math.round(horas * e.custoHora), texto });
  const linhas = [
    linha('contexto', contextoH, `Troca de contexto: ${h(contextoH)} (matriz ${h(matrizH)}, interrupções ${h(interrupcoesH)})`),
    linha('retrabalho', retrabalhoH, entregues
      ? `Retrabalho: ${h(retrabalhoH)} (taxa estimada ${Math.round(taxa * 100)}% sobre ${h(horasEntregues)} entregues)`
      : 'Retrabalho: sem entregas na semana'),
    linha('parado', paradoH, parados.length
      ? `Parado: ${h(paradoH)} planejadas em ${parados.length} ${parados.length === 1 ? 'card' : 'cards'} (${parados.slice(0, 4).map((c) => c.codigo).join(', ')}${parados.length > 4 ? '...' : ''})`
      : 'Parado: nenhum card parado ou bloqueado'),
  ];
  const totalHoras = umaCasa(contextoH + retrabalhoH + paradoH);
  return { totalHoras, totalReais: Math.round((contextoH + retrabalhoH + paradoH) * e.custoHora), linhas };
}
