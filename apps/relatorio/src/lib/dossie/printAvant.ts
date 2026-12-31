import { CODIGO_ORFAO, correlacionarLote, detectarOrigem, juntarCard, lerCards, semAcento, similaridadeTextos, type CardSnapshot, type EntradaLote, type Pessoa } from '@supervisao/core';
import { niveisDoPainel, semNivelComoPrioridade } from '#lib/painel/nivelDoPainel.ts';
import { dataMaisRecente, prazoDoCard } from '#lib/prazoAvant.ts';
import { tituloLimpoDemanda } from './guiaDossie.ts';
import { converterCardsSnapshotParaItensDossie, estimarHorasContextuaisDossie, formatarDataBrDossie, horasBaseDaDificuldade, parseDuracaoHoras } from './parserAvantExpandido.ts';
import { mudancasDoPrazo } from './pdfVetorial/ondas.ts';
import { situacaoDoItem, type DossieVivo, type ItemDossie, type MudancasItemDossie } from './typesDossie.ts';

export interface MudancaDoPrint
{
  id: string;
  codigo: string;
  tarefa: string;
  rotulo: string;
  antes: string;
  depois: string;
  aviso?: string;
  marcada: boolean;
  mudancas: MudancasItemDossie;
  nova?: ItemDossie;
}

export interface LeituraDosPrints
{
  mudancas: MudancaDoPrint[];
  lidas: number;
  semCodigo: number;
  // a coluna Tempo e o "rodando há" contam desde a abertura, noite e fim de semana incluídos: não são horas de trabalho
  soTempoCorrido: boolean;
}

// prints escolhidos ao criar o dossiê, à espera de o dossiê abrir para serem conferidos
export const printsParaConferir: { arquivos: File[] } = { arquivos: [] };

const RE_CAMPO_HORAS = /(?:horas|tempo|esfor[cç]o)\s+(?:previst|estimad|planejad)[ao]s?|estimativa(?:\s+de\s+(?:horas|tempo|esfor[cç]o))?/i;
const RE_DURACAO = /\d+:\d{2}\b|\d+(?:[.,]\d+)?\s*(?:minutos|min|horas?|hs?|dias?|d)\b/i;
const RE_DIFICULDADE = /n[ií]vel de dificuldade\s*:?\s*((?:n[ií]vel\s*)?\d[^\n]{0,60}|at[eé]\s*\d+\s*dias[^\n]{0,30})/i;

// horas de trabalho só quando a tela do card tem um campo próprio para isso
export function horasPrevistasNoTexto(texto: string): number | undefined
{
  const linhas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const [i, linha] of linhas.entries())
  {
    const campo = linha.match(RE_CAMPO_HORAS);
    if (!campo || (campo.index! > 0 && linha !== linha.toUpperCase())) continue;
    const resto = linha.slice(campo.index! + campo[0].length);
    const valor = resto.match(RE_DURACAO)?.[0] ?? (/\d/.test(resto) ? undefined : linhas[i + 1]?.match(RE_DURACAO)?.[0]);
    const horas = parseDuracaoHoras(valor).horas;
    if (horas) return horas;
  }
  return undefined;
}

const fmtHoras = (horas: number | undefined) => (horas ? `${horas.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}h` : 'sem horas');
const ddmm = (iso: string | undefined) => (iso ? formatarDataBrDossie(iso) : 'sem data');
const meiaHora = (horas: number) => Math.max(1, Math.round(horas * 2) / 2);

function fracaoQueFalta(progresso: string | undefined): number
{
  const [feitas, total] = (progresso ?? '').split('/').map(Number);
  return total ? Math.max(0.2, (total - feitas!) / total) : 1;
}

function cardDoItem(item: ItemDossie): CardSnapshot
{
  return { codigo: item.codigo, titulo: item.titulo, descricaoCompleta: item.titulo, sistema: item.modulo, responsaveis: item.responsavel ? [item.responsavel] : [], origens: ['demandas'] };
}

// a imagem troca 0 por 8 ou 9 no código (DEV-048 vira DEV-948): o título diz de qual tarefa é a linha
function codigoPeloTitulo(card: CardSnapshot, dossie: DossieVivo): string | undefined
{
  const texto = card.descricaoCompleta ?? card.titulo ?? '';
  if (texto.length < 15) return undefined;
  const fim = card.codigo.slice(-2);
  return Object.values(dossie.itens).find((item) => item.codigo.endsWith(fim) && similaridadeTextos(tituloLimpoDemanda(texto), item.titulo) >= 0.6)?.codigo;
}

interface CardLido
{
  card: CardSnapshot;
  aviso?: string;
  horas?: number;
  dificuldade?: string;
}

function juntarLeituras(textos: string[], dossie: DossieVivo): { cards: Map<string, CardLido>; semCodigo: number }
{
  const prefixo = (dossie.projeto.split('/')[0] || 'DEV').toUpperCase();
  const pessoas: Pessoa[] = dossie.equipe.map((p) => ({ id: p.nome, nome: p.nome, capacidadeHorasSemana: p.horasSemanais }));
  const codigosConhecidos = Object.keys(dossie.itens);
  const entradas: EntradaLote[] = textos.map((texto, i) => ({ id: String(i), origem: detectarOrigem(texto), cards: semNivelComoPrioridade(texto, prefixo, lerCards(texto, { prefixo, pessoas, codigosConhecidos, hoje: dossie.dataReferencia })) }));
  const lote = correlacionarLote(entradas, Object.values(dossie.itens).map(cardDoItem), pessoas);
  const cards = new Map<string, CardLido>();
  let semCodigo = 0;
  for (const id of lote.ordemProcessamento)
  {
    const entrada = entradas[Number(id)]!;
    const texto = textos[Number(id)]!;
    const ligado = lote.porCaptura.get(id)!;
    const niveis = niveisDoPainel(texto, prefixo);
    if (!entrada.cards.length) semCodigo += 1;
    for (const lido of entrada.cards)
    {
      const orfao = lido.codigo === CODIGO_ORFAO;
      const parecido = orfao || dossie.itens[lido.codigo] ? undefined : codigoPeloTitulo(lido, dossie);
      const codigo = orfao ? ligado.cardPaiVinculado : parecido ?? lido.codigo;
      if (!codigo)
      {
        semCodigo += 1;
        continue;
      }
      const { titulo: tituloLido, ...semTitulo } = lido;
      // na imagem a coluna Tipo às vezes cola no começo da descrição
      const titulo = lido.sistema && tituloLido?.toLowerCase().startsWith(`${lido.sistema.toLowerCase()} `) ? tituloLido.slice(lido.sistema.length + 1) : tituloLido;
      const card: CardSnapshot = { ...(orfao ? semTitulo : { ...semTitulo, ...(titulo ? { titulo } : {}) }), codigo };
      const anterior = cards.get(codigo);
      const aviso = anterior?.aviso
        ?? (orfao ? 'Print sem código, ligado pelo texto' : parecido ? `Código lido como ${lido.codigo}` : lido.avisosLeitura?.some((a) => /código|mais de um card|colunas/.test(a)) ? 'Leitura duvidosa' : undefined);
      const horas = entrada.origem === 'card' ? horasPrevistasNoTexto(texto) : undefined;
      const nivel = niveis.get(lido.codigo);
      const dificuldade = entrada.origem === 'card' ? texto.match(RE_DIFICULDADE)?.[1] : nivel ? `Nível ${nivel}` : undefined;
      cards.set(codigo, {
        ...anterior,
        card: anterior ? juntarCard(anterior.card, card) : card,
        ...(aviso ? { aviso } : {}),
        ...(horas ? { horas } : {}),
        ...(dificuldade && horasBaseDaDificuldade(dificuldade) ? { dificuldade } : {}),
      });
    }
  }
  return { cards, semCodigo };
}

function mudancaDeHoras(item: ItemDossie, lido: CardLido): Pick<MudancaDoPrint, 'rotulo' | 'antes' | 'depois' | 'mudancas'> | undefined
{
  const { etapasConcluidas: feitas, etapasTotal: total } = lido.card;
  // uma linha solta que começa com número não é lista de etapas, e zero etapa feita não muda nada
  const progresso = total && total > 1 && feitas !== undefined && feitas <= total && (feitas || item.progressoEtapas) ? `${feitas}/${total}` : undefined;
  const etapas: MudancasItemDossie = progresso && progresso !== item.progressoEtapas ? { progressoEtapas: progresso, ...(lido.card.etapaAtual ? { etapaAtual: lido.card.etapaAtual } : {}) } : {};
  const nomeEtapas = progresso ? `${feitas} de ${total} etapas feitas` : '';
  if (lido.horas)
  {
    return lido.horas === item.horasNominais && item.origemHoras === 'informada'
      ? undefined
      : { rotulo: 'Horas', antes: fmtHoras(item.horasNominais), depois: `${fmtHoras(lido.horas)}, do AVANT`, mudancas: { ...etapas, horasNominais: lido.horas, origemHoras: 'informada' } };
  }
  // horas digitadas por ela valem mais do que a conta por etapas
  if (item.origemHoras !== 'informada' && (lido.dificuldade || etapas.progressoEtapas))
  {
    const inteira = lido.dificuldade
      ? estimarHorasContextuaisDossie({ modulo: item.modulo, prioridade: item.prioridadeOriginal, titulo: item.titulo, dificuldade: lido.dificuldade })
      : (item.horasNominais ?? 0) / fracaoQueFalta(item.progressoEtapas);
    const horas = meiaHora(inteira * fracaoQueFalta(progresso ?? item.progressoEtapas));
    if (horas !== item.horasNominais)
    {
      const motivo = [lido.dificuldade ? 'nível de dificuldade' : '', nomeEtapas].filter(Boolean).join(', ');
      return { rotulo: 'Horas', antes: fmtHoras(item.horasNominais), depois: `${fmtHoras(horas)} (${motivo})`, mudancas: { ...etapas, horasNominais: horas, origemHoras: 'estimada' } };
    }
  }
  return etapas.progressoEtapas
    ? { rotulo: 'Etapas', antes: item.progressoEtapas ? `${item.progressoEtapas.replace('/', ' de ')} feitas` : 'sem etapas', depois: nomeEtapas, mudancas: etapas }
    : undefined;
}

export function lerPrintsDoAvant(textos: string[], dossie: DossieVivo): LeituraDosPrints
{
  const { cards, semCodigo } = juntarLeituras(textos, dossie);
  const mudancas: MudancaDoPrint[] = [];
  for (const [codigo, lido] of cards)
  {
    const { card, aviso } = lido;
    const item = dossie.itens[codigo];
    const incluir = (parte: Pick<MudancaDoPrint, 'rotulo' | 'antes' | 'depois' | 'mudancas'> & Partial<MudancaDoPrint>) =>
      mudancas.push({ id: `${codigo}-${parte.rotulo}`, codigo, tarefa: tituloLimpoDemanda(item?.titulo ?? parte.nova?.titulo ?? codigo), marcada: !aviso, ...(aviso ? { aviso } : {}), ...parte });
    const prazo = dataMaisRecente(card.abertura, prazoDoCard(card));
    const status = semAcento(card.statusCard ?? '').toLowerCase();
    const situacao = card.situacao === 'concluido' || status === 'resolvido' ? 'concluida' : status === 'cancelado' ? 'cancelada' : undefined;

    if (!item)
    {
      const nova = situacao ? undefined : converterCardsSnapshotParaItensDossie([prazo ? { ...card, vencimento: prazo } : card], [], { prefixo: codigo.split('-')[0]!, parametros: dossie.parametros, dataReferencia: dossie.dataReferencia }).itens[0];
      if (nova && card.titulo) incluir({ rotulo: 'Tarefa nova', antes: '', depois: `${nova.responsavel || 'sem responsável'}, ${ddmm(nova.vencimento)}`, mudancas: {}, nova });
      continue;
    }
    if (situacaoDoItem(item) !== 'ativa') continue;
    if (situacao)
    {
      incluir({ rotulo: 'Situação', antes: item.statusOriginal, depois: situacao === 'concluida' ? 'Concluída' : 'Cancelada', mudancas: { situacao, concluida: situacao === 'concluida' } });
      continue;
    }
    if (prazo && prazo !== item.vencimento)
    {
      const recuo = Boolean(item.vencimento && prazo < item.vencimento);
      incluir({ rotulo: 'Prazo', antes: ddmm(item.vencimento), depois: ddmm(prazo), mudancas: mudancasDoPrazo(item, prazo, dossie), ...(recuo ? { marcada: false, aviso: aviso ?? 'Antes do prazo atual' } : {}) });
    }
    const horas = mudancaDeHoras(item, lido);
    if (horas) incluir(horas);
    // na tela de etapas o nome lido é o da etapa, não o do dono da tarefa
    const dono = card.etapas?.length ? undefined : dossie.equipe.find((p) => p.nome === (card.responsavelEtapaAtual ?? card.responsaveis[0]))?.nome;
    if (dono && semAcento(dono) !== semAcento(item.responsavel)) incluir({ rotulo: 'Responsável', antes: item.responsavel || 'sem responsável', depois: dono, mudancas: { responsavel: dono } });
    if (card.statusCard && status !== semAcento(item.statusOriginal).toLowerCase()) incluir({ rotulo: 'Situação', antes: item.statusOriginal, depois: card.statusCard, mudancas: { statusOriginal: card.statusCard } });
  }
  return {
    mudancas,
    lidas: cards.size,
    semCodigo,
    soTempoCorrido: ![...cards.values()].some((l) => l.horas) && [...cards.values()].some(({ card }) => Boolean(card.tempoTotalMin) || card.etapas?.some((e) => e.tempoRodandoHoras)),
  };
}

// várias mudanças da mesma tarefa viram um lote só
export function mutacoesDoPrint(mudancas: MudancaDoPrint[]): { codigo: string; mudancas: MudancasItemDossie }[]
{
  const porCodigo = new Map<string, MudancasItemDossie>();
  for (const m of mudancas) if (!m.nova) porCodigo.set(m.codigo, { ...porCodigo.get(m.codigo), ...m.mudancas });
  return [...porCodigo].map(([codigo, juntas]) => ({ codigo, mudancas: juntas }));
}
