import { estaConcluido, type CardSnapshot, type RespostaInterativa } from '@supervisao/core';
import { carregar, type Dados, type TratativaRetorno } from './armazenamento.ts';
import { minhasPublicacoes, nuvemLigada, ouvirRespostas } from './links.ts';

export const retornosResumo = $state<{ total: number; duvidas: number; porCodigo: Record<string, { total: number; duvidas: number }> }>({
  total: 0,
  duvidas: 0,
  porCodigo: {},
});

export type ItemRetornoSemana = {
  chave: string;
  codigoLink: string;
  id: string;
  nome: string;
  texto: string;
  marca: string;
  status: TratativaRetorno['status'];
  resposta?: string;
  secaoId: string;
  itemId?: string;
};

export const retornosItens = $state<{ lista: ItemRetornoSemana[] }>({ lista: [] });

let iniciado = false;
let canceladores: (() => void)[] = [];
const respostasBrutas = new Map<string, RespostaInterativa[]>();
let ultimosDados: Dados | undefined;

const RE_CODIGO_CARD = /\b([A-Z]{2,6}-\d+)\b/g;

export function chaveTratativa(codigoLink: string, respostaId?: string): string
{
  return `${codigoLink}:${respostaId ?? ''}`;
}

function mapaCardsMaisRecentes(dados?: Dados): Map<string, CardSnapshot>
{
  const mapa = new Map<string, CardSnapshot>();
  if (!dados) return mapa;
  const snaps = [...dados.fotos].sort((a, b) => a.data.localeCompare(b.data));
  for (const snap of snaps)
  {
    for (const c of snap.cards ?? []) mapa.set(c.codigo.trim().toUpperCase(), c);
  }
  return mapa;
}

export function cardVinculadoDaResposta(r: RespostaInterativa, mapaCards: Map<string, CardSnapshot>): CardSnapshot | undefined
{
  const texto = `${r.itemId ?? ''} ${r.secaoId} ${r.texto}`.toUpperCase();
  for (const m of texto.matchAll(RE_CODIGO_CARD))
  {
    const card = mapaCards.get(m[1]!);
    if (card) return card;
  }
  return undefined;
}

function respostaPendente(
  codigoLink: string,
  r: RespostaInterativa,
  tratativas: Record<string, TratativaRetorno>,
  mapaCards: Map<string, CardSnapshot>,
): boolean
{
  const trat = tratativas[chaveTratativa(codigoLink, r.id)];
  if (trat && (trat.status === 'resolvido' || trat.status === 'arquivado')) return false;
  const card = cardVinculadoDaResposta(r, mapaCards);
  if (card && estaConcluido(card)) return false;
  return true;
}

function recalcular()
{
  const dadosAtuais = ultimosDados ?? carregar();
  const tratativas = dadosAtuais.tratativasRetorno ?? {};
  const mapaCards = mapaCardsMaisRecentes(dadosAtuais);
  const porCodigo: Record<string, { total: number; duvidas: number }> = {};
  let total = 0;
  let duvidas = 0;

  for (const [codigo, lista] of respostasBrutas.entries())
  {
    const pendentes = lista.filter((r) => respostaPendente(codigo, r, tratativas, mapaCards));
    const duv = pendentes.filter((r) => r.marca === 'duvida').length;
    porCodigo[codigo] = { total: pendentes.length, duvidas: duv };
    total += pendentes.length;
    duvidas += duv;
  }

  retornosResumo.porCodigo = porCodigo;
  retornosResumo.total = total;
  retornosResumo.duvidas = duvidas;

  const lista: ItemRetornoSemana[] = [];
  for (const [codigo, respostas] of respostasBrutas.entries())
  {
    for (const r of respostas)
    {
      if (!r.id) continue;
      const trat = tratativas[chaveTratativa(codigo, r.id)];
      lista.push({
        chave: chaveTratativa(codigo, r.id),
        codigoLink: codigo,
        id: r.id,
        nome: r.nome,
        texto: r.texto,
        marca: r.marca ?? '',
        status: trat?.status ?? 'aberto',
        ...(trat?.resposta ? { resposta: trat.resposta } : {}),
        secaoId: r.secaoId,
        ...(r.itemId ? { itemId: r.itemId } : {}),
      });
    }
  }
  retornosItens.lista = lista;
}

export function sincronizarRetornosComDados(dados: Dados): void
{
  ultimosDados = dados;
  recalcular();
}

export async function iniciarMonitorRetornos(): Promise<void>
{
  if (iniciado || !nuvemLigada()) return;
  iniciado = true;
  try
  {
    const lista = await minhasPublicacoes();
    const codigos = lista.filter((p) => p.ativo).map((p) => p.codigo);
    for (const c of canceladores) c();
    canceladores = [];
    for (const codigo of codigos)
    {
      const unsub = await ouvirRespostas(
        codigo,
        (respostas: RespostaInterativa[]) =>
        {
          respostasBrutas.set(codigo, respostas);
          recalcular();
        },
        () =>
        {
          // falha silenciosa
        },
      );
      canceladores.push(unsub);
    }
  }
  catch
  {
    iniciado = false;
  }
}
