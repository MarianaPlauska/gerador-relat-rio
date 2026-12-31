import type { CardSnapshot } from '@supervisao/core';

// na aba Painel a mesma coluna traz o nível de dificuldade (1 a 5) ou o grau do suporte ("Sugestão"): nenhum dos dois é prioridade
const RE_COLUNA_NIVEL = /n[ií]vel\W{0,5}criticidade/i;

function colunaNivel(texto: string, prefixo: string): Map<string, string>
{
  const linhas = new Map<string, string>();
  if (!RE_COLUNA_NIVEL.test(texto)) return linhas;
  for (const trecho of texto.split(new RegExp(`(?=\\b${prefixo}-\\d{2,4}\\b)`)).slice(1))
  {
    const celula = trecho.split('\t')[2]?.trim();
    if (celula) linhas.set(trecho.match(/^\S+/)![0], celula);
  }
  return linhas;
}

export function niveisDoPainel(texto: string, prefixo: string): Map<string, number>
{
  return new Map([...colunaNivel(texto, prefixo)].filter(([, celula]) => /^[1-5]$/.test(celula)).map(([codigo, celula]) => [codigo, Number(celula)]));
}

export function semNivelComoPrioridade(texto: string, prefixo: string, cards: CardSnapshot[]): CardSnapshot[]
{
  if (!RE_COLUNA_NIVEL.test(texto)) return cards;
  const coluna = colunaNivel(texto, prefixo);
  return cards.map(({ criticidade: _nivel, ...card }) =>
  {
    const grau = coluna.get(card.codigo);
    return grau && card.titulo?.endsWith(` ${grau}`) ? { ...card, titulo: card.titulo.slice(0, -grau.length).trim() } : card;
  });
}
