import { estaConcluido, somarDias, type CardSnapshot, type Snapshot } from '@supervisao/core';
import type { Dados, GovernancaSemana } from '../armazenamento.ts';
import type { DadosOrbis } from '../demandas/crudDemandas.ts';

type Copia = Pick<GovernancaSemana, 'saiuDaMeta' | 'acoesQuarta' | 'prazoAssumido'>;
export type Desfazer = Record<string, Copia>;

export function foraDaSemana(gov: GovernancaSemana, codigo: string): boolean
{
  return !!gov.saiuDaMeta?.[codigo] || gov.acoesQuarta?.[codigo]?.status === 'adiado';
}

function abrir(dados: Dados, semana: string, copia: Desfazer): GovernancaSemana
{
  dados.governancaSemanal ??= {};
  const gov = dados.governancaSemanal[semana] ??= {};
  copia[semana] = { saiuDaMeta: { ...gov.saiuDaMeta }, acoesQuarta: { ...gov.acoesQuarta }, prazoAssumido: { ...gov.prazoAssumido } };
  return gov;
}

export function tirarDaSemana(dados: Dados, semana: string, codigos: string[], em: string): Desfazer
{
  const copia: Desfazer = {};
  const gov = abrir(dados, semana, copia);
  gov.saiuDaMeta = { ...gov.saiuDaMeta, ...Object.fromEntries(codigos.map((codigo) => [codigo, { em, motivo: 'tirado_do_checklist' }])) };
  return copia;
}

export function moverParaSemana(dados: Dados, semana: string, destino: string, codigos: string[], em: string): Desfazer
{
  const copia: Desfazer = {};
  const prazo = Object.fromEntries(codigos.map((codigo) => [codigo, somarDias(destino, 4)]));
  const saida = Object.fromEntries(codigos.map((codigo) => [codigo, { em, motivo: 'outra_semana' }]));

  const origem = abrir(dados, semana, copia);
  origem.saiuDaMeta = { ...origem.saiuDaMeta, ...saida };
  origem.prazoAssumido = { ...origem.prazoAssumido, ...prazo };
  if (destino > semana)
  {
    origem.acoesQuarta = { ...origem.acoesQuarta, ...Object.fromEntries(codigos.map((codigo) => [codigo, { status: 'adiado' as const, em, nota: 'Movido no checklist' }])) };
  }

  // a foto dos cards vale para todas as semanas, então o card também precisa sair das que ficam no meio
  for (let meio = somarDias(semana, 7); meio < destino; meio = somarDias(meio, 7))
  {
    const gov = abrir(dados, meio, copia);
    gov.saiuDaMeta = { ...gov.saiuDaMeta, ...saida };
  }

  const chegada = abrir(dados, destino, copia);
  chegada.prazoAssumido = { ...chegada.prazoAssumido, ...prazo };
  chegada.saiuDaMeta = Object.fromEntries(Object.entries(chegada.saiuDaMeta ?? {}).filter(([codigo]) => !codigos.includes(codigo)));
  chegada.acoesQuarta = Object.fromEntries(Object.entries(chegada.acoesQuarta ?? {}).filter(([codigo, acao]) => !codigos.includes(codigo) || acao.status !== 'adiado'));
  return copia;
}

export function desfazerMudanca(dados: Dados, copia: Desfazer): void
{
  for (const [semana, antes] of Object.entries(copia)) dados.governancaSemanal![semana] = { ...dados.governancaSemanal![semana], ...antes };
}

export function voltarParaSemana(dados: Dados, semana: string, codigos: string[]): Desfazer
{
  const copia: Desfazer = {};
  const gov = abrir(dados, semana, copia);
  const resta = <T>(mapa: Record<string, T> | undefined, sai: (codigo: string, valor: T) => boolean) =>
    Object.fromEntries(Object.entries(mapa ?? {}).filter(([codigo, valor]) => !codigos.includes(codigo) || !sai(codigo, valor)));
  gov.saiuDaMeta = resta(gov.saiuDaMeta, () => true);
  gov.acoesQuarta = resta(gov.acoesQuarta, (_, acao) => acao.status === 'adiado');
  // o prazo da outra semana não vale mais; volta a valer o prazo do card
  gov.prazoAssumido = resta(gov.prazoAssumido, (_, prazo) => prazo > somarDias(semana, 4));
  return copia;
}

const CONCLUIDO = 'Concluído';

export function concluidaNaSemana(gov: GovernancaSemana, card: CardSnapshot, semana: string): boolean
{
  if (gov.checklistFeito?.[card.codigo]) return true;
  const dia = (card.concluidoEm ?? '').slice(0, 10);
  return estaConcluido(card) && dia >= semana && dia <= somarDias(semana, 6);
}

// troca o card na foto da semana e nas mais novas do mesmo projeto, senão ele reabre ao trocar de semana
function trocarCard(dados: Dados, foto: Snapshot, codigo: string, trocar: (card: CardSnapshot, data: string) => CardSnapshot): void
{
  const pasta = (f: Snapshot) => (f.pasta ?? dados.prefixo ?? 'DEV').toUpperCase();
  const alvo = pasta(foto);
  const desde = foto.data;
  dados.fotos = dados.fotos.map((f) => (pasta(f) === alvo && f.data >= desde && f.cards?.some((c) => c.codigo === codigo)
    ? { ...f, cards: f.cards.map((c) => (c.codigo === codigo ? trocar(c, f.data) : c)) }
    : f));
}

export function concluirDemanda(dados: DadosOrbis, semana: string, foto: Snapshot, codigo: string, por: string, em: string): () => void
{
  const antes = new Map<string, CardSnapshot>();
  const de = foto.cards.find((c) => c.codigo === codigo)?.statusCard ?? '';
  trocarCard(dados, foto, codigo, (card, data) =>
  {
    antes.set(data, card);
    return estaConcluido(card) ? card : { ...card, situacao: 'concluido', statusCard: CONCLUIDO, concluidoEm: em.slice(0, 10) };
  });
  dados.governancaSemanal ??= {};
  const gov = dados.governancaSemanal[semana] ??= {};
  gov.checklistFeito = { ...gov.checklistFeito, [codigo]: em };
  dados.transicoes = [...(dados.transicoes ?? []), { codigo, campo: 'status', de, para: CONCLUIDO, em, por }];

  return () =>
  {
    trocarCard(dados, foto, codigo, (card, data) => antes.get(data) ?? card);
    tirarMarca(dados, semana, codigo);
    dados.transicoes = (dados.transicoes ?? []).filter((t) => !(t.codigo === codigo && t.em === em && t.para === CONCLUIDO));
  };
}

function tirarMarca(dados: Dados, semana: string, codigo: string): void
{
  const gov = dados.governancaSemanal?.[semana];
  if (gov) gov.checklistFeito = Object.fromEntries(Object.entries(gov.checklistFeito ?? {}).filter(([outro]) => outro !== codigo));
}

export function reabrirDemanda(dados: DadosOrbis, semana: string, foto: Snapshot, codigo: string, por: string, em: string): void
{
  tirarMarca(dados, semana, codigo);
  const atual = foto.cards.find((c) => c.codigo === codigo);
  if (!atual || !estaConcluido(atual)) return;
  const de = atual.statusCard ?? '';
  const para = (dados.transicoes ?? []).filter((t) => t.codigo === codigo && t.campo === 'status' && t.para === CONCLUIDO).at(-1)?.de || 'Em andamento';
  trocarCard(dados, foto, codigo, (card) =>
  {
    const aberto: CardSnapshot = { ...card, situacao: 'em_execucao', statusCard: para };
    delete aberto.concluidoEm;
    return aberto;
  });
  dados.transicoes = [...(dados.transicoes ?? []), { codigo, campo: 'status', de, para, em, por }];
}
