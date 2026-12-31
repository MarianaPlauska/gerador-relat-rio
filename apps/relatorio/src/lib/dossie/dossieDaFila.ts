import { estaConcluido, type CardSnapshot, type Pessoa } from '@supervisao/core';
import { historicoDosCards, descricaoDoItem, origemHorasDoCard, recalcularItemDossie } from './parserAvantExpandido.ts';
import {
  EQUIPE_PADRAO_DEV,
  PARAMETROS_SIMULACAO_PADRAO,
  type CapacidadePessoaDossie,
  type DossieVivo,
  type ItemDossie,
  type OndaDossie,
} from './typesDossie.ts';

export interface EntradaDossieDaFila
{
  projeto: string;
  semana: string;
  sexta: string;
  cards: CardSnapshot[];
  pessoas: Pessoa[];
  dataReferencia?: string;
}

function numeroDe(codigo: string): number
{
  const achado = codigo.match(/(\d+)/);
  return achado ? Number(achado[1]) : 0;
}

function prioridadeDe(card: CardSnapshot): string
{
  if (card.prioridadeCard?.trim()) return card.prioridadeCard.trim();
  if (card.criticidade === 3) return 'Crítica';
  if (card.criticidade === 2) return 'Alta';
  return 'Normal';
}

function ondaDe(card: CardSnapshot, referencia: string): OndaDossie
{
  if (estaConcluido(card)) return 'pausado_p2';
  if (card.comQuem && card.comQuem !== 'com_a_gente') return 'espera';
  const prazo = (card.vencimento || card.previsao || '').slice(0, 10);
  if (prazo && prazo.slice(0, 7) > referencia.slice(0, 7)) return 'janeiro';
  return 'dezembro';
}

function equipeDe(pessoas: Pessoa[]): CapacidadePessoaDossie[]
{
  const ativas = pessoas.filter((pessoa) => !pessoa.removidaDaOrganizacao && pessoa.nome.trim());
  if (!ativas.length) return EQUIPE_PADRAO_DEV;
  return ativas.map((pessoa) => ({
    id: pessoa.id,
    nome: pessoa.nome.trim(),
    horasSemanais: pessoa.capacidadeHorasSemana > 0 ? pessoa.capacidadeHorasSemana : 40,
  }));
}

export function dossieDaFila(entrada: EntradaDossieDaFila): DossieVivo
{
  const dataReferencia = (entrada.dataReferencia || entrada.semana).slice(0, 10);
  const parametros = PARAMETROS_SIMULACAO_PADRAO;
  const itens: Record<string, ItemDossie> = {};
  const ordemCodigos: string[] = [];

  for (const card of entrada.cards)
  {
    if (!card.codigo?.trim()) continue;
    const concluido = estaConcluido(card);
    const titulo = card.titulo?.trim() || card.assunto?.trim() || card.codigo;
    const descricao = concluido ? undefined : descricaoDoItem(card.descricaoCompleta, titulo);
    const base: ItemDossie = {
      codigo: card.codigo,
      numeroUnico: numeroDe(card.codigo),
      titulo,
      ...(descricao ? { descricao } : {}),
      modulo: card.sistema?.trim() || 'Kitu Sistema',
      onda: ondaDe(card, dataReferencia),
      prioridadeOriginal: prioridadeDe(card),
      statusOriginal: concluido ? 'Concluído' : (card.statusCard?.trim() || 'Em andamento'),
      responsavel: card.responsavelEtapaAtual?.trim() || card.responsaveis?.[0]?.trim() || '',
      ...(card.inicio ? { inicio: card.inicio.slice(0, 10) } : {}),
      ...((card.vencimento || card.previsao) ? { vencimento: (card.vencimento || card.previsao)!.slice(0, 10) } : {}),
      ...(!concluido && (card.horasEstimadas || card.horasAteConcluir)
        ? { horasNominais: card.horasEstimadas || card.horasAteConcluir, origemHoras: origemHorasDoCard(card) }
        : {}),
      ...(card.etapaAtual ? { etapaAtual: card.etapaAtual } : {}),
    };
    itens[card.codigo] = recalcularItemDossie(base, parametros, dataReferencia);
    ordemCodigos.push(card.codigo);
  }

  const agora = new Date().toISOString();
  const historico = historicoDosCards(entrada.cards, (nome) => entrada.pessoas.find((p) => p.id === nome)?.nome ?? nome ?? '');
  return {
    id: `semana-${entrada.projeto}-${entrada.semana}`,
    titulo: `Dossiê executivo ${entrada.projeto}`,
    periodo: `Semana de ${entrada.semana} a ${entrada.sexta}`,
    projeto: entrada.projeto,
    dataReferencia,
    versaoAtual: 'v1.0',
    parametros,
    narrativaExecutiva: { abertura: '' },
    equipe: equipeDe(entrada.pessoas),
    ...(historico ? { historico } : {}),
    itens,
    ordemCodigos,
    criadoEm: agora,
    updatedAt: agora,
    updatedBy: 'Mariana Coutinho',
  };
}
