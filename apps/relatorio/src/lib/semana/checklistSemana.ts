import { somarDias } from '@supervisao/core';
import type { Dados, GovernancaSemana } from '../armazenamento.ts';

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
