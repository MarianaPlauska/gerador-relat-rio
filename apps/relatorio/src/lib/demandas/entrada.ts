import { estaConcluido, idCurto, similaridadeTextos, somarDias, type CardSnapshot } from '@supervisao/core';
import type { Dados } from '../armazenamento.ts';
import { tituloLimpoDemanda } from '../dossie/guiaDossie.ts';
import { fotoDoProjeto } from '../minhasDemandas.ts';
import { citadosNoTexto } from '../impacto.ts';
import { criarDemanda, type CamposDemanda, type DadosOrbis } from './crudDemandas.ts';

// Caixa de entrada: todo pedido chega aqui, venha de onde vier, e sai com uma decisão registrada.
// Card novo do AVANT também passa por aqui, mas continua sendo dele: recusar só tira do plano do Orbis.

export const ORIGENS = ['Teams', 'E-mail', 'Reunião', 'Telefone', 'Cliente', 'Outro'] as const;
export type OrigemPedido = (typeof ORIGENS)[number] | 'AVANT' | 'Ata' | 'Retorno';
export type EstadoPedido = 'nova' | 'adiada' | 'aceita' | 'recusada' | 'duplicada';

export interface NovoPedido
{
  titulo: string;
  descricao?: string | undefined;
  origem: OrigemPedido;
  // quem pediu, como veio escrito
  de?: string | undefined;
  projeto: string;
  modulo?: string | undefined;
  prioridade?: string | undefined;
  responsavel?: string | undefined;
  horas?: number | undefined;
  prazo?: string | undefined;
  // de onde foi mandado dentro do Orbis (ata, retorno), para o mesmo item não entrar duas vezes
  referencia?: string | undefined;
}

export interface PedidoEntrada extends NovoPedido
{
  id: string;
  chegouEm: string;
  registradoPor: string;
  estado: EstadoPedido;
  // card do AVANT que este pedido representa
  cardAvant?: string | undefined;
  adiadaAte?: string | undefined;
  motivo?: string | undefined;
  // demanda criada, ou a que já existia quando é repetido
  codigo?: string | undefined;
  decididaEm?: string | undefined;
  decididaPor?: string | undefined;
}

const DIAS_NOVA = 7;
const DIAS_CONCLUIDA_RECENTE = 30;
const SEMELHANCA_MINIMA = 0.55;
const pastaDe = (dados: Dados, pasta?: string) => (pasta ?? dados.prefixo ?? 'DEV').toUpperCase();
const cancelado = (c: CardSnapshot) => /cancel/i.test(c.statusCard ?? '');
const aberto = (c: CardSnapshot) => !estaConcluido(c) && !cancelado(c);
export const limpar = (texto: string) => tituloLimpoDemanda(texto).replace(/\s*[—–]\s*/g, ' - ').trim();

function doCard(card: CardSnapshot, projeto: string): NovoPedido
{
  return {
    titulo: limpar(card.titulo?.trim() || card.codigo),
    descricao: card.descricaoCompleta,
    origem: 'AVANT',
    projeto,
    modulo: card.sistema,
    prioridade: card.prioridadeCard,
    responsavel: card.responsavelEtapaAtual ?? card.responsaveis[0],
    horas: card.horasEstimadas,
    prazo: (card.vencimento ?? card.previsao)?.slice(0, 10),
  };
}

// card aberto do AVANT que chegou nos últimos sete dias e ainda não teve decisão
export function novasDoAvant(dados: DadosOrbis, hoje: string): PedidoEntrada[]
{
  const desde = somarDias(hoje, -DIAS_NOVA);
  const decididos = new Set((dados.entrada ?? []).map((p) => p.cardAvant));
  const novas: PedidoEntrada[] = [];
  for (const projeto of new Set(dados.fotos.map((f) => pastaDe(dados, f.pasta))))
  {
    const fotos = dados.fotos.filter((f) => pastaDe(dados, f.pasta) === projeto && f.cards?.length).sort((a, b) => a.data.localeCompare(b.data));
    const estreia = new Map<string, string>();
    for (const f of fotos) for (const c of f.cards) if (!estreia.has(c.codigo)) estreia.set(c.codigo, f.data);
    for (const card of fotos.at(-1)?.cards ?? [])
    {
      if (!aberto(card) || dados.nativas?.[card.codigo] || decididos.has(card.codigo)) continue;
      const surgiu = estreia.get(card.codigo)!;
      // na primeira leitura do projeto tudo aparece junto: sem data de abertura, não dá para dizer que é novo
      const chegouEm = card.abertura?.slice(0, 10) ?? (surgiu > fotos[0]!.data ? surgiu : '');
      if (chegouEm < desde || chegouEm > hoje) continue;
      novas.push({ ...doCard(card, projeto), id: `avant:${card.codigo}`, cardAvant: card.codigo, chegouEm, registradoPor: 'AVANT', estado: 'nova' });
    }
  }
  return novas;
}

const cardDo = (dados: Dados, projeto: string, codigo: string) => fotoDoProjeto(dados, projeto)?.cards.find((c) => c.codigo === codigo);

// o que espera decisão hoje: as novas e as adiadas cuja data chegou. Mais recente primeiro.
export function pendentesDaEntrada(dados: DadosOrbis, hoje: string): PedidoEntrada[]
{
  const guardadas = (dados.entrada ?? [])
    .filter((p) => p.estado === 'nova' || (p.estado === 'adiada' && (p.adiadaAte ?? '') <= hoje))
    .flatMap((p) =>
    {
      if (!p.cardAvant) return [p];
      const card = cardDo(dados, p.projeto, p.cardAvant);
      return card && aberto(card) ? [{ ...p, ...doCard(card, p.projeto) }] : [];
    });
  return [...guardadas, ...novasDoAvant(dados, hoje)].sort((a, b) => b.chegouEm.localeCompare(a.chegouEm) || a.titulo.localeCompare(b.titulo));
}

export const adiadasDaEntrada = (dados: DadosOrbis, hoje: string): PedidoEntrada[] =>
  (dados.entrada ?? []).filter((p) => p.estado === 'adiada' && (p.adiadaAte ?? '') > hoje).sort((a, b) => a.adiadaAte!.localeCompare(b.adiadaAte!));

export const decididasDaEntrada = (dados: DadosOrbis): PedidoEntrada[] =>
  (dados.entrada ?? []).filter((p) => p.estado === 'aceita' || p.estado === 'recusada' || p.estado === 'duplicada').sort((a, b) => (b.decididaEm ?? '').localeCompare(a.decididaEm ?? ''));

export const jaNaEntrada = (dados: DadosOrbis, referencia: string): boolean => (dados.entrada ?? []).some((p) => p.referencia === referencia);

export function registrarPedidos(dados: DadosOrbis, novos: NovoPedido[], por: string, em: string): PedidoEntrada[]
{
  const pedidos = novos
    .filter((n) => n.titulo.trim() && !(n.referencia && jaNaEntrada(dados, n.referencia)))
    .map((n): PedidoEntrada => ({ ...n, titulo: limpar(n.titulo), projeto: n.projeto.toUpperCase(), id: idCurto(), chegouEm: em, registradoPor: por, estado: 'nova' }));
  if (pedidos.length) dados.entrada = [...(dados.entrada ?? []), ...pedidos];
  return pedidos;
}

function decidir(dados: DadosOrbis, id: string, em: string, mudar: (pedido: PedidoEntrada) => PedidoEntrada): PedidoEntrada
{
  const pedido = (dados.entrada ?? []).find((p) => p.id === id) ?? novasDoAvant(dados, em.slice(0, 10)).find((p) => p.id === id);
  if (!pedido) throw new Error('Esse pedido não está mais na entrada.');
  // a descrição do card do AVANT continua na leitura dele, não precisa de cópia
  const novo = mudar(pedido.cardAvant ? { ...pedido, descricao: undefined } : pedido);
  dados.entrada = [...(dados.entrada ?? []).filter((p) => p.id !== id), novo];
  return novo;
}

const semDecisao = ({ adiadaAte: _a, motivo: _m, codigo: _c, decididaEm: _e, decididaPor: _p, ...resto }: PedidoEntrada) => resto;

// pedido novo vira demanda ORB; card do AVANT só recebe a decisão, porque a demanda já existe lá
export function aceitarPedido(dados: DadosOrbis, id: string, campos: CamposDemanda | undefined, por: string, em: string): PedidoEntrada
{
  return decidir(dados, id, em, (p) =>
  {
    const codigo = p.cardAvant ?? criarDemanda(dados, campos ?? { titulo: p.titulo, descricao: p.descricao }, por, em, p.projeto).codigo;
    return { ...semDecisao(p), estado: 'aceita', codigo, decididaEm: em, decididaPor: por };
  });
}

// só logo depois de aceitar: tira a demanda recém-criada e devolve o pedido para a entrada
export function desfazerAceite(dados: DadosOrbis, id: string): void
{
  const pedido = (dados.entrada ?? []).find((p) => p.id === id && p.estado === 'aceita');
  if (!pedido?.codigo) return;
  const codigo = pedido.codigo;
  if (!pedido.cardAvant)
  {
    dados.fotos = dados.fotos.map((f) => (f.cards?.some((c) => c.codigo === codigo) ? { ...f, cards: f.cards.filter((c) => c.codigo !== codigo) } : f));
    dados.nativas = Object.fromEntries(Object.entries(dados.nativas ?? {}).filter(([outro]) => outro !== codigo));
    dados.demandasExtras = Object.fromEntries(Object.entries(dados.demandasExtras ?? {}).filter(([outro]) => outro !== codigo));
    dados.transicoes = (dados.transicoes ?? []).filter((t) => t.codigo !== codigo);
  }
  voltarParaEntrada(dados, id);
}

export function recusarPedido(dados: DadosOrbis, id: string, motivo: string, por: string, em: string): PedidoEntrada
{
  return decidir(dados, id, em, (p) => ({ ...semDecisao(p), estado: 'recusada', ...(motivo.trim() ? { motivo: motivo.trim() } : {}), decididaEm: em, decididaPor: por }));
}

export function adiarPedido(dados: DadosOrbis, id: string, ate: string, por: string, em: string): PedidoEntrada
{
  if (!ate || ate <= em.slice(0, 10)) throw new Error('Escolha uma data depois de hoje.');
  return decidir(dados, id, em, (p) => ({ ...semDecisao(p), estado: 'adiada', adiadaAte: ate, decididaEm: em, decididaPor: por }));
}

export function marcarDuplicada(dados: DadosOrbis, id: string, codigo: string, por: string, em: string): PedidoEntrada
{
  const alvo = codigo.trim().toUpperCase();
  return decidir(dados, id, em, (p) =>
  {
    if (!alvo) throw new Error('Diga qual é a demanda que já existe.');
    if (alvo === p.cardAvant) throw new Error('Escolha outra demanda: esta é o próprio pedido.');
    if (!dados.fotos.some((f) => f.cards?.some((c) => c.codigo.toUpperCase() === alvo))) throw new Error(`Não achei ${alvo} nas demandas.`);
    return { ...semDecisao(p), estado: 'duplicada', codigo: alvo, decididaEm: em, decididaPor: por };
  });
}

export function voltarParaEntrada(dados: DadosOrbis, id: string): void
{
  dados.entrada = (dados.entrada ?? []).map((p) => (p.id === id ? { ...semDecisao(p), estado: 'nova' as const } : p));
}

// cards do AVANT que ela recusou, marcou como repetidos ou adiou para depois desta sexta: fora do plano da semana
export function foraDoPlano(dados: DadosOrbis, sexta: string): Set<string>
{
  return new Set((dados.entrada ?? [])
    .filter((p) => p.cardAvant && (p.estado === 'recusada' || p.estado === 'duplicada' || (p.estado === 'adiada' && (p.adiadaAte ?? '') > sexta)))
    .map((p) => p.cardAvant!));
}

export interface Parecida
{
  codigo: string;
  titulo: string;
  porque: string;
  concluida: boolean;
}

export function parecidasCom(dados: DadosOrbis, pedido: Pick<PedidoEntrada, 'titulo' | 'descricao' | 'projeto' | 'cardAvant'>, hoje: string): Parecida[]
{
  const desde = somarDias(hoje, -DIAS_CONCLUIDA_RECENTE);
  const texto = `${pedido.titulo} ${pedido.descricao ?? ''}`;
  const cards = (fotoDoProjeto(dados, pedido.projeto)?.cards ?? [])
    .filter((c) => c.codigo !== pedido.cardAvant && !cancelado(c) && (!estaConcluido(c) || (c.concluidoEm ?? '') >= desde));
  const citados = new Set(citadosNoTexto(texto, cards));
  return cards
    .map((c) => ({ c, nota: citados.has(c.codigo) ? 1 : similaridadeTextos(pedido.titulo, limpar(c.titulo ?? '')) }))
    .filter(({ nota }) => nota >= SEMELHANCA_MINIMA)
    .sort((a, b) => b.nota - a.nota || a.c.codigo.localeCompare(b.c.codigo))
    .slice(0, 3)
    .map(({ c }) => ({ codigo: c.codigo, titulo: limpar(c.titulo ?? ''), porque: citados.has(c.codigo) ? 'citada no pedido' : 'texto parecido', concluida: estaConcluido(c) }));
}

export interface TextoPedido
{
  titulo: string;
  descricao: string;
}

const MARCADOR = /^\s*(?:[-*•▪◦]|\d{1,2}[.)])\s+/;
const SAUDACAO = /^(?:oi+|ol[áa]|bom dia|boa tarde|boa noite|prezad[oa]s?|e a[íi])\b[^.:?]{0,40}$/i;
const TITULO_MAX = 120;

function separar(linhas: string[]): TextoPedido
{
  const uteis = linhas.map((l) => l.trim()).filter(Boolean);
  const inicio = uteis.length > 1 && SAUDACAO.test(uteis[0]!.replace(/[,!.]+$/, '')) ? 1 : 0;
  const primeira = uteis[inicio] ?? '';
  const resto = uteis.slice(inicio + 1).join('\n');
  if (primeira.length <= TITULO_MAX) return { titulo: primeira, descricao: resto };
  const frase = primeira.split(/(?<=[.!?])\s+/)[0]!;
  const corte = primeira.lastIndexOf(' ', TITULO_MAX - 3);
  const titulo = frase.length <= TITULO_MAX ? frase : `${primeira.slice(0, corte > 40 ? corte : TITULO_MAX - 3)}...`;
  return { titulo, descricao: [primeira, resto].filter(Boolean).join('\n') };
}

// a primeira linha vira o título. Lista com marcador vira um pedido por item, com o que estiver embaixo de cada um.
export function lerPedidos(texto: string): TextoPedido[]
{
  const linhas = texto.replace(/\r/g, '').split('\n');
  const marcadas = linhas.filter((l) => MARCADOR.test(l));
  if (marcadas.length < 2) return texto.trim() ? [separar(linhas)] : [];
  const grupos: string[][] = [];
  for (const linha of linhas)
  {
    if (MARCADOR.test(linha)) grupos.push([linha.replace(MARCADOR, '')]);
    else if (grupos.length && linha.trim()) grupos.at(-1)!.push(linha);
  }
  return grupos.map(separar).filter((p) => p.titulo);
}

export const lerComoUmSo = (texto: string): TextoPedido[] => (texto.trim() ? [separar(texto.replace(/\r/g, '').split('\n'))] : []);
