import
{
  estaConcluido, fluxoDaFila, historicoDaFila, somarDias, segundaDaSemana,
  type CardSnapshot, type LinhaHistorico, type Pessoa, type Snapshot,
} from '@supervisao/core';
import type { Dados } from '#lib/armazenamento.ts';
import { fotosDoProjeto } from '#lib/visao.ts';

const limpo = (texto: string) =>
  texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// O CSV traz o nome do responsável e o motor de fluxo compara pelo id do cadastro.
// Vale o id, depois o nome completo, depois o primeiro nome quando só uma pessoa o tem.
export function comDonoCadastrado(cards: CardSnapshot[], pessoas: Pessoa[]): CardSnapshot[]
{
  return cards.map((card) =>
  {
    const bruto = card.responsavelEtapaAtual || card.responsaveis?.[0] || '';
    if (!bruto) return card;
    const nome = limpo(bruto);
    const primeiro = nome.split(' ')[0];
    const mesmoPrimeiro = pessoas.filter((pessoa) => limpo(pessoa.nome).split(' ')[0] === primeiro);
    const pessoa = pessoas.find((item) => item.id === bruto || limpo(item.nome) === nome)
      ?? (mesmoPrimeiro.length === 1 ? mesmoPrimeiro[0] : undefined);
    return pessoa ? { ...card, responsavelEtapaAtual: pessoa.id } : card;
  });
}

// Mesma regra do pdf.ts: a semana da leitura usada, inclusive a de fallback, entra na série.
export function comLeitura(historico: LinhaHistorico[], foto: Snapshot | undefined, semana: string): LinhaHistorico[]
{
  if (!foto) return historico;
  const daFoto = segundaDaSemana(foto.data);
  const alvo = daFoto <= somarDias(semana, 4) ? daFoto : semana;
  const linha = historico.find((item) => item.semana === alvo);
  const abertas = (foto.cards ?? []).filter((card) => !estaConcluido(card)).length;
  return historicoDaFila([
    ...historico.filter((item) => item.semana !== alvo),
    {
      semana: alvo,
      entradas: linha?.entradas ?? 0,
      saidas: linha?.saidas ?? foto.totais.concluidasNoPeriodo ?? 0,
      backlog: linha?.backlog ?? foto.totais.emAbertoAgora ?? foto.totais.demandasEmAndamento ?? abertas,
      prazoPct: linha?.prazoPct ?? foto.totais.dentroDoPrazoPct ?? 0,
      qualidadePct: linha?.qualidadePct ?? foto.totais.qualidadePct ?? foto.totais.eficienciaQualidade,
    },
  ]);
}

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
