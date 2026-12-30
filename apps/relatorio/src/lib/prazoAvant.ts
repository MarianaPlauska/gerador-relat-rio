import { classificarRiscos, estaConcluido, lerSinaisDaDescricao, type CardSnapshot, type Pessoa } from '@supervisao/core';

// No CSV do AVANT a coluna Abertura guarda a data planejada e muda quando a tarefa é remarcada;
// a data escrita na descrição fica velha, então vale a mais distante das duas.
export function dataMaisRecente(abertura: string | undefined, texto: string | undefined): string | undefined
{
  return abertura && texto ? (abertura > texto ? abertura : texto) : abertura ?? texto;
}

export function prazoDoCard(card: CardSnapshot): string | undefined
{
  const doTexto = lerSinaisDaDescricao(card.descricaoCompleta ?? '', card.sistema).prazo;
  // prazo diferente do texto já foi ajustado na leitura ou digitado à mão
  if (card.previsao && card.previsao !== doTexto) return card.previsao;
  if (card.vencimento) return card.vencimento;
  return card.origens.includes('demandas') ? dataMaisRecente(card.abertura, doTexto) : card.previsao;
}

export function comPrazoDoAvant(cards: CardSnapshot[], opcoes: { hoje?: string; pessoas?: Pessoa[] }): CardSnapshot[]
{
  return classificarRiscos(cards.map((card) =>
  {
    const previsao = estaConcluido(card) ? undefined : prazoDoCard(card);
    return previsao ? { ...card, previsao } : card;
  }), opcoes);
}
