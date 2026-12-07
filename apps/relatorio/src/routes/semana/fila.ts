import { fluxoDaFila, historicoDaFila, somarDias, segundaDaSemana, type LinhaHistorico } from '@supervisao/core';
import type { Dados } from '#lib/armazenamento.ts';
import { fotosDoProjeto } from '#lib/visao.ts';

// Semana 1 do ciclo nov–dez–jan é a primeira segunda-feira de novembro.
export function semanaNoCiclo(semana: string): number | undefined
{
  const mes = Number(semana.slice(5, 7));
  const ano = Number(semana.slice(0, 4));
  if (mes !== 11 && mes !== 12 && mes !== 1) return undefined;
  const primeiro = `${mes === 1 ? ano - 1 : ano}-11-01`;
  const dia = new Date(`${primeiro}T12:00:00`).getDay();
  const inicio = somarDias(primeiro, dia === 1 ? 0 : (8 - dia) % 7);
  if (semana < inicio) return undefined;
  let cursor = inicio;
  let indice = 1;
  while (cursor < semana && indice < 20)
  {
    cursor = somarDias(cursor, 7);
    indice += 1;
  }
  return cursor === semana ? indice : undefined;
}

export function historicoDoBacklog(dados: Dados, ate: string, projeto: string, quantas = 12): LinhaHistorico[]
{
  const fotos = fotosDoProjeto(dados, projeto, true).slice().sort((a, b) => a.data.localeCompare(b.data));
  const semanas = [...new Set(fotos.map((foto) => segundaDaSemana(foto.data)))]
    .filter((inicio) => inicio <= ate)
    .sort()
    .slice(-quantas);
  return historicoDaFila(semanas.map((inicio) =>
  {
    const proxima = somarDias(inicio, 7);
    const atual = fotos.filter((foto) => foto.data >= inicio && foto.data < proxima).at(-1);
    const anterior = fotos.filter((foto) => foto.data < inicio).at(-1);
    const fluxo = atual && anterior ? fluxoDaFila(atual.cards ?? [], anterior.cards ?? []) : undefined;
    return {
      semana: inicio,
      entradas: fluxo?.entradas,
      saidas: fluxo?.saidas ?? atual?.totais.concluidasNoPeriodo,
      backlog: atual?.totais.emAbertoAgora ?? atual?.totais.demandasEmAndamento,
      prazoPct: atual?.totais.dentroDoPrazoPct,
      qualidadePct: atual?.totais.qualidadePct ?? atual?.totais.eficienciaQualidade,
    };
  }));
}
