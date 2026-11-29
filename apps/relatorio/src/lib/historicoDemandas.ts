import { segundaDaSemana, type CardSnapshot, type Snapshot } from '@supervisao/core';

export interface RelacaoTarefa
{
  de: string;
  para: string;
  motivo: string;
}

export interface AtencaoHistorica
{
  codigo: string;
  titulo: string;
  semanasAbertas: number;
  motivo: string;
}

export interface AtrasoHistorico
{
  codigo: string;
  titulo: string;
  porque: string;
}

const aberto = (c: CardSnapshot) => c.situacao !== 'concluido' && !/resolvido|cancelado|conclu/i.test(c.statusCard ?? '');

export function fotosPorSemana(fotos: Snapshot[]): { semana: string; cards: CardSnapshot[] }[]
{
  const mapa = new Map<string, CardSnapshot[]>();
  for (const foto of [...fotos].sort((a, b) => a.data.localeCompare(b.data)))
  {
    mapa.set(segundaDaSemana(foto.data), foto.cards);
  }
  return [...mapa.entries()].map(([semana, cards]) => ({ semana, cards }));
}

export function relacoesEntreTarefas(cards: CardSnapshot[]): RelacaoTarefa[]
{
  const saida: RelacaoTarefa[] = [];
  const vistos = new Set<string>();
  for (const card of cards)
  {
    for (const outro of card.cardsRelacionados ?? [])
    {
      const chave = [card.codigo, outro].sort().join('|');
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      saida.push({ de: card.codigo, para: outro, motivo: 'Tarefas ligadas no card' });
    }
    const texto = `${card.descricaoCompleta ?? ''} ${card.titulo ?? ''} ${card.assunto ?? ''}`;
    for (const mencionado of texto.matchAll(/\b[A-Z][A-Z0-9]*-\d+\b/g))
    {
      const codigo = mencionado[0];
      if (!codigo || codigo === card.codigo || !cards.some((c) => c.codigo === codigo)) continue;
      const chave = [card.codigo, codigo].sort().join('|');
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      saida.push({ de: card.codigo, para: codigo, motivo: 'O texto cita o outro ID' });
    }
  }
  return saida.slice(0, 12);
}

export function pontosDeDemora(fotos: Snapshot[], semanaAtual: string): AtencaoHistorica[]
{
  const semanas = fotosPorSemana(fotos).filter((s) => s.semana <= semanaAtual);
  const contagem = new Map<string, { n: number; titulo: string }>();
  for (const semana of semanas)
  {
    for (const card of semana.cards.filter(aberto))
    {
      const atual = contagem.get(card.codigo) ?? { n: 0, titulo: card.assunto || card.titulo || card.codigo };
      atual.n += 1;
      atual.titulo = card.assunto || card.titulo || atual.titulo;
      contagem.set(card.codigo, atual);
    }
  }
  return [...contagem.entries()]
    .filter(([, v]) => v.n >= 2)
    .map(([codigo, v]) => ({
      codigo,
      titulo: v.titulo,
      semanasAbertas: v.n,
      motivo: v.n >= 3 ? 'Permanece aberta há várias semanas' : 'Continua aberta desde a semana anterior',
    }))
    .sort((a, b) => b.semanasAbertas - a.semanasAbertas)
    .slice(0, 8);
}

export function atrasosComCausa(cards: CardSnapshot[]): AtrasoHistorico[]
{
  return cards
    .filter((c) => aberto(c) && (c.ritmoPainel === 'atrasado' || c.situacao === 'atrasado' || (c.atrasoDias ?? 0) > 0 || c.motivosRisco?.some((m) => /bloqueio|bandeira|⚑/i.test(m))))
    .map((c) => ({
      codigo: c.codigo,
      titulo: c.assunto || c.titulo || c.codigo,
      porque: c.porque?.trim() || c.motivosRisco?.join(', ') || c.comentario?.trim() || 'Sem motivo registrado no card',
    }))
    .slice(0, 10);
}
