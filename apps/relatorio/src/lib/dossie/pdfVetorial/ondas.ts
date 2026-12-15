import { janelasDasAncoras } from '../../inteligencia/parserAnotacoesGestao.ts';
import { classificarPrioridade, limiteSeguroNaJanela, cabeAoResponsavel } from '../agenteDecisao.ts';
import { dependenciasDoItem as dependenciasBase } from '../dependencias.ts';
import { calendarioDe, contarDiasUteisDossie, descreverDiaNaoUtilBrRj, somarDiasIsoDossie } from '../parserAvantExpandido.ts';
import { ehParaTodos, itemCanceladoOuProrrogado, itemForaDaCargaAtiva, type DossieVivo, type ItemDossie } from '../typesDossie.ts';
import { PALETA_IMPRESSAO, type CorImpressao } from './cena.ts';

export type OndaExecutiva = 'DEZ' | 'VIRADA' | 'MEIO_JAN' | 'Q1';

export const ORDEM_ONDAS_EXECUTIVAS: OndaExecutiva[] = ['DEZ', 'VIRADA', 'MEIO_JAN', 'Q1'];

export const ROTULOS_ONDA_EXECUTIVA: Record<OndaExecutiva, string> = {
  DEZ: 'Dez/26 (agora)',
  VIRADA: 'Virada',
  MEIO_JAN: 'Meio Jan/27',
  Q1: '1º TRI/27',
};

export const CORES_ONDA: Record<OndaExecutiva, { cor: CorImpressao; op: number }> = {
  DEZ: { cor: PALETA_IMPRESSAO.seguro, op: 1 },
  VIRADA: { cor: PALETA_IMPRESSAO.atencao, op: 1 },
  MEIO_JAN: { cor: PALETA_IMPRESSAO.janeiro, op: 1 },
  Q1: { cor: PALETA_IMPRESSAO.janeiro, op: 0.55 },
};

export type DossiePdf = Pick<DossieVivo, 'itens' | 'ordemCodigos' | 'parametros' | 'equipe' | 'dataReferencia'>;

export interface JanelaOnda
{
  onda: OndaExecutiva;
  inicio: string;
  fim: string;
  diasUteis: number;
}

const TERCEIROS = ['Marzano', 'GSH', 'Evandro', 'Daiane'];

export const primeiroNome = (nome: string) => (nome.trim() ? nome.trim().split(/\s+/)[0]! : 'Sem dono');

export function janelasDasOndas(dossie: Pick<DossiePdf, 'dataReferencia' | 'parametros'>): Record<OndaExecutiva, JanelaOnda>
{
  const a = janelasDasAncoras(dossie.dataReferencia);
  let inicioQ1 = somarDiasIsoDossie(a.MEIO_JAN_27.fim, 1);
  while (new Date(`${inicioQ1}T12:00:00Z`).getUTCDay() !== 1) inicioQ1 = somarDiasIsoDossie(inicioQ1, 1);
  const dias = (inicio: string, fim: string) => contarDiasUteisDossie(inicio, fim, {
    ...calendarioDe(dossie.parametros),
    considerarRecesso: true,
  });
  const montar = (onda: OndaExecutiva, inicio: string, fim: string): JanelaOnda => ({ onda, inicio, fim, diasUteis: dias(inicio, fim) });
  return {
    DEZ: montar('DEZ', a.DEZ_IMEDIATO.inicio, a.DEZ_IMEDIATO.fim),
    VIRADA: montar('VIRADA', a.VIRADA_DEZ_JAN.inicio, a.VIRADA_DEZ_JAN.fim),
    MEIO_JAN: montar('MEIO_JAN', a.MEIO_JAN_27.inicio, a.MEIO_JAN_27.fim),
    Q1: montar('Q1', inicioQ1, a.Q1_2027.fim),
  };
}

export function ondaExecutivaDoItem(item: ItemDossie, janelas: Record<OndaExecutiva, JanelaOnda>): OndaExecutiva
{
  if (item.ondaPlanejada) return item.ondaPlanejada;
  if (item.onda === 'dezembro' || item.onda === 'estabilizacao') return 'DEZ';
  if (item.onda === 'pausado_p2') return 'Q1';
  const data = item.inicio && item.inicio > janelas.DEZ.fim ? item.inicio : (item.vencimento ?? item.inicio);
  if (!data || data <= janelas.VIRADA.fim) return 'VIRADA';
  if (data <= janelas.MEIO_JAN.fim) return 'MEIO_JAN';
  return 'Q1';
}

export const horasProjetadas = (item: ItemDossie, dossie: Pick<DossiePdf, 'parametros'>) =>
  Math.round((item.horasNominais ?? 0) * dossie.parametros.fatorMargem * 10) / 10;

export function terceiroDoItem(item: ItemDossie): string | undefined
{
  if (!item.bloqueioExterno) return undefined;
  const achado = TERCEIROS.find((t) => new RegExp(`\\b${t}\\b`, 'i').test(item.bloqueioExterno ?? ''));
  return achado ?? 'terceiro';
}

export const dependenciasDoItem = (item: ItemDossie, dossie: Pick<DossiePdf, 'itens'>): string[] => dependenciasBase(item, dossie.itens);

export function problemaDeData(item: ItemDossie, dossie: Pick<DossiePdf, 'parametros'>): string | undefined
{
  if (item.anomaliaData) return item.anomaliaData;
  if (item.inicio && item.vencimento && item.vencimento < item.inicio) return 'Prazo antes do início';
  const opcoes = calendarioDe(dossie.parametros);
  for (const [rotulo, data] of [['Início', item.inicio], ['Prazo', item.vencimento]] as const)
  {
    const motivo = data ? descreverDiaNaoUtilBrRj(data, opcoes) : undefined;
    if (motivo) return `${rotulo} em dia não útil (${motivo})`;
  }
  return undefined;
}

export const estaEmExecucao = (item: ItemDossie) => /execu|andamento/i.test(`${item.statusOriginal} ${item.situacaoOriginal ?? ''}`);

export interface ResumoOnda
{
  onda: OndaExecutiva;
  janela: JanelaOnda;
  itens: ItemDossie[];
  horas: number;
  capacidadeHoras: number;
  ocupacaoPct: number;
  tetoSeguro: number;
}

export function resumirOndas(dossie: DossiePdf): ResumoOnda[]
{
  const janelas = janelasDasOndas(dossie);
  const horasSemanaEquipe = dossie.equipe.reduce((s, p) => s + p.horasSemanais, 0);
  const fracao = 1 - dossie.parametros.reservaSuportePct / 100;
  const itens = (dossie.ordemCodigos.length ? dossie.ordemCodigos : Object.keys(dossie.itens))
    .map((c) => dossie.itens[c])
    .filter((i): i is ItemDossie => Boolean(i) && i!.onda !== 'pausado_p2' && !itemCanceladoOuProrrogado(i!));

  return ORDEM_ONDAS_EXECUTIVAS.map((onda, idx) =>
  {
    const janela = janelas[onda];
    const daOnda = itens.filter((i) => ondaExecutivaDoItem(i, janelas) === onda)
      .sort((a, b) => ({ critica: 0, alta: 1, normal: 2, baixa: 3 })[classificarPrioridade(a)] - ({ critica: 0, alta: 1, normal: 2, baixa: 3 })[classificarPrioridade(b)]);
    const horas = Math.round(daOnda.filter((i) => !itemForaDaCargaAtiva(i)).reduce((s, i) => s + horasProjetadas(i, dossie) * (ehParaTodos(i.responsavel) ? dossie.equipe.length : 1), 0) * 10) / 10;
    const capacidadeHoras = Math.round((horasSemanaEquipe / 5) * janela.diasUteis * fracao * 10) / 10;
    return {
      onda,
      janela,
      itens: daOnda,
      horas,
      capacidadeHoras,
      ocupacaoPct: capacidadeHoras > 0 ? Math.round((horas / capacidadeHoras) * 100) : 0,
      tetoSeguro: limiteSeguroNaJanela(janela.diasUteis, dossie.parametros, dossie.equipe, onda === 'DEZ', 20261211 + idx),
    };
  });
}

export interface CargaPessoaJanela
{
  nome: string;
  horasSemanais: number;
  capacidadeTotal: number;
  capacidadePlanejavel: number;
  blocos: Array<{ codigo: string; horas: number; tipo: 'dez' | 'p2' }>;
  horas: number;
  ocupacaoPct: number;
}

export function cargaPorPessoaNaJanela(dossie: DossiePdf): { diasUteis: number; pessoas: CargaPessoaJanela[] }
{
  const janelas = janelasDasOndas(dossie);
  const diasUteis = janelas.DEZ.diasUteis;
  const fracao = 1 - dossie.parametros.reservaSuportePct / 100;
  const itens = Object.values(dossie.itens);
  const pessoas = dossie.equipe.map((p) =>
  {
    const capacidadeTotal = Math.round((p.horasSemanais / 5) * diasUteis * 10) / 10;
    const capacidadePlanejavel = Math.round(capacidadeTotal * fracao * 10) / 10;
    const daPessoa = itens.filter((i) => cabeAoResponsavel(i.responsavel, p.nome));
    const blocos = [
      ...daPessoa.filter((i) => !itemForaDaCargaAtiva(i) && ondaExecutivaDoItem(i, janelas) === 'DEZ' && i.onda !== 'pausado_p2')
        .map((i) => ({ codigo: i.codigo, horas: horasProjetadas(i, dossie), tipo: 'dez' as const })),
      ...daPessoa.filter((i) => !itemForaDaCargaAtiva(i) && i.vazamentoP2 && estaEmExecucao(i) && !/pausad/i.test(i.notaDecisao ?? ''))
        .map((i) => ({ codigo: i.codigo, horas: horasProjetadas(i, dossie), tipo: 'p2' as const })),
    ].filter((b) => b.horas > 0);
    const horas = Math.round(blocos.reduce((s, b) => s + b.horas, 0) * 10) / 10;
    return {
      nome: p.nome,
      horasSemanais: p.horasSemanais,
      capacidadeTotal,
      capacidadePlanejavel,
      blocos,
      horas,
      ocupacaoPct: capacidadePlanejavel > 0 ? Math.round((horas / capacidadePlanejavel) * 100) : 0,
    };
  });
  return { diasUteis, pessoas };
}
