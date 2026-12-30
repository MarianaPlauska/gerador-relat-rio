import { semAcento } from '@supervisao/core';
import { normalizarPtBr, tokenizarPtBr } from '../correlacao/motorCorrelacao.ts';
import { higienizarTextoPdf } from '../pdfHigiene.ts';
import { classificarPrioridade, cabeAoResponsavel, mesmoResponsavelDossie, PESO_PRIORIDADE } from '../dossie/agenteDecisao.ts';
import {
  contarDiasUteisDossie,
  descreverDiaNaoUtilBrRj,
  extrairChaveCard,
  formatarDataBrDossie,
  somarDiasIsoDossie,
  somarDiasUteisDossie,
} from '../dossie/parserAvantExpandido.ts';
import { NOMES_MES, periodoDoDossie, type BasePeriodo, type PeriodoDossie } from '../dossie/periodoDossie.ts';
import type { DossieVivo, ItemDossie, MudancasItemDossie, ParametrosSimulacao } from '../dossie/typesDossie.ts';
import { decidirIntencao, impactoDaIntencao, type IntencaoLeitura } from '../semana/interpretadorSemana.ts';

export type AncoraTemporal = 'DEZ_IMEDIATO' | 'VIRADA_DEZ_JAN' | 'MEIO_JAN_27' | 'Q1_2027';
export type JanelaPlano = AncoraTemporal | 'JANEIRO' | 'ESPERA' | 'PAUSADO' | 'FORA_DO_DOSSIE';
export type TipoFlagAnotacao = 'EXPANSAO_ESCOPO' | 'REGRA_NEGOCIO' | 'DUVIDA_ARQUITETURA' | 'BLOQUEIO_EXTERNO';
export type TipoAlertaAnotacao =
  | 'choque_contratual'
  | 'escopo_mvp'
  | 'bloqueio_externo'
  | 'deslocamento_capacidade'
  | 'pausa_p2'
  | 'card_fora_do_dossie';

export interface FlagAnotacao
{
  tipo: TipoFlagAnotacao;
  rotulo: string;
}

export interface CardAnotacao
{
  codigo: string;
  dono?: string;
  ancora?: AncoraTemporal;
  concluir?: boolean;
  origemAncora: 'linha' | 'secao' | 'continuacao' | 'nenhuma';
  flags: FlagAnotacao[];
  trechos: string[];
}

export interface JanelaAncora
{
  rotulo: string;
  inicio: string;
  fim: string;
}

export interface MovimentoAnotacao
{
  codigo: string;
  titulo: string;
  responsavel: string;
  origemDono: 'anotacao' | 'dossie' | 'sem_dono';
  antes: JanelaPlano;
  depois: JanelaPlano;
  moveu: boolean;
  origem: 'anotacao' | 'capacidade';
  acao: 'concluir' | 'mover' | 'manter';
  intencao: IntencaoLeitura;
  impacto: string;
  horasProjetadas: number;
  mudancas: MudancasItemDossie;
  motivo: string;
}

export interface AlertaAnotacao
{
  tipo: TipoAlertaAnotacao;
  codigos: string[];
  texto: string;
}

export interface OcupacaoAnotacao
{
  nome: string;
  capacidadeHoras: number;
  horasAntes: number;
  horasDepois: number;
  pctAntes: number;
  pctDepois: number;
}

export interface ResultadoAnotacoes
{
  textoNormalizado: string;
  cards: CardAnotacao[];
  linhasIgnoradas: string[];
  movimentos: MovimentoAnotacao[];
  alertas: AlertaAnotacao[];
  ocupacao: OcupacaoAnotacao[];
  diasUteisDezembro: number;
  ajusteParametros?: Partial<ParametrosSimulacao>;
  previa: string;
}

type DossieAnotacoes = Pick<DossieVivo, 'itens' | 'parametros' | 'equipe' | 'dataReferencia'>;

export function rotulosDasJanelas(dossie: BasePeriodo): Record<JanelaPlano, string>
{
  const p = periodoDoDossie(dossie);
  return {
    DEZ_IMEDIATO: `${p.Atual} (agora)`,
    VIRADA_DEZ_JAN: p.viraAno ? 'Virada' : `Início de ${p.seguinte}`,
    MEIO_JAN_27: p.viraAno ? 'Meio de janeiro' : `Fim de ${p.seguinte}`,
    Q1_2027: p.viraAno ? '1º trimestre' : p.janelas.Q1.rotulo,
    JANEIRO: p.Seguinte,
    ESPERA: 'Em espera',
    PAUSADO: 'Pausado',
    FORA_DO_DOSSIE: 'Fora do dossiê',
  };
}

export const TETO_OCUPACAO_PCT = 85;

const TERCEIROS_CONHECIDOS = ['marzano', 'gsh', 'evandro', 'daiane'];

const PALAVRAS_DE_LIGACAO = new Set([
  'adiantar', 'para', 'pra', 'pro', 'agora', 'mover', 'jogar', 'deixar', 'passar', 'mexer', 'na', 'no', 'a', 'o',
  'de', 'da', 'do', 'ate', 'e', 'em', 'virada', 'meio', 'meados', 'janeiro', 'jan', 'tri', 'trimestre', 'primeiro',
  '1', '1o', 'q1', 'imediato', 'dezembro', 'este', 'mes', 'secao', 'onda', '-', ':',
  ...NOMES_MES.map((mes) => mes.replace('ç', 'c')), 'fim', 'final', 'inicio', 'quinzena',
]);

const arred1 = (n: number) => Math.round(n * 10) / 10;
const limpar = (t: string) => higienizarTextoPdf(t.replace(/\s+/g, ' ').trim());
const capitalizar = (t: string) => (t ? t[0]!.toUpperCase() + t.slice(1) : t);

export function janelasDasAncoras(dossie: BasePeriodo): Record<AncoraTemporal, JanelaAncora>
{
  const { janelas, viraAno, mesSeguinte } = periodoDoDossie(dossie);
  const rotulos = rotulosDasJanelas(dossie);
  return {
    DEZ_IMEDIATO: { ...janelas.DEZ, rotulo: rotulos.DEZ_IMEDIATO },
    VIRADA_DEZ_JAN: { ...janelas.VIRADA, rotulo: rotulos.VIRADA_DEZ_JAN },
    MEIO_JAN_27: { ...janelas.MEIO_JAN, rotulo: rotulos.MEIO_JAN_27 },
    Q1_2027: { ...janelas.Q1, rotulo: rotulos.Q1_2027, ...(viraAno ? { inicio: `${mesSeguinte}-04` } : {}) },
  };
}

export function normalizarAnotacao(texto: string): string
{
  return texto
    .replace(/\r\n?/g, '\n')
    .replace(/ /g, ' ')
    .replace(/\b(DEV|SST)[ \t]*(?:\n[ \t]*)?0*(\d{1,4})\b/g, (_m, p: string, n: string) => extrairChaveCard(`${p}-${n}`)?.codigo ?? _m)
    .replace(/\b(dev|sst)[ \t]*-[ \t]*0*(\d{1,4})\b/gi, (_m, p: string, n: string) => extrairChaveCard(`${p}-${n}`)?.codigo ?? _m)
    .replace(/\b(para|pra|pro|de|do|da|no|na|em|ate|até|com|a|o)[ \t]*\n[ \t]*(?![-•]|DEV-|SST-)(?=\S)/gi, '$1 ');
}

export function detectarAncora(textoNormalizado: string, periodo?: PeriodoDossie): AncoraTemporal | undefined
{
  if (periodo && !periodo.viraAno)
  {
    const tem = (mes: string) => new RegExp(`\\b(${semAcento(mes)}|${semAcento(mes).slice(0, 3)})\\b`).test(textoNormalizado);
    if (tem(periodo.seguinte)) return /\b(meio|meados|fim|final|2a|segunda)\b/.test(textoNormalizado) ? 'MEIO_JAN_27' : 'VIRADA_DEZ_JAN';
    if (NOMES_MES.some((mes) => mes !== periodo.atual && tem(mes)) || /\btri(mestre)?\b|\bq[1-4]\b/.test(textoNormalizado)) return 'Q1_2027';
    if (tem(periodo.atual) || /\badiantar\b|\bagora\b|\bimediat|\beste mes\b/.test(textoNormalizado)) return 'DEZ_IMEDIATO';
    return undefined;
  }
  if (/\b(1|1o|primeiro)\s*tri(mestre)?\b|\bq1\b|\b(fevereiro|fev|marco)\b/.test(textoNormalizado)) return 'Q1_2027';
  if (/\b(meio|meados)\s+(de\s+)?jan(eiro)?\b/.test(textoNormalizado)) return 'MEIO_JAN_27';
  if (/\bvirada\b/.test(textoNormalizado)) return 'VIRADA_DEZ_JAN';
  if (/\bjaneiro\b|\bjan\b/.test(textoNormalizado)) return 'MEIO_JAN_27';
  if (/\badiantar\b|\bagora\b|\bimediat|\beste mes\b|\bdezembro\b/.test(textoNormalizado)) return 'DEZ_IMEDIATO';
  return undefined;
}

export function linhaConclui(textoNormalizado: string): boolean
{
  return /\b(concluir|conclui|concluida|finalizar|finalizei|ja fiz|feito|encerrei)\b/.test(textoNormalizado);
}

export function extrairFlags(linha: string): FlagAnotacao[]
{
  const n = normalizarPtBr(linha);
  const flags: FlagAnotacao[] = [];
  const add = (tipo: TipoFlagAnotacao, rotulo: string) => flags.push({ tipo, rotulo });

  if (/\bfaturament/.test(n)) add('EXPANSAO_ESCOPO', 'Faturamento');
  if (/\brenova/.test(n)) add('EXPANSAO_ESCOPO', 'Renovação');
  if (/\bconcilia/.test(n)) add('EXPANSAO_ESCOPO', 'Conciliação');

  if (/\bcopi(ar|a)\b.*\bexames?\b/.test(n)) add('REGRA_NEGOCIO', 'Cópia de exames');
  if (/\bparametriza\w*\b.*\baso\b/.test(n)) add('REGRA_NEGOCIO', 'Parametrização ASO');
  if (/\badm(issional)?\b/.test(n) && /\bdemi(ssional)?\b/.test(n)) add('REGRA_NEGOCIO', 'Vínculo admissional e demissional');
  if (/\bvalidacao\b.*\bok\b|\bgate\b.*\bok\b/.test(n)) add('REGRA_NEGOCIO', 'Gate de validação OK');

  for (const pergunta of linha.match(/[^?.;"]*\?/g) ?? [])
  {
    const trecho = limpar(pergunta);
    if (trecho.length > 3) add('DUVIDA_ARQUITETURA', trecho);
  }

  const terceiros = TERCEIROS_CONHECIDOS.filter((t) => new RegExp(`\\b${t}\\b`).test(n));
  if (terceiros.length) add('BLOQUEIO_EXTERNO', terceiros.map((t) => (t === 'gsh' ? 'GSH' : capitalizar(t))).join(', '));
  else if (/\baguardando\b|\bdepende de\b|\benviar material\b/.test(n)) add('BLOQUEIO_EXTERNO', 'Terceiro não identificado');

  return flags;
}

function mesclarFlags(destino: FlagAnotacao[], novas: FlagAnotacao[]): void
{
  for (const f of novas)
  {
    if (!destino.some((d) => d.tipo === f.tipo && d.rotulo === f.rotulo)) destino.push(f);
  }
}

export function parsearAnotacoesGestao(
  texto: string,
  nomesEquipe: string[],
  periodo?: PeriodoDossie,
): { textoNormalizado: string; cards: CardAnotacao[]; linhasIgnoradas: string[] }
{
  const textoNormalizado = normalizarAnotacao(texto);
  const primeirosNomes = nomesEquipe.map((nome) => normalizarPtBr(nome).split(/\s+/)[0] ?? '').filter(Boolean);
  const cards = new Map<string, CardAnotacao>();
  const linhasIgnoradas: string[] = [];

  let ancoraSecao: AncoraTemporal | undefined;
  let donoSecao: string | undefined;
  let ativo: CardAnotacao | undefined;

  for (const bruta of textoNormalizado.split('\n'))
  {
    const linha = bruta.trim();
    if (!linha)
    {
      donoSecao = undefined;
      ativo = undefined;
      continue;
    }

    const codigos = [...linha.matchAll(/\b((?:DEV|SST)-\d{3,4})\b/g)].map((m) => m[1]!);
    const semCodigo = linha.replace(/\b(?:DEV|SST)-\d{3,4}\b/g, ' ');
    const n = normalizarPtBr(semCodigo);
    const tokens = n.split(/\s+/).filter(Boolean);
    const dono = primeirosNomes.find((p) => tokens.includes(p));
    const ancora = detectarAncora(n, periodo);

    if (codigos.length)
    {
      for (const codigo of codigos)
      {
        const card: CardAnotacao = cards.get(codigo) ?? { codigo, origemAncora: 'nenhuma', flags: [], trechos: [] };
        const donoFinal = dono ?? donoSecao;
        if (donoFinal) card.dono = capitalizar(donoFinal);
        if (linhaConclui(n)) card.concluir = true;
        if (ancora && !card.concluir)
        {
          card.ancora = ancora;
          card.origemAncora = 'linha';
        }
        else if (ancoraSecao && card.origemAncora === 'nenhuma')
        {
          card.ancora = ancoraSecao;
          card.origemAncora = 'secao';
        }
        mesclarFlags(card.flags, extrairFlags(semCodigo));
        card.trechos.push(limpar(linha));
        cards.set(codigo, card);
        ativo = card;
      }
      continue;
    }

    if (ativo && /^[-•]/.test(linha))
    {
      if (ancora)
      {
        ativo.ancora = ancora;
        ativo.origemAncora = 'continuacao';
      }
      mesclarFlags(ativo.flags, extrairFlags(linha));
      ativo.trechos.push(limpar(linha));
      continue;
    }

    const soCabecalho = tokens.every((t) => PALAVRAS_DE_LIGACAO.has(t) || primeirosNomes.includes(t));
    if (soCabecalho)
    {
      if (ancora)
      {
        ancoraSecao = ancora;
        donoSecao = undefined;
      }
      if (dono) donoSecao = dono;
      ativo = undefined;
      continue;
    }

    if (ativo)
    {
      if (ancora)
      {
        ativo.ancora = ancora;
        ativo.origemAncora = 'continuacao';
      }
      mesclarFlags(ativo.flags, extrairFlags(linha));
      ativo.trechos.push(limpar(linha));
      continue;
    }

    linhasIgnoradas.push(limpar(linha));
  }

  return { textoNormalizado, cards: [...cards.values()], linhasIgnoradas };
}

function janelaDoItem(item: ItemDossie | undefined): JanelaPlano
{
  if (!item) return 'FORA_DO_DOSSIE';
  if (item.onda === 'dezembro' || item.onda === 'estabilizacao') return 'DEZ_IMEDIATO';
  if (item.onda === 'espera') return 'ESPERA';
  if (item.onda === 'pausado_p2') return 'PAUSADO';
  return 'JANEIRO';
}

function primeiroDiaUtil(iso: string, parametros: DossieAnotacoes['parametros']): string
{
  let atual = iso;
  const opcoes = { incluirFeriadoRj: parametros.incluirFeriadoRj, regime: parametros.regime };
  for (let i = 0; i < 20 && descreverDiaNaoUtilBrRj(atual, opcoes); i++) atual = somarDiasIsoDossie(atual, 1);
  return atual;
}

function datasNaJanela(
  janela: JanelaAncora,
  horasProjetadas: number,
  horasSemanais: number,
  dossie: DossieAnotacoes,
): { inicio: string; vencimento: string }
{
  const p = dossie.parametros;
  const horasDia = (horasSemanais * (1 - p.reservaSuportePct / 100)) / 5 / Math.max(1, p.limiteSimultaneasPorPessoa);
  const duracao = Math.min(15, Math.max(1, Math.ceil(horasProjetadas / Math.max(0.5, horasDia))));
  const inicio = primeiroDiaUtil(janela.inicio, p);
  const fimCalculado = duracao > 1 ? somarDiasUteisDossie(inicio, duracao - 1, p.incluirFeriadoRj) : inicio;
  return { inicio, vencimento: fimCalculado > janela.fim ? janela.fim : fimCalculado };
}

function horasProjetadasDe(item: ItemDossie | undefined, codigo: string, dossie: DossieAnotacoes, estimativas: Record<string, number>): number
{
  const nominais = item?.horasNominais ?? estimativas[codigo] ?? 0;
  return arred1(nominais * dossie.parametros.fatorMargem);
}

export function cruzarAnotacoesComDossie(
  cards: CardAnotacao[],
  dossie: DossieAnotacoes,
  opcoes: { estimativasHoras?: Record<string, number> } = {},
): Pick<ResultadoAnotacoes, 'movimentos' | 'alertas' | 'ocupacao' | 'diasUteisDezembro'>
{
  const estimativas = opcoes.estimativasHoras ?? {};
  const janelas = janelasDasAncoras(dossie);
  const periodo = periodoDoDossie(dossie);
  const rotulos = rotulosDasJanelas(dossie);
  const p = dossie.parametros;
  const diasUteisDezembro = contarDiasUteisDossie(janelas.DEZ_IMEDIATO.inicio, janelas.DEZ_IMEDIATO.fim, {
    incluirFeriadoRj: p.incluirFeriadoRj,
    regime: p.regime,
    considerarRecesso: true,
  });
  const pessoaDe = (nome: string) => dossie.equipe.find((pe) => mesmoResponsavelDossie(nome, pe.nome));

  const movimentos: MovimentoAnotacao[] = [];
  const alertas: AlertaAnotacao[] = [];

  for (const card of cards)
  {
    const item = dossie.itens[card.codigo];
    const pessoaNota = card.dono ? pessoaDe(card.dono) : undefined;
    const responsavel = pessoaNota?.nome ?? card.dono ?? item?.responsavel ?? '';
    const origemDono: MovimentoAnotacao['origemDono'] = card.dono ? 'anotacao' : responsavel ? 'dossie' : 'sem_dono';
    const antes = janelaDoItem(item);
    const depois: JanelaPlano = card.ancora ?? antes;
    const horasProjetadas = horasProjetadasDe(item, card.codigo, dossie, estimativas);
    const trecho = card.trechos.join(' / ');

    const mudancas: MudancasItemDossie = {};
    if (card.concluir)
    {
      mudancas.concluida = true;
      mudancas.notaDecisao = limpar('Concluída.');
    }
    else if (card.ancora)
    {
      const pessoa = pessoaDe(responsavel);
      mudancas.onda = card.ancora === 'DEZ_IMEDIATO' ? 'dezembro' : 'janeiro';
      mudancas.ondaPlanejada = card.ancora === 'DEZ_IMEDIATO' ? 'DEZ'
        : card.ancora === 'VIRADA_DEZ_JAN' ? 'VIRADA'
          : card.ancora === 'MEIO_JAN_27' ? 'MEIO_JAN'
            : 'Q1';
      Object.assign(mudancas, datasNaJanela(janelas[card.ancora], horasProjetadas, pessoa?.horasSemanais ?? 40, dossie));
      mudancas.notaDecisao = limpar(`Anotação da gestão: "${trecho}".`);
    }
    if (item && pessoaNota && !mesmoResponsavelDossie(item.responsavel, pessoaNota.nome)) mudancas.responsavel = pessoaNota.nome;
    if (Object.keys(mudancas).length && !mudancas.notaDecisao) mudancas.notaDecisao = limpar(`Anotação da gestão: "${trecho}".`);

    const leitura = leituraDaNota(trecho, responsavel, dossie, !card.concluir && Boolean(card.ancora) && depois === antes);
    const intencao = card.concluir ? 'concluir' : card.ancora ? (depois === antes ? 'manter_janela' : 'adiar_mes') : leitura.intencao;
    movimentos.push({
      codigo: card.codigo,
      titulo: item?.titulo ?? '',
      responsavel,
      origemDono,
      antes,
      depois,
      moveu: !card.concluir && depois !== antes,
      origem: 'anotacao',
      acao: card.concluir ? 'concluir' : card.ancora ? 'mover' : 'manter',
      intencao,
      impacto: impactoDaIntencao(intencao, { rho: leitura.rho, frentes: leitura.frentes }),
      horasProjetadas,
      mudancas,
      motivo: limpar(trecho),
    });

    if (!item)
    {
      alertas.push({
        tipo: 'card_fora_do_dossie',
        codigos: [card.codigo],
        texto: limpar(`${card.codigo} não está no dossiê atual. ${estimativas[card.codigo] ? `Usada estimativa de ${estimativas[card.codigo]}h.` : 'Estime as horas antes de aplicar.'}`),
      });
    }
    if (item?.compromissoDezembro && depois !== 'DEZ_IMEDIATO')
    {
      alertas.push({
        tipo: 'choque_contratual',
        codigos: [card.codigo],
        texto: limpar(`${card.codigo} tem compromisso contratual para ${periodo.selo} e foi movido para ${rotulos[depois]}. Precisa de validação da gestão com o cliente.`),
      });
    }
    const escopo = card.flags.filter((f) => f.tipo === 'EXPANSAO_ESCOPO').map((f) => f.rotulo);
    if (escopo.length && depois === 'DEZ_IMEDIATO')
    {
      alertas.push({
        tipo: 'escopo_mvp',
        codigos: [card.codigo],
        texto: limpar(`${card.codigo} ganhou escopo (${escopo.join(', ')}). Fatiar em versão mínima para ${periodo.atual} e versão completa para ${periodo.seguinte}.`),
      });
    }
    const terceiros = card.flags.filter((f) => f.tipo === 'BLOQUEIO_EXTERNO').map((f) => f.rotulo);
    if (depois === 'DEZ_IMEDIATO' && (terceiros.length || item?.bloqueioExterno))
    {
      alertas.push({
        tipo: 'bloqueio_externo',
        codigos: [card.codigo],
        texto: limpar(`${card.codigo} depende de terceiro (${terceiros.join(', ') || item?.bloqueioExterno}). Definir prazo de recebimento ou mover para espera.`),
      });
    }
  }

  const janelaDepois = new Map(movimentos.map((m) => [m.codigo, m.depois]));
  const donoDepois = new Map(movimentos.map((m) => [m.codigo, m.responsavel]));
  const tocados = new Set(movimentos.map((m) => m.codigo));

  const horasDezembro = (pessoaNome: string, fase: 'antes' | 'depois') =>
  {
    let total = 0;
    for (const item of Object.values(dossie.itens))
    {
      if (item.concluida) continue;
      if (fase === 'depois' && movimentos.some((m) => m.codigo === item.codigo && m.acao === 'concluir')) continue;
      const janela = fase === 'depois' ? (janelaDepois.get(item.codigo) ?? janelaDoItem(item)) : janelaDoItem(item);
      const dono = fase === 'depois' ? (donoDepois.get(item.codigo) ?? item.responsavel) : item.responsavel;
      if (janela === 'DEZ_IMEDIATO' && cabeAoResponsavel(dono, pessoaNome)) total += horasProjetadasDe(item, item.codigo, dossie, estimativas);
    }
    if (fase === 'depois')
    {
      for (const m of movimentos)
      {
        if (!dossie.itens[m.codigo] && m.depois === 'DEZ_IMEDIATO' && cabeAoResponsavel(m.responsavel, pessoaNome)) total += m.horasProjetadas;
      }
    }
    return total;
  };

  const ocupacao: OcupacaoAnotacao[] = [];
  for (const pessoa of dossie.equipe)
  {
    const capacidadeHoras = arred1((pessoa.horasSemanais / 5) * diasUteisDezembro * (1 - p.reservaSuportePct / 100));
    const horasAntes = horasDezembro(pessoa.nome, 'antes');
    let horasDepois = horasDezembro(pessoa.nome, 'depois');
    const teto = capacidadeHoras * (TETO_OCUPACAO_PCT / 100);

    if (horasDepois > teto)
    {
      const candidatos = Object.values(dossie.itens)
        .filter((i) => !tocados.has(i.codigo) && janelaDoItem(i) === 'DEZ_IMEDIATO' && mesmoResponsavelDossie(i.responsavel, pessoa.nome))
        .filter((i) => !i.compromissoDezembro && classificarPrioridade(i) !== 'critica')
        .sort((a, b) => PESO_PRIORIDADE[classificarPrioridade(a)] - PESO_PRIORIDADE[classificarPrioridade(b)] || (b.horasNominais ?? 0) - (a.horasNominais ?? 0));
      const deslocados: string[] = [];
      for (const item of candidatos)
      {
        if (horasDepois <= teto) break;
        const horas = horasProjetadasDe(item, item.codigo, dossie, estimativas);
        horasDepois -= horas;
        deslocados.push(item.codigo);
        tocados.add(item.codigo);
        movimentos.push({
          codigo: item.codigo,
          titulo: item.titulo,
          responsavel: item.responsavel,
          origemDono: 'dossie',
          antes: 'DEZ_IMEDIATO',
          depois: 'VIRADA_DEZ_JAN',
          moveu: true,
          origem: 'capacidade',
          acao: 'mover',
          intencao: 'adiar_mes',
          impacto: `Sai de ${periodo.atual} para caber no teto de ${TETO_OCUPACAO_PCT}%.`,
          horasProjetadas: horas,
          mudancas: {
            onda: 'janeiro',
            ...datasNaJanela(janelas.VIRADA_DEZ_JAN, horas, pessoa.horasSemanais, dossie),
            notaDecisao: limpar(`Movido para a virada para manter ${pessoa.nome.split(' ')[0]} em até ${TETO_OCUPACAO_PCT}% da capacidade.`),
          },
          motivo: limpar(`Ocupação de ${pessoa.nome.split(' ')[0]} acima de ${TETO_OCUPACAO_PCT}% em ${periodo.atual}.`),
        });
      }
      const primeiro = pessoa.nome.split(' ')[0];
      const pct = capacidadeHoras > 0 ? Math.round((horasDepois / capacidadeHoras) * 100) : 0;
      alertas.push({
        tipo: 'deslocamento_capacidade',
        codigos: deslocados,
        texto: limpar(deslocados.length
          ? `Para ${primeiro} ficar em até ${TETO_OCUPACAO_PCT}% em ${periodo.atual}, mover ${deslocados.join(', ')} para ${periodo.viraAno ? 'a virada' : rotulos.VIRADA_DEZ_JAN.toLowerCase()} (fica em ${pct}%).`
          : `${primeiro} segue acima de ${TETO_OCUPACAO_PCT}% em ${periodo.atual} e só tem itens protegidos (compromisso ou crítica). Decisão da gestão.`),
      });
    }

    ocupacao.push({
      nome: pessoa.nome,
      capacidadeHoras,
      horasAntes: arred1(horasAntes),
      horasDepois: arred1(horasDepois),
      pctAntes: capacidadeHoras > 0 ? Math.round((horasAntes / capacidadeHoras) * 100) : 0,
      pctDepois: capacidadeHoras > 0 ? Math.round((horasDepois / capacidadeHoras) * 100) : 0,
    });
  }

  const vazamentos = Object.values(dossie.itens)
    .filter((i) => i.vazamentoP2 && /execu|andamento/i.test(normalizarPtBr(`${i.statusOriginal} ${i.situacaoOriginal ?? ''}`)))
    .map((i) => i.codigo);
  if (vazamentos.length)
  {
    alertas.push({
      tipo: 'pausa_p2',
      codigos: vazamentos,
      texto: limpar(`Manter pausados ${vazamentos.join(', ')} (prazo futuro em execução) até ${formatarDataBrDossie(janelas.Q1_2027.inicio)}.`),
    });
  }

  return { movimentos, alertas, ocupacao, diasUteisDezembro };
}

const TERMOS_COMANDO = new Set([
  'concluir', 'conclui', 'concluida', 'finalizar', 'finalizei', 'feito', 'encerrei', 'adiar', 'jogar', 'mover',
  'passar', 'tirar', 'deixar', 'janeiro', 'fevereiro', 'marco', 'dezembro', 'virada', 'meio', 'meados', 'agora', 'para',
]);

function pontuarDescricao(consulta: string[], titulo: string): number
{
  const alvo = tokenizarPtBr(titulo).filter((t) => !TERMOS_COMANDO.has(t));
  if (!consulta.length || !alvo.length) return 0;
  const conjunto = new Set(alvo);
  const inter = consulta.filter((t) => conjunto.has(t)).length;
  return inter / Math.sqrt(consulta.length * alvo.length);
}

export function resolverLinhasPorDescricao(
  linhas: string[],
  itens: Record<string, ItemDossie>,
  periodo?: PeriodoDossie,
): { cards: CardAnotacao[]; restantes: string[] }
{
  const cards: CardAnotacao[] = [];
  const restantes: string[] = [];
  const lista = Object.values(itens);
  for (const linha of linhas)
  {
    const n = normalizarPtBr(linha);
    const concluir = linhaConclui(n);
    const ancora = detectarAncora(n, periodo);
    const verbo = concluir || /\b(adiar|jogar|mover|passar|deixar)\b/.test(n);
    if (!verbo && !ancora)
    {
      restantes.push(linha);
      continue;
    }
    const consulta = tokenizarPtBr(n).filter((t) => !TERMOS_COMANDO.has(t));
    let melhor: ItemDossie | undefined;
    let nota = 0;
    for (const item of lista)
    {
      const pontos = pontuarDescricao(consulta, `${item.titulo} ${item.modulo}`);
      if (pontos > nota)
      {
        nota = pontos;
        melhor = item;
      }
    }
    if (!melhor || nota < 0.3 || cards.some((c) => c.codigo === melhor!.codigo))
    {
      restantes.push(linha);
      continue;
    }
    cards.push({
      codigo: melhor.codigo,
      origemAncora: 'linha',
      flags: extrairFlags(linha),
      trechos: [limpar(linha)],
      ...(concluir ? { concluir: true } : {}),
      ...(ancora && !concluir ? { ancora } : {}),
    });
  }
  return { cards, restantes };
}

export function analisarAnotacoesGestao(
  texto: string,
  dossie: DossieAnotacoes,
  opcoes: { estimativasHoras?: Record<string, number> } = {},
): ResultadoAnotacoes
{
  const periodo = periodoDoDossie(dossie);
  const { textoNormalizado, cards: lidos, linhasIgnoradas } = parsearAnotacoesGestao(texto, dossie.equipe.map((p) => p.nome), periodo);
  const resolvidas = resolverLinhasPorDescricao(linhasIgnoradas, dossie.itens, periodo);
  const cards = [...lidos, ...resolvidas.cards.filter((c) => !lidos.some((l) => l.codigo === c.codigo))];
  const cruzado = cruzarAnotacoesComDossie(cards, dossie, opcoes);
  const ajusteParametros = lerAjusteParametros(textoNormalizado);
  const previa = [
    ajusteParametros ? 'Recalcula dias úteis e o teto da janela.' : '',
    ...cruzado.movimentos.filter((m) => m.origem === 'anotacao').slice(0, 4).map((m) => `${m.codigo}: ${m.impacto}`),
  ].filter(Boolean).join(' ');
  return {
    textoNormalizado,
    cards,
    linhasIgnoradas: resolvidas.restantes,
    ...cruzado,
    ...(ajusteParametros ? { ajusteParametros } : {}),
    previa,
  };
}

function leituraDaNota(trecho: string, responsavel: string, dossie: DossieAnotacoes, mesmaJanela: boolean): { intencao: IntencaoLeitura; impacto: string; rho: number; frentes: number }
{
  const abertos = Object.values(dossie.itens).filter((item) => !item.concluida && cabeAoResponsavel(item.responsavel, responsavel) && (item.onda === 'dezembro' || item.onda === 'estabilizacao'));
  const pessoa = dossie.equipe.find((p) => mesmoResponsavelDossie(responsavel, p.nome));
  const capacidade = (pessoa?.horasSemanais ?? 40) * (1 - dossie.parametros.reservaSuportePct / 100);
  const horas = abertos.reduce((soma, item) => soma + (item.horasNominais ?? 0) * dossie.parametros.fatorMargem, 0);
  const ctx = {
    mesmaJanela,
    rho: capacidade > 0 ? horas / capacidade : 1,
    frentes: abertos.length,
    limite: dossie.parametros.limiteSimultaneasPorPessoa,
  };
  const intencao = decidirIntencao(normalizarPtBr(trecho), ctx);
  return { intencao, impacto: impactoDaIntencao(intencao, ctx), rho: ctx.rho, frentes: ctx.frentes };
}

export function lerAjusteParametros(texto: string): Partial<ParametrosSimulacao> | undefined
{
  const n = normalizarPtBr(texto);
  const parcial: Partial<ParametrosSimulacao> = {};
  const reserva = n.match(/reserva(?:\s+de)?(?:\s+suporte)?\D{0,12}(\d{1,2})/);
  if (reserva) parcial.reservaSuportePct = Math.min(40, Math.max(15, Number(reserva[1])));
  const wip = n.match(/\bwip\D{0,8}([1-4])\b/);
  if (wip) parcial.limiteSimultaneasPorPessoa = Number(wip[1]);
  if (/\bp50\b|\bmeta\s+50\b/.test(n)) parcial.metaConfiancaPct = 50;
  if (/\bp85\b|\bmeta\s+85\b/.test(n)) parcial.metaConfiancaPct = 85;
  return Object.keys(parcial).length ? parcial : undefined;
}
