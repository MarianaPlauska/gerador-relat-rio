import { semAcento } from '@supervisao/core';
import { simularMonteCarlo } from '../fluxo/monteCarlo.ts';
import { higienizarTextoPdf } from '../pdfHigiene.ts';
import {
  calcularDiasUteisJanelaMes,
  calendarioDe,
  descreverDiaNaoUtilBrRj,
  formatarDataBrDossie,
  recalcularItemDossie,
  contarDiasUteisDossie,
  somarDiasIsoDossie,
} from './parserAvantExpandido.ts';
import { nomeDoMes, periodoDoDossie, ultimoDiaDoMes, type PeriodoDossie } from './periodoDossie.ts';
import {
  EQUIPE_PADRAO_DEV,
  ehParaTodos,
  itemForaDaCargaAtiva,
  PARAMETROS_SIMULACAO_PADRAO,
  ROTULOS_NIVEL_ENTREGA,
  type CapacidadePessoaDossie,
  type DossieVivo,
  type ItemDossie,
  type MudancasItemDossie,
  type NivelComplexidade,
  type NivelEntrega,
  type NivelPrioridade,
  type ParametrosSimulacao,
  type OndaPlanoDossie,
  type RegimeCalendario,
} from './typesDossie.ts';

export type NivelSegurancaCenario = 'seguro' | 'atencao' | 'risco_alto';

export type TipoAcaoRecomendada =
  | 'pausar_p2'
  | 'mover_excesso_janeiro'
  | 'redistribuir_carga'
  | 'corrigir_feriado'
  | 'alocar_sem_dono';

export interface MutacaoItemRecomendada
{
  codigo: string;
  mudancas: MudancasItemDossie;
}

export interface ImpactoPessoaSimulado
{
  nome: string;
  horasAntes: number;
  horasDepois: number;
  usoAntesPct: number;
  usoDepoisPct: number;
}

export interface ImpactoSimuladoRecomendacao
{
  chanceDezembroAntesPct: number;
  chanceDezembroDepoisPct: number;
  entregasDezembroAntes: number;
  entregasDezembroDepois: number;
  horasAtivasAntes: number;
  horasAtivasDepois: number;
  horasLiberadas: number;
  tempoFilaAntesDias: number;
  tempoFilaDepoisDias: number;
  ganhoDiasUteis: number;
  pessoasAfetadas: ImpactoPessoaSimulado[];
  resumoDelta: string;
}

export interface RecomendacaoAgente
{
  id: string;
  ordem: number;
  tipoAcao: TipoAcaoRecomendada;
  eixoDecisao: 'foco_p2' | 'escopo_dezembro' | 'equilibrio_equipe' | 'higiene_agenda';
  titulo: string;
  problemaCurto: string;
  ganhoAntesDepois: string;
  impactoEsperado: string;
  codigosAfetados: string[];
  mutacoes: MutacaoItemRecomendada[];
  impactoSimulado: ImpactoSimuladoRecomendacao;
}

export type TipoConflitoDossie =
  | 'colisao_prazo'
  | 'desvio_p2'
  | 'sobrecarga_equipe'
  | 'dependencia_externa'
  | 'sem_responsavel'
  | 'agenda_invalida';

export interface ConflitoDossie
{
  id: string;
  tipo: TipoConflitoDossie;
  severidade: 'critico' | 'atencao';
  titulo: string;
  detalhe: string;
  codigos: string[];
  pessoas: string[];
}

export interface CargaPessoaAgente
{
  id: string;
  nome: string;
  horasSemanais: number;
  // quantas semanas de trabalho a janela atual tem; em dezembro o limite segue semanal
  semanas: number;
  capacidadeSaudavelHoras: number;
  horasNominaisAtivas: number;
  horasProjetadasAtivas: number;
  horasFuturasEmAndamento: number;
  horasJaneiroProjetadas: number;
  percentualUso: number;
  status: 'com_espaco' | 'no_limite' | 'sobrecarregado';
  rotuloStatus: 'Com espaço' | 'No limite' | 'Sobrecarregado';
  itensAtivos: number;
  codigosAtivos: string[];
  colisoesPrazo: number;
  proximaEntregaIso?: string;
}

export interface AnaliseMesAgente
{
  mesReferencia: string;
  diasUteis: number;
  capacidadePlanejavelHoras: number;
  horasNominaisPlanejadas: number;
  horasProjetadasPlanejadas: number;
  saldoHoras: number;
  entregasPlanejadas: number;
  limiteSeguroEntregas: number;
  entregasMediana: number;
  chanceCumprimentoPct: number;
  excessoEntregas: number;
  folgaEntregas: number;
  emAndamentoCount: number;
  atrasadasCount: number;
  compromissosCount: number;
  nivel: NivelSegurancaCenario;
  rotuloNivel: 'Seguro' | 'Atenção' | 'Risco alto';
}

export interface AnaliseFilaAgente
{
  tarefasSimultaneasAtual: number;
  tarefasSimultaneasRecomendado: number;
  tempoMedioAtualDias: number;
  tempoMedioFocadoDias: number;
  ganhoDiasUteis: number;
  explicacao: string;
}

export interface ResumoDeltaCenario
{
  mudou: boolean;
  deltaChanceDezembroPct: number;
  deltaEntregasDezembro: number;
  deltaHorasAtivas: number;
  deltaDiasFila: number;
  texto: string;
}

export interface ParecerAgente
{
  nivelSeguranca: NivelSegurancaCenario;
  rotuloSeguranca: 'Seguro' | 'Atenção' | 'Risco alto';
  resumoCenario: string;
  cruzamentoDezJan: string;
  gargalos: string[];
  conflitos: ConflitoDossie[];
  recomendacoes: RecomendacaoAgente[];
  dezembro: AnaliseMesAgente;
  janeiro: AnaliseMesAgente;
  equipe: CargaPessoaAgente[];
  fila: AnaliseFilaAgente;
  itensEmEspera: ItemDossie[];
  itensComAnomaliaData: ItemDossie[];
  itensSemResponsavel: ItemDossie[];
  itensFuturosEmAndamento: ItemDossie[];
}

const VAZAO_SEMANAL_BASE = [2, 3, 4, 5, 6, 7];

const FATOR_RITMO_REGIME: Record<RegimeCalendario, number> = {
  recesso_21_31: 1.0,
  recesso_24_31: 1.0,
  sem_24_25_31: 0.9,
  so_natal: 0.92,
};

const arred1 = (n: number): number => Math.round(n * 10) / 10;

function limpar(texto: string): string
{
  return higienizarTextoPdf(texto.replace(/\s+/g, ' ').trim());
}

function fmtNumero(n: number): string
{
  return n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
}

function estaPausadaNoPlano(item: ItemDossie): boolean
{
  return /\bpausad[oa]\b/i.test(semAcento(item.notaDecisao ?? ''));
}

function ehFuturaEmAndamento(item: ItemDossie): boolean
{
  return Boolean(item.vazamentoP2) && !estaPausadaNoPlano(item);
}

function estaEmAndamentoItem(item: ItemDossie): boolean
{
  return /em execucao|em andamento|rodando/i.test(semAcento(`${item.statusOriginal} ${item.situacaoOriginal ?? ''}`));
}

export function mesmoResponsavelDossie(nomeItem: string, nomePessoa: string): boolean
{
  const a = semAcento(nomeItem).trim().toLowerCase();
  const b = semAcento(nomePessoa).trim().toLowerCase();
  if (!a || !b) return false;
  if (a === b) return true;
  const primeiroA = a.split(/\s+/)[0] ?? '';
  const primeiroB = b.split(/\s+/)[0] ?? '';
  return primeiroA.length > 2 && primeiroA === primeiroB;
}

// Demanda "Todos" é feita por cada pessoa da equipe; trocas automáticas de dono usam mesmoResponsavelDossie e não mexem nela.
export function cabeAoResponsavel(responsavelItem: string, nomePessoa: string): boolean
{
  return ehParaTodos(responsavelItem) || mesmoResponsavelDossie(responsavelItem, nomePessoa);
}

function proximoDiaUtil(iso: string, incluirFeriadoRj: boolean): string
{
  let atual = iso;
  for (let i = 0; i < 15; i++)
  {
    const motivo = descreverDiaNaoUtilBrRj(atual, { incluirFeriadoRj });
    if (!motivo) return atual;
    atual = somarDiasIsoDossie(atual, 1);
  }
  return atual;
}

function classificarNivelSeguranca(chancePct: number, excesso: number): {
  nivel: NivelSegurancaCenario;
  rotulo: 'Seguro' | 'Atenção' | 'Risco alto';
}
{
  if (excesso <= 0 && chancePct >= 75) return { nivel: 'seguro', rotulo: 'Seguro' };
  if (chancePct >= 45 && excesso <= 1) return { nivel: 'atencao', rotulo: 'Atenção' };
  return { nivel: 'risco_alto', rotulo: 'Risco alto' };
}

function calcularFatorCapacidade(parametros: ParametrosSimulacao, equipe: CapacidadePessoaDossie[]): number
{
  const horasSemanaEquipe = equipe.reduce((soma, p) => soma + (p.horasSemanais || 0), 0) || 110;
  const fatorEquipe = horasSemanaEquipe / 110;
  const fatorReserva = Math.max(0.4, (100 - parametros.reservaSuportePct) / 70);
  return fatorEquipe * fatorReserva;
}

export function limiteSeguroNaJanela(
  diasUteis: number,
  parametros: ParametrosSimulacao,
  equipe: CapacidadePessoaDossie[],
  ehDezembro: boolean,
  semente: number,
): number
{
  const fator = (ehDezembro ? FATOR_RITMO_REGIME[parametros.regime] : 1) * calcularFatorCapacidade(parametros, equipe);
  const sim = simularMonteCarlo(diasUteis, VAZAO_SEMANAL_BASE, { iteracoes: 10_000, fatorRitmo: fator, semente });
  return parametros.metaConfiancaPct === 50 ? sim.p50 : sim.p85;
}

function simularMes(opcoes: {
  mesReferencia: string;
  aPartirDeIso: string;
  itensDoMes: ItemDossie[];
  dataReferencia: string;
  parametros: ParametrosSimulacao;
  equipe: CapacidadePessoaDossie[];
  semente: number;
  ehDezembro: boolean;
}): AnaliseMesAgente
{
  const { mesReferencia, aPartirDeIso, itensDoMes, dataReferencia, parametros, equipe, semente, ehDezembro } = opcoes;
  const entregasPlanejadas = itensDoMes.length;
  const diasUteis = calcularDiasUteisJanelaMes(mesReferencia, aPartirDeIso, parametros);
  const horasSemanaEquipe = equipe.reduce((soma, p) => soma + (p.horasSemanais || 0), 0) || 110;
  const horasPorDiaPlanejaveis = (horasSemanaEquipe * ((100 - parametros.reservaSuportePct) / 100)) / 5;
  const capacidadePlanejavelHoras = arred1(horasPorDiaPlanejaveis * diasUteis);

  const horasNominaisPlanejadas = arred1(itensDoMes.reduce((s, i) => s + (i.horasNominais ?? 0), 0));
  const horasProjetadasPlanejadas = arred1(horasNominaisPlanejadas * parametros.fatorMargem);
  const saldoHoras = arred1(capacidadePlanejavelHoras - horasProjetadasPlanejadas);

  const emAndamentoCount = itensDoMes.filter((i) => estaEmAndamentoItem(i)).length;
  const atrasadasCount = itensDoMes.filter(
    (i) => Boolean(i.vencimento && i.vencimento < dataReferencia) || /atrasad/i.test(semAcento(i.situacaoOriginal ?? '')),
  ).length;
  const compromissosCount = itensDoMes.filter((i) => Boolean(i.compromissoDezembro)).length;

  const fatorRitmoBase = ehDezembro ? FATOR_RITMO_REGIME[parametros.regime] : 1.0;
  const fatorTotal = fatorRitmoBase * calcularFatorCapacidade(parametros, equipe);

  const sim = simularMonteCarlo(diasUteis, VAZAO_SEMANAL_BASE, {
    iteracoes: 10_000,
    fatorRitmo: fatorTotal,
    semente,
    escopoAlvo: Math.max(1, entregasPlanejadas),
  });

  const limiteSeguroEntregas = parametros.metaConfiancaPct === 50 ? sim.p50 : sim.p85;
  const entregasMediana = sim.p50;
  const chanceCumprimentoPct = entregasPlanejadas <= 0 ? 100 : sim.chanceEscopoPct;
  const excessoEntregas = Math.max(0, entregasPlanejadas - limiteSeguroEntregas);
  const folgaEntregas = Math.max(0, limiteSeguroEntregas - entregasPlanejadas);
  const { nivel, rotulo } = classificarNivelSeguranca(chanceCumprimentoPct, excessoEntregas);

  return {
    mesReferencia,
    diasUteis,
    capacidadePlanejavelHoras,
    horasNominaisPlanejadas,
    horasProjetadasPlanejadas,
    saldoHoras,
    entregasPlanejadas,
    limiteSeguroEntregas,
    entregasMediana,
    chanceCumprimentoPct,
    excessoEntregas,
    folgaEntregas,
    emAndamentoCount,
    atrasadasCount,
    compromissosCount,
    nivel,
    rotuloNivel: rotulo,
  };
}

function contarColisoesPrazoPessoa(itensAtivosPessoa: ItemDossie[]): number
{
  const datas = itensAtivosPessoa
    .map((i) => i.vencimento)
    .filter((d): d is string => Boolean(d))
    .sort();
  if (datas.length < 2) return 0;

  let colisoes = 0;
  for (let i = 1; i < datas.length; i++)
  {
    const d1 = Date.parse(`${datas[i - 1]}T12:00:00Z`);
    const d2 = Date.parse(`${datas[i]}T12:00:00Z`);
    if (Math.abs(d2 - d1) <= 86_400_000) colisoes += 1;
  }
  return colisoes;
}

function semanasDaJanela(dataReferencia: string, parametros: ParametrosSimulacao): number
{
  const { viraAno, janelas: { DEZ } } = periodoDoDossie({ dataReferencia, parametros });
  return viraAno ? 1 : Math.max(1, contarDiasUteisDossie(DEZ.inicio, DEZ.fim, { ...calendarioDe(parametros), considerarRecesso: true }) / 5);
}

const doLimite = (pessoa: Pick<CargaPessoaAgente, 'semanas'>) => (pessoa.semanas > 1 ? 'do mês' : 'semanal');

function calcularCargaEquipe(
  itens: ItemDossie[],
  equipe: CapacidadePessoaDossie[],
  parametros: ParametrosSimulacao,
  dataReferencia: string,
): CargaPessoaAgente[]
{
  const semanas = semanasDaJanela(dataReferencia, parametros);
  const fracaoPlanejavel = Math.max(0.3, (100 - parametros.reservaSuportePct) / 100);
  const fatorMargem = parametros.fatorMargem;

  return equipe.map((pessoa) =>
  {
    const capacidadeSaudavelHoras = arred1(pessoa.horasSemanais * semanas * fracaoPlanejavel);
    const itensDaPessoa = itens.filter((item) => cabeAoResponsavel(item.responsavel, pessoa.nome));

    let horasNominaisDezembro = 0;
    let horasFuturasEmAndamento = 0;
    let horasJaneiroNominais = 0;
    const ativosLista: ItemDossie[] = [];

    for (const item of itensDaPessoa)
    {
      if (itemForaDaCargaAtiva(item)) continue;
      const horas = item.horasNominais ?? 0;
      const alocadaForaDaJanelaAtual = Boolean(item.ondaPlanejada && item.ondaPlanejada !== 'DEZ');
      if (item.onda === 'janeiro')
      {
        horasJaneiroNominais += horas;
      }

      if (item.onda === 'dezembro' || item.onda === 'estabilizacao')
      {
        horasNominaisDezembro += horas;
        ativosLista.push(item);
      }
      else if (ehFuturaEmAndamento(item) && !alocadaForaDaJanelaAtual)
      {
        horasFuturasEmAndamento += horas;
        ativosLista.push(item);
      }
      else if (item.onda === 'janeiro' && estaEmAndamentoItem(item) && !alocadaForaDaJanelaAtual)
      {
        horasNominaisDezembro += horas;
        ativosLista.push(item);
      }
    }

    const horasNominaisAtivas = arred1(horasNominaisDezembro + horasFuturasEmAndamento);
    const horasProjetadasAtivas = arred1(horasNominaisAtivas * fatorMargem);
    const horasJaneiroProjetadas = arred1(horasJaneiroNominais * fatorMargem);
    const percentualUso = capacidadeSaudavelHoras > 0
      ? Math.round((horasProjetadasAtivas / capacidadeSaudavelHoras) * 100)
      : 0;

    let status: CargaPessoaAgente['status'] = 'com_espaco';
    let rotuloStatus: CargaPessoaAgente['rotuloStatus'] = 'Com espaço';

    if (percentualUso > 105)
    {
      status = 'sobrecarregado';
      rotuloStatus = 'Sobrecarregado';
    }
    else if (percentualUso >= 85)
    {
      status = 'no_limite';
      rotuloStatus = 'No limite';
    }

    const datasAtivas = ativosLista
      .map((i) => i.vencimento)
      .filter((d): d is string => Boolean(d))
      .sort();
    const proximaEntregaIso = datasAtivas[0];

    return {
      id: pessoa.id,
      nome: pessoa.nome,
      horasSemanais: pessoa.horasSemanais,
      semanas,
      capacidadeSaudavelHoras,
      horasNominaisAtivas,
      horasProjetadasAtivas,
      horasFuturasEmAndamento: arred1(horasFuturasEmAndamento),
      horasJaneiroProjetadas,
      percentualUso,
      status,
      rotuloStatus,
      itensAtivos: ativosLista.length,
      codigosAtivos: ativosLista.map((i) => i.codigo),
      colisoesPrazo: contarColisoesPrazoPessoa(ativosLista),
      ...(proximaEntregaIso ? { proximaEntregaIso } : {}),
    };
  });
}

function calcularAnaliseFila(
  itens: ItemDossie[],
  equipe: CapacidadePessoaDossie[],
  parametros: ParametrosSimulacao,
): AnaliseFilaAgente
{
  const numPessoas = Math.max(1, equipe.length);
  const tarefasSimultaneasRecomendado = numPessoas * Math.max(1, parametros.limiteSimultaneasPorPessoa);

  const abertasEmParalelo = itens.filter((item) =>
  {
    if (itemForaDaCargaAtiva(item)) return false;
    if (item.onda === 'dezembro' || item.onda === 'estabilizacao') return true;
    if (ehFuturaEmAndamento(item)) return true;
    if (item.onda === 'janeiro' && estaEmAndamentoItem(item)) return true;
    return false;
  }).length;

  const tarefasSimultaneasAtual = Math.max(1, abertasEmParalelo);
  const mediaSemanalBase = VAZAO_SEMANAL_BASE.reduce((s, n) => s + n, 0) / VAZAO_SEMANAL_BASE.length;
  const ritmoDiario = Math.max(0.25, (mediaSemanalBase / 5) * calcularFatorCapacidade(parametros, equipe));

  const tempoMedioAtualDias = arred1(tarefasSimultaneasAtual / ritmoDiario);
  const tempoMedioFocadoDias = arred1(tarefasSimultaneasRecomendado / ritmoDiario);
  const ganhoDiasUteis = arred1(Math.max(0, tempoMedioAtualDias - tempoMedioFocadoDias));

  const explicacao = tarefasSimultaneasAtual > tarefasSimultaneasRecomendado
    ? limpar(
        `Com ${tarefasSimultaneasAtual} frentes abertas ao mesmo tempo, cada entrega leva em média ${fmtNumero(tempoMedioAtualDias)} dias úteis. Trabalhar com até ${parametros.limiteSimultaneasPorPessoa} tarefas por pessoa (${tarefasSimultaneasRecomendado} no total) reduz a espera média para ${fmtNumero(tempoMedioFocadoDias)} dias úteis.`,
      )
    : limpar(
        `Com ${tarefasSimultaneasAtual} frentes abertas em paralelo, a equipe mantém ritmo focado de ${fmtNumero(tempoMedioAtualDias)} dias úteis por entrega.`,
      );

  return {
    tarefasSimultaneasAtual,
    tarefasSimultaneasRecomendado,
    tempoMedioAtualDias,
    tempoMedioFocadoDias,
    ganhoDiasUteis,
    explicacao,
  };
}

function selecionarCandidatasParaJaneiro(itensDezembro: ItemDossie[], quantidade: number, periodo: PeriodoDossie): ItemDossie[]
{
  if (quantidade <= 0) return [];
  const pontuacaoRemocao = (item: ItemDossie): number =>
  {
    const prio = classificarPrioridade(item);
    let pontos = 0;
    if (item.compromissoDezembro) pontos -= 100;
    if (prio === 'critica') pontos -= 60;
    if (estaEmAndamentoItem(item)) pontos -= 20;
    if (/refator/i.test(semAcento(item.titulo))) pontos += 40;
    if (item.semResponsavel) pontos += 25;
    if (item.vencimento && item.vencimento >= `${periodo.mesAtual}-15`) pontos += 15;
    if (prio === 'baixa' || prio === 'normal') pontos += 20;
    return pontos;
  };

  return [...itensDezembro]
    .sort((a, b) => pontuacaoRemocao(b) - pontuacaoRemocao(a) || (b.vencimento ?? '').localeCompare(a.vencimento ?? ''))
    .slice(0, quantidade);
}

function simularImpactoMutacoes(opcoes: {
  mapaAtual: Record<string, ItemDossie>;
  mutacoes: MutacaoItemRecomendada[];
  parametros: ParametrosSimulacao;
  equipeBase: CapacidadePessoaDossie[];
  dataReferencia: string;
  inicioContagemDezembro: string;
  dezembroAntes: AnaliseMesAgente;
  equipeAntes: CargaPessoaAgente[];
  filaAntes: AnaliseFilaAgente;
}): ImpactoSimuladoRecomendacao
{
  const {
    mapaAtual,
    mutacoes,
    parametros,
    equipeBase,
    dataReferencia,
    inicioContagemDezembro,
    dezembroAntes,
    equipeAntes,
    filaAntes,
  } = opcoes;

  const copiaMapa: Record<string, ItemDossie> = { ...mapaAtual };
  for (const mut of mutacoes)
  {
    const alvo = copiaMapa[mut.codigo];
    if (!alvo) continue;
    copiaMapa[mut.codigo] = recalcularItemDossie(
      { ...alvo, ...mut.mudancas },
      parametros,
      dataReferencia,
    );
  }

  const itensDepois = Object.values(copiaMapa).filter((i) => !itemForaDaCargaAtiva(i));
  const periodo = periodoDoDossie({ dataReferencia, parametros });
  const itensDezDepois = itensDepois.filter((i) => i.onda === 'dezembro' || i.onda === 'estabilizacao');
  const dezembroDepois = simularMes({
    mesReferencia: periodo.mesAtual,
    aPartirDeIso: inicioContagemDezembro,
    itensDoMes: itensDezDepois,
    dataReferencia,
    parametros,
    equipe: equipeBase,
    semente: 20261211,
    ehDezembro: periodo.viraAno,
  });
  const equipeDepois = calcularCargaEquipe(itensDepois, equipeBase, parametros, dataReferencia);
  const filaDepois = calcularAnaliseFila(itensDepois, equipeBase, parametros);

  const horasAtivasAntes = arred1(equipeAntes.reduce((s, p) => s + p.horasProjetadasAtivas, 0));
  const horasAtivasDepois = arred1(equipeDepois.reduce((s, p) => s + p.horasProjetadasAtivas, 0));
  const horasLiberadas = arred1(Math.max(0, horasAtivasAntes - horasAtivasDepois));
  const ganhoDiasUteis = arred1(Math.max(0, filaAntes.tempoMedioAtualDias - filaDepois.tempoMedioAtualDias));

  const pessoasAfetadas: ImpactoPessoaSimulado[] = [];
  for (const pAntes of equipeAntes)
  {
    const pDepois = equipeDepois.find((x) => x.id === pAntes.id);
    if (!pDepois) continue;
    if (Math.abs(pAntes.horasProjetadasAtivas - pDepois.horasProjetadasAtivas) >= 0.2)
    {
      pessoasAfetadas.push({
        nome: pAntes.nome,
        horasAntes: pAntes.horasProjetadasAtivas,
        horasDepois: pDepois.horasProjetadasAtivas,
        usoAntesPct: pAntes.percentualUso,
        usoDepoisPct: pDepois.percentualUso,
      });
    }
  }

  const partes: string[] = [];
  if (dezembroDepois.chanceCumprimentoPct !== dezembroAntes.chanceCumprimentoPct)
  {
    partes.push(`Chance em ${periodo.atual}: ${dezembroAntes.chanceCumprimentoPct}% para ${dezembroDepois.chanceCumprimentoPct}%`);
  }
  if (horasLiberadas > 0)
  {
    partes.push(`Carga imediata: menos ${fmtNumero(horasLiberadas)}h projetadas`);
  }
  else if (pessoasAfetadas.length >= 2)
  {
    const aliviada = [...pessoasAfetadas].sort((a, b) => (a.horasDepois - a.horasAntes) - (b.horasDepois - b.horasAntes))[0]!;
    partes.push(`${aliviada.nome.split(' ')[0]}: ${fmtNumero(aliviada.horasAntes)}h para ${fmtNumero(aliviada.horasDepois)}h (${aliviada.usoAntesPct}% para ${aliviada.usoDepoisPct}%)`);
  }
  if (ganhoDiasUteis > 0)
  {
    partes.push(`Espera média: ${fmtNumero(filaAntes.tempoMedioAtualDias)}d para ${fmtNumero(filaDepois.tempoMedioAtualDias)}d úteis`);
  }
  if (!partes.length)
  {
    partes.push('Elimina pendência operacional sem aumentar o risco do mês');
  }

  return {
    chanceDezembroAntesPct: dezembroAntes.chanceCumprimentoPct,
    chanceDezembroDepoisPct: dezembroDepois.chanceCumprimentoPct,
    entregasDezembroAntes: dezembroAntes.entregasPlanejadas,
    entregasDezembroDepois: dezembroDepois.entregasPlanejadas,
    horasAtivasAntes,
    horasAtivasDepois,
    horasLiberadas,
    tempoFilaAntesDias: filaAntes.tempoMedioAtualDias,
    tempoFilaDepoisDias: filaDepois.tempoMedioAtualDias,
    ganhoDiasUteis,
    pessoasAfetadas,
    resumoDelta: limpar(partes.join(' · ')),
  };
}

function detectarConflitosReais(opcoes: {
  itens: ItemDossie[];
  equipe: CargaPessoaAgente[];
  parametros: ParametrosSimulacao;
  dataReferencia: string;
  itensFuturosEmAndamento: ItemDossie[];
  itensEmEspera: ItemDossie[];
  itensSemResponsavel: ItemDossie[];
  itensComAnomaliaData: ItemDossie[];
}): ConflitoDossie[]
{
  const {
    itens,
    equipe,
    parametros,
    dataReferencia,
    itensFuturosEmAndamento,
    itensEmEspera,
    itensSemResponsavel,
    itensComAnomaliaData,
  } = opcoes;
  const conflitos: ConflitoDossie[] = [];
  const periodo = periodoDoDossie({ dataReferencia, parametros });

  // 1. Colisoes diretas de prazo na mesma pessoa em dezembro
  for (const pessoa of equipe)
  {
    const daPessoaDez = itens
      .filter((i) => (i.onda === 'dezembro' || i.onda === 'estabilizacao') && cabeAoResponsavel(i.responsavel, pessoa.nome) && i.vencimento)
      .sort((a, b) => (a.vencimento ?? '').localeCompare(b.vencimento ?? ''));

    if (daPessoaDez.length >= 2)
    {
      const colidindo: ItemDossie[] = [];
      for (let idx = 0; idx < daPessoaDez.length; idx++)
      {
        const atual = daPessoaDez[idx]!;
        const vizinhoProximo = daPessoaDez.some((outro, j) =>
        {
          if (j === idx) return false;
          const diff = Math.abs(Date.parse(`${atual.vencimento}T12:00:00Z`) - Date.parse(`${outro.vencimento}T12:00:00Z`));
          return diff <= 86_400_000;
        });
        if (vizinhoProximo) colidindo.push(atual);
      }

      if (colidindo.length >= 2)
      {
        const horasColisao = arred1(colidindo.reduce((s, i) => s + (i.horasNominais ?? 0), 0) * parametros.fatorMargem);
        const datasTexto = [...new Set(colidindo.map((i) => formatarDataBrDossie(i.vencimento)?.slice(0, 5)).filter(Boolean))].join(' e ');
        conflitos.push({
          id: `conflito-colisao-${pessoa.id}`,
          tipo: 'colisao_prazo',
          severidade: pessoa.status === 'sobrecarregado' ? 'critico' : 'atencao',
          titulo: limpar(`Colisão de vencimentos em ${pessoa.nome.split(' ')[0]} (${datasTexto})`),
          detalhe: limpar(
            `${colidindo.map((i) => i.codigo).join(', ')} vencem na mesma janela de 24h a 48h e somam ${fmtNumero(horasColisao)}h projetadas frente ao teto ${doLimite(pessoa)} de ${fmtNumero(pessoa.capacidadeSaudavelHoras)}h.`,
          ),
          codigos: colidindo.map((i) => i.codigo),
          pessoas: [pessoa.nome],
        });
      }
    }
  }

  // 2. Desvio de foco em prioridades futuras (P2) concorrendo com entregas imediatas
  if (itensFuturosEmAndamento.length > 0)
  {
    const horasProj = arred1(itensFuturosEmAndamento.reduce((s, i) => s + (i.horasNominais ?? 0), 0) * parametros.fatorMargem);
    const donos = [...new Set(itensFuturosEmAndamento.map((i) => i.responsavel).filter(Boolean))];
    conflitos.push({
      id: 'conflito-desvio-p2',
      tipo: 'desvio_p2',
      severidade: 'critico',
      titulo: limpar(`Frentes futuras abertas desviando ${fmtNumero(horasProj)}h do fechamento de ${periodo.atual}`),
      detalhe: limpar(
        `${itensFuturosEmAndamento.map((i) => i.codigo).join(', ')} têm prazo a partir de ${periodo.aPartirDoFuturo}, mas estão em execução agora com ${donos.length ? donos.join(' e ') : 'a equipe'}.`,
      ),
      codigos: itensFuturosEmAndamento.map((i) => i.codigo),
      pessoas: donos,
    });
  }

  // 3. Desequilibrio de carga entre membros da equipe
  const sobrecarregados = equipe.filter((p) => p.status === 'sobrecarregado');
  const livres = [...equipe].filter((p) => p.status === 'com_espaco').sort((a, b) => a.percentualUso - b.percentualUso);
  if (sobrecarregados.length > 0 && livres.length > 0)
  {
    const maisCheio = [...sobrecarregados].sort((a, b) => b.percentualUso - a.percentualUso)[0]!;
    const maisLivre = livres[0]!;
    const folgaLivre = arred1(Math.max(0, maisLivre.capacidadeSaudavelHoras - maisLivre.horasProjetadasAtivas));
    conflitos.push({
      id: 'conflito-assimetria-equipe',
      tipo: 'sobrecarga_equipe',
      severidade: 'critico',
      titulo: limpar(`Assimetria de carga entre ${maisCheio.nome.split(' ')[0]} (${maisCheio.percentualUso}%) e ${maisLivre.nome.split(' ')[0]} (${maisLivre.percentualUso}%)`),
      detalhe: limpar(
        `${maisCheio.nome} acumula ${fmtNumero(maisCheio.horasProjetadasAtivas)}h projetadas para um limite saudável de ${fmtNumero(maisCheio.capacidadeSaudavelHoras)}h, enquanto ${maisLivre.nome.split(' ')[0]} ainda dispõe de ${fmtNumero(folgaLivre)}h livres ${maisLivre.semanas > 1 ? 'no mês' : 'na semana'}.`,
      ),
      codigos: maisCheio.codigosAtivos,
      pessoas: [maisCheio.nome, maisLivre.nome],
    });
  }

  // 4. Dependencias externas com vencimento proximo
  const bloqueadasUrgentes = itensEmEspera.filter(
    (i) => !i.vencimento || i.vencimento <= somarDiasIsoDossie(dataReferencia, 21),
  );
  if (bloqueadasUrgentes.length > 0)
  {
    const detalhes = bloqueadasUrgentes
      .slice(0, 3)
      .map((i) => `${i.codigo} (${i.bloqueioExterno || 'retorno pendente'})`)
      .join(', ');
    conflitos.push({
      id: 'conflito-dependencia-externa',
      tipo: 'dependencia_externa',
      severidade: 'atencao',
      titulo: limpar(`${bloqueadasUrgentes.length} ${bloqueadasUrgentes.length === 1 ? 'entrega travada' : 'entregas travadas'} por dependência externa`),
      detalhe: limpar(
        `${detalhes}. Sem destravar o insumo externo, não devem consumir a capacidade útil da semana.`,
      ),
      codigos: bloqueadasUrgentes.map((i) => i.codigo),
      pessoas: [...new Set(bloqueadasUrgentes.map((i) => i.responsavel).filter(Boolean))],
    });
  }

  // 5. Demandas de dezembro sem responsavel
  const semDonoCriticas = itensSemResponsavel.filter((i) => i.onda === 'dezembro' || i.onda === 'estabilizacao');
  if (semDonoCriticas.length > 0)
  {
    conflitos.push({
      id: 'conflito-sem-dono-dezembro',
      tipo: 'sem_responsavel',
      severidade: 'critico',
      titulo: limpar(`${semDonoCriticas.length} ${semDonoCriticas.length === 1 ? `entrega de ${periodo.atual} está` : `entregas de ${periodo.atual} estão`} sem responsável`),
      detalhe: limpar(
        `${semDonoCriticas.map((i) => `${i.codigo} (${i.titulo})`).join(', ')} precisa de dono definido para não virar atraso silencioso ${periodo.antesDoFim}.`,
      ),
      codigos: semDonoCriticas.map((i) => i.codigo),
      pessoas: [],
    });
  }

  // 6. Anomalias de calendario
  if (itensComAnomaliaData.length > 0)
  {
    const ex = itensComAnomaliaData[0]!;
    conflitos.push({
      id: 'conflito-agenda-invalida',
      tipo: 'agenda_invalida',
      severidade: ex.diasUteis === 0 ? 'critico' : 'atencao',
      titulo: limpar(`${itensComAnomaliaData.length} ${itensComAnomaliaData.length === 1 ? 'data marcada' : 'datas marcadas'} em feriado ou janela inválida`),
      detalhe: limpar(`${ex.codigo}: ${ex.anomaliaData}.`),
      codigos: itensComAnomaliaData.map((i) => i.codigo),
      pessoas: [...new Set(itensComAnomaliaData.map((i) => i.responsavel).filter(Boolean))],
    });
  }

  return conflitos;
}

export function compararPareceresDossie(antes: ParecerAgente, depois: ParecerAgente): ResumoDeltaCenario
{
  const deltaChanceDezembroPct = depois.dezembro.chanceCumprimentoPct - antes.dezembro.chanceCumprimentoPct;
  const deltaEntregasDezembro = depois.dezembro.entregasPlanejadas - antes.dezembro.entregasPlanejadas;
  const horasAntes = arred1(antes.equipe.reduce((s, p) => s + p.horasProjetadasAtivas, 0));
  const horasDepois = arred1(depois.equipe.reduce((s, p) => s + p.horasProjetadasAtivas, 0));
  const deltaHorasAtivas = arred1(horasDepois - horasAntes);
  const deltaDiasFila = arred1(depois.fila.tempoMedioAtualDias - antes.fila.tempoMedioAtualDias);

  const mudou = deltaChanceDezembroPct !== 0
    || deltaEntregasDezembro !== 0
    || Math.abs(deltaHorasAtivas) >= 0.1
    || Math.abs(deltaDiasFila) >= 0.1;

  if (!mudou)
  {
    return {
      mudou: false,
      deltaChanceDezembroPct: 0,
      deltaEntregasDezembro: 0,
      deltaHorasAtivas: 0,
      deltaDiasFila: 0,
      texto: 'Cenário idêntico à base de comparação.',
    };
  }

  const trechos: string[] = [];
  const mes = nomeDoMes(depois.dezembro.mesReferencia);
  if (deltaChanceDezembroPct !== 0)
  {
    trechos.push(`Chance em ${mes}: ${antes.dezembro.chanceCumprimentoPct}% para ${depois.dezembro.chanceCumprimentoPct}%`);
  }
  if (deltaEntregasDezembro !== 0)
  {
    trechos.push(`Escopo de ${mes}: ${antes.dezembro.entregasPlanejadas} para ${depois.dezembro.entregasPlanejadas} entregas`);
  }
  if (Math.abs(deltaHorasAtivas) >= 0.1)
  {
    trechos.push(`Carga imediata: ${fmtNumero(horasAntes)}h para ${fmtNumero(horasDepois)}h projetadas`);
  }
  if (Math.abs(deltaDiasFila) >= 0.1)
  {
    trechos.push(`Espera média: ${fmtNumero(antes.fila.tempoMedioAtualDias)}d para ${fmtNumero(depois.fila.tempoMedioAtualDias)}d úteis`);
  }

  return {
    mudou: true,
    deltaChanceDezembroPct,
    deltaEntregasDezembro,
    deltaHorasAtivas,
    deltaDiasFila,
    texto: limpar(trechos.join(' · ')),
  };
}

export function gerarParecerAgente(
  dossie: Pick<DossieVivo, 'itens' | 'parametros' | 'equipe' | 'dataReferencia'>,
): ParecerAgente
{
  const parametros = dossie.parametros ?? PARAMETROS_SIMULACAO_PADRAO;
  const equipeBase = dossie.equipe?.length ? dossie.equipe : EQUIPE_PADRAO_DEV;
  const dataRef = dossie.dataReferencia || '2026-12-10';
  const itens = Object.values(dossie.itens).filter((item) => !itemForaDaCargaAtiva(item));
  const inicioContagemDezembro = somarDiasIsoDossie(dataRef, 1);
  const periodo = periodoDoDossie({ dataReferencia: dataRef, parametros });

  const itensDezembro = itens.filter((i) => i.onda === 'dezembro' || i.onda === 'estabilizacao');
  // com período longo, o que vence depois do mês seguinte não disputa a capacidade dele
  const cabeNoMesSeguinte = (i: ItemDossie) => !parametros.periodoFim
    || (i.ondaPlanejada ? i.ondaPlanejada !== 'Q1' : (i.vencimento ?? i.inicio ?? '') <= ultimoDiaDoMes(periodo.mesSeguinte));
  const itensJaneiro = itens.filter((i) => i.onda === 'janeiro' && cabeNoMesSeguinte(i));
  const itensEmEspera = itens.filter((i) => i.onda === 'espera' || Boolean(i.bloqueioExterno));
  const itensComAnomaliaData = itens.filter((i) => Boolean(i.anomaliaData));
  const itensSemResponsavel = itens.filter((i) => Boolean(i.semResponsavel) && i.onda !== 'pausado_p2');
  const itensFuturosEmAndamento = itens.filter((i) => ehFuturaEmAndamento(i));

  const dezembro = simularMes({
    mesReferencia: periodo.mesAtual,
    aPartirDeIso: inicioContagemDezembro,
    itensDoMes: itensDezembro,
    dataReferencia: dataRef,
    parametros,
    equipe: equipeBase,
    semente: 20261211,
    ehDezembro: periodo.viraAno,
  });

  const janeiro = simularMes({
    mesReferencia: periodo.mesSeguinte,
    aPartirDeIso: periodo.inicioSeguinte,
    itensDoMes: itensJaneiro,
    dataReferencia: dataRef,
    parametros,
    equipe: equipeBase,
    semente: 20270104,
    ehDezembro: periodo.mesSeguinte.endsWith('-12'),
  });

  const equipe = calcularCargaEquipe(itens, equipeBase, parametros, dataRef);
  const fila = calcularAnaliseFila(itens, equipeBase, parametros);

  const conflitos = detectarConflitosReais({
    itens,
    equipe,
    parametros,
    dataReferencia: dataRef,
    itensFuturosEmAndamento,
    itensEmEspera,
    itensSemResponsavel,
    itensComAnomaliaData,
  });

  const gargalos: string[] = [];
  const recomendacoes: RecomendacaoAgente[] = [];
  const codigosMovidosJaneiro = new Set<string>();

  // 1. Estancar desvio de foco P2 (provoca primeiro o estancamento de itens futuros que drenam a equipe agora)
  if (itensFuturosEmAndamento.length > 0)
  {
    const horasNominais = arred1(itensFuturosEmAndamento.reduce((s, i) => s + (i.horasNominais ?? 0), 0));
    const horasProjetadas = arred1(horasNominais * parametros.fatorMargem);
    const donos = [...new Set(itensFuturosEmAndamento.map((i) => i.responsavel).filter(Boolean))];
    const donoTexto = donos.length ? donos.join(' e ') : 'a equipe';

    const verbo = itensFuturosEmAndamento.length === 1 ? 'já está aberta' : 'já estão abertas';
    gargalos.push(
      limpar(
        `Desvio de foco em demandas futuras: ${itensFuturosEmAndamento.length} ${itensFuturosEmAndamento.length === 1 ? 'tarefa prevista' : 'tarefas previstas'} para ${periodo.futuros} ${verbo} ocupando ${fmtNumero(horasProjetadas)}h estimadas de ${donoTexto}.`,
      ),
    );

    const mutacoesP2: MutacaoItemRecomendada[] = itensFuturosEmAndamento.map((i) => ({
      codigo: i.codigo,
      mudancas: {
        onda: 'pausado_p2',
        notaDecisao: `Pausada no plano até concluir as prioridades de ${periodo.atual}.`,
      },
    }));

    const impactoSimulado = simularImpactoMutacoes({
      mapaAtual: dossie.itens,
      mutacoes: mutacoesP2,
      parametros,
      equipeBase,
      dataReferencia: dataRef,
      inicioContagemDezembro,
      dezembroAntes: dezembro,
      equipeAntes: equipe,
      filaAntes: fila,
    });

    const listaCodigos = itensFuturosEmAndamento.map((i) => i.codigo).join(', ');
    const ganhosP2: string[] = [];
    for (const p of impactoSimulado.pessoasAfetadas.slice(0, 2))
    {
      ganhosP2.push(`${p.nome.split(' ')[0]}: ${fmtNumero(p.horasAntes)}h -> ${fmtNumero(p.horasDepois)}h`);
    }
    if (impactoSimulado.ganhoDiasUteis > 0)
    {
      ganhosP2.push(`Espera: ${fmtNumero(impactoSimulado.tempoFilaAntesDias)}d -> ${fmtNumero(impactoSimulado.tempoFilaDepoisDias)}d`);
    }
    if (!ganhosP2.length)
    {
      ganhosP2.push(`Carga ativa: ${fmtNumero(impactoSimulado.horasAtivasAntes)}h -> ${fmtNumero(impactoSimulado.horasAtivasDepois)}h`);
    }

    recomendacoes.push({
      id: 'rec-pausar-p2',
      ordem: recomendacoes.length + 1,
      tipoAcao: 'pausar_p2',
      eixoDecisao: 'foco_p2',
      titulo: limpar(`Estancar ${itensFuturosEmAndamento.length} ${itensFuturosEmAndamento.length === 1 ? 'demanda futura' : 'demandas futuras'} (${listaCodigos}) até fechar ${periodo.atual}`),
      problemaCurto: limpar(`${donoTexto} tem ${itensFuturosEmAndamento.length} ${itensFuturosEmAndamento.length === 1 ? `tarefa de ${periodo.futurosCurtos} aberta` : `tarefas de ${periodo.futurosCurtos} abertas`} consumindo ${fmtNumero(horasProjetadas)}h da semana (${listaCodigos}).`),
      ganhoAntesDepois: limpar(ganhosP2.join(' · ')),
      impactoEsperado: limpar(
        `Libera ${fmtNumero(horasProjetadas)}h projetadas de ${donoTexto} e reduz a espera média por entrega de ${fmtNumero(impactoSimulado.tempoFilaAntesDias)} para ${fmtNumero(impactoSimulado.tempoFilaDepoisDias)} dias úteis.`,
      ),
      codigosAfetados: itensFuturosEmAndamento.map((i) => i.codigo),
      mutacoes: mutacoesP2,
      impactoSimulado,
    });
  }

  // 2. Estouro de entregas em dezembro frente aos dias uteis antes do recesso
  if (dezembro.excessoEntregas > 0)
  {
    gargalos.unshift(
      limpar(
        `Calendário apertado em ${periodo.atual}: há ${dezembro.entregasPlanejadas} entregas (${fmtNumero(dezembro.horasProjetadasPlanejadas)}h projetadas) para ${dezembro.diasUteis} dias úteis, mas cabem com alta segurança até ${dezembro.limiteSeguroEntregas} (chance atual de ${dezembro.chanceCumprimentoPct}%).`,
      ),
    );

    const candidatas = selecionarCandidatasParaJaneiro(
      itens.filter((i) => i.onda === 'dezembro'),
      dezembro.excessoEntregas,
      periodo,
    );
    if (candidatas.length > 0)
    {
      for (const c of candidatas) codigosMovidosJaneiro.add(c.codigo);

      const mutacoesCorte: MutacaoItemRecomendada[] = candidatas.map((c) => ({
        codigo: c.codigo,
        mudancas: {
          onda: 'janeiro',
          notaDecisao: `Movida para ${periodo.seguinte} para preservar a previsibilidade das entregas de ${periodo.atual}.`,
        },
      }));

      const impactoSimulado = simularImpactoMutacoes({
        mapaAtual: dossie.itens,
        mutacoes: mutacoesCorte,
        parametros,
        equipeBase,
        dataReferencia: dataRef,
        inicioContagemDezembro,
        dezembroAntes: dezembro,
        equipeAntes: equipe,
        filaAntes: fila,
      });

      const listaCodigos = candidatas.map((c) => c.codigo).join(', ');
      const ganhosCorte = [
        `Chance: ${dezembro.chanceCumprimentoPct}% -> ${impactoSimulado.chanceDezembroDepoisPct}%`,
        `Entregas ${periodo.curtoAtual}: ${impactoSimulado.entregasDezembroAntes} -> ${impactoSimulado.entregasDezembroDepois}`,
      ];
      if (impactoSimulado.horasLiberadas > 0)
      {
        ganhosCorte.push(`Carga: ${fmtNumero(impactoSimulado.horasAtivasAntes)}h -> ${fmtNumero(impactoSimulado.horasAtivasDepois)}h`);
      }

      recomendacoes.push({
        id: 'rec-mover-excesso-janeiro',
        ordem: recomendacoes.length + 1,
        tipoAcao: 'mover_excesso_janeiro',
        eixoDecisao: 'escopo_dezembro',
        titulo: limpar(`Reprogramar ${candidatas.length} ${candidatas.length === 1 ? 'entrega' : 'entregas'} sem trava contratual para ${periodo.seguinte} (${listaCodigos})`),
        problemaCurto: limpar(`${periodo.Atual} tem ${dezembro.entregasPlanejadas} entregas para um teto seguro de ${dezembro.limiteSeguroEntregas} nos ${dezembro.diasUteis} dias úteis restantes (${listaCodigos} podem ir para ${periodo.seguinte}).`),
        ganhoAntesDepois: limpar(ganhosCorte.join(' · ')),
        impactoEsperado: limpar(
          `Eleva a chance de cumprir ${periodo.atual} de ${dezembro.chanceCumprimentoPct}% para ${impactoSimulado.chanceDezembroDepoisPct}% e alivia ${fmtNumero(impactoSimulado.horasLiberadas)}h projetadas da janela${periodo.viraAno ? ' pré-recesso' : ' atual'}.`,
        ),
        codigosAfetados: candidatas.map((c) => c.codigo),
        mutacoes: mutacoesCorte,
        impactoSimulado,
      });
    }
  }

  // 3. Desequilibrio da equipe: redistribuicao real de responsabilidade + alocacao de sem dono
  const sobrecarregados = [...equipe]
    .filter((p) => p.status === 'sobrecarregado')
    .sort((a, b) => b.percentualUso - a.percentualUso);
  const comEspaco = [...equipe]
    .filter((p) => p.status === 'com_espaco')
    .sort((a, b) => a.percentualUso - b.percentualUso);

  if (sobrecarregados.length > 0 && comEspaco.length > 0)
  {
    const nomesCheios = sobrecarregados.map((p) => p.nome.split(' ')[0]).join(' e ');
    const destinoLivre = comEspaco[0]!;
    const nomeLivre = destinoLivre.nome.split(' ')[0]!;
    gargalos.push(
      limpar(
        `Desequilíbrio na equipe: ${nomesCheios} ${sobrecarregados.length === 1 ? 'opera acima' : 'operam acima'} do limite saudável ${doLimite(destinoLivre)} enquanto ${nomeLivre} opera a ${destinoLivre.percentualUso}% (${fmtNumero(destinoLivre.horasProjetadasAtivas)}h de ${fmtNumero(destinoLivre.capacidadeSaudavelHoras)}h).`,
      ),
    );

    const origemSobrecarregada = sobrecarregados[0]!;
    const transferiveis = itens
      .filter(
        (i) =>
          i.onda === 'dezembro'
          && !codigosMovidosJaneiro.has(i.codigo)
          && !i.bloqueioExterno
          && mesmoResponsavelDossie(i.responsavel, origemSobrecarregada.nome),
      )
      .sort((a, b) => (a.horasNominais ?? 3) - (b.horasNominais ?? 3));

    const itemTransferir = transferiveis.find((i) => !i.compromissoDezembro) ?? transferiveis[0];
    const horasItemProj = arred1(((itemTransferir?.horasNominais ?? 0) * parametros.fatorMargem));

    if (
      itemTransferir
      && destinoLivre.horasProjetadasAtivas + horasItemProj <= destinoLivre.capacidadeSaudavelHoras * 1.15
    )
    {
      const mutacoesTroca: MutacaoItemRecomendada[] = [
        {
          codigo: itemTransferir.codigo,
          mudancas: {
            responsavel: destinoLivre.nome,
            notaDecisao: `Transferida de ${origemSobrecarregada.nome.split(' ')[0]} para ${destinoLivre.nome.split(' ')[0]} para destravar gargalo de ${periodo.atual}.`,
          },
        },
      ];
      const impactoSimulado = simularImpactoMutacoes({
        mapaAtual: dossie.itens,
        mutacoes: mutacoesTroca,
        parametros,
        equipeBase,
        dataReferencia: dataRef,
        inicioContagemDezembro,
        dezembroAntes: dezembro,
        equipeAntes: equipe,
        filaAntes: fila,
      });

      const ganhosTroca = impactoSimulado.pessoasAfetadas
        .map((p) => `${p.nome.split(' ')[0]}: ${fmtNumero(p.horasAntes)}h -> ${fmtNumero(p.horasDepois)}h`)
        .join(' · ');

      recomendacoes.push({
        id: 'rec-redistribuir-carga',
        ordem: recomendacoes.length + 1,
        tipoAcao: 'redistribuir_carga',
        eixoDecisao: 'equilibrio_equipe',
        titulo: limpar(`Transferir ${itemTransferir.codigo} (${itemTransferir.titulo}) de ${origemSobrecarregada.nome.split(' ')[0]} para ${destinoLivre.nome.split(' ')[0]}`),
        problemaCurto: limpar(`${origemSobrecarregada.nome.split(' ')[0]} está acima do limite ${doLimite(origemSobrecarregada)} (${fmtNumero(origemSobrecarregada.horasProjetadasAtivas)}h / ${fmtNumero(origemSobrecarregada.capacidadeSaudavelHoras)}h) enquanto ${destinoLivre.nome.split(' ')[0]} tem margem disponível.`),
        ganhoAntesDepois: limpar(ganhosTroca || `${origemSobrecarregada.nome.split(' ')[0]}: menos ${fmtNumero(horasItemProj)}h`),
        impactoEsperado: limpar(
          `Redistribui ${fmtNumero(horasItemProj)}h projetadas sem adiar a entrega de ${periodo.atual} (${impactoSimulado.resumoDelta}).`,
        ),
        codigosAfetados: [itemTransferir.codigo],
        mutacoes: mutacoesTroca,
        impactoSimulado,
      });
    }
  }

  const semDonoDezembro = itensSemResponsavel.filter((i) => i.onda === 'dezembro' || i.onda === 'estabilizacao');
  if (semDonoDezembro.length > 0)
  {
    const destino = comEspaco[0] ?? [...equipe].sort((a, b) => a.percentualUso - b.percentualUso)[0];
    if (destino)
    {
      const mutacoesAlocar: MutacaoItemRecomendada[] = semDonoDezembro.map((i) => ({
        codigo: i.codigo,
        mudancas: {
          responsavel: destino.nome,
          notaDecisao: `Alocada para ${destino.nome} na reunião de equilíbrio da equipe.`,
        },
      }));
      const impactoSimulado = simularImpactoMutacoes({
        mapaAtual: dossie.itens,
        mutacoes: mutacoesAlocar,
        parametros,
        equipeBase,
        dataReferencia: dataRef,
        inicioContagemDezembro,
        dezembroAntes: dezembro,
        equipeAntes: equipe,
        filaAntes: fila,
      });

      const codigos = semDonoDezembro.map((i) => i.codigo).join(', ');
      const pDestino = impactoSimulado.pessoasAfetadas.find((p) => mesmoResponsavelDossie(p.nome, destino.nome));
      const ganhoAlocar = pDestino
        ? `Sem dono em ${periodo.curtoAtual}: ${semDonoDezembro.length} -> 0 · ${destino.nome.split(' ')[0]}: ${fmtNumero(pDestino.horasAntes)}h -> ${fmtNumero(pDestino.horasDepois)}h`
        : `Sem dono em ${periodo.curtoAtual}: ${semDonoDezembro.length} -> 0`;

      recomendacoes.push({
        id: 'rec-alocar-sem-dono',
        ordem: recomendacoes.length + 1,
        tipoAcao: 'alocar_sem_dono',
        eixoDecisao: 'equilibrio_equipe',
        titulo: limpar(`Atribuir ${codigos} para ${destino.nome}`),
        problemaCurto: limpar(`${codigos} está prevista para ${periodo.atual} sem responsável definido e pode travar ${periodo.antesDoFim}.`),
        ganhoAntesDepois: limpar(ganhoAlocar),
        impactoEsperado: limpar(
          `Elimina demanda sem responsável em ${periodo.atual} aproveitando a disponibilidade de ${destino.nome.split(' ')[0]} (${destino.percentualUso}% de uso atual).`,
        ),
        codigosAfetados: semDonoDezembro.map((i) => i.codigo),
        mutacoes: mutacoesAlocar,
        impactoSimulado,
      });
    }
  }

  // 4. Anomalias criticas de calendario (0 dias uteis, vencimento em feriado ou intervalo invertido)
  const itensFeriadoCritico = itensComAnomaliaData.filter((i) =>
    i.diasUteis === 0 || Boolean(i.anomaliaData && /Vencimento cai em dia sem expediente|Data final/i.test(i.anomaliaData)),
  );
  if (itensFeriadoCritico.length > 0)
  {
    const primeiro = itensFeriadoCritico[0]!;
    if (gargalos.length < 3)
    {
      gargalos.push(
        limpar(
          `Erro de agenda no calendário: ${itensFeriadoCritico.length} ${itensFeriadoCritico.length === 1 ? 'entrega cai' : 'entregas caem'} em feriado ou data inválida (${primeiro.codigo}: ${primeiro.anomaliaData}).`,
        ),
      );
    }

    const mutacoesFeriado: MutacaoItemRecomendada[] = itensFeriadoCritico.map((item) =>
    {
      const baseData = item.inicio && item.vencimento && item.vencimento >= item.inicio
        ? item.inicio
        : (item.vencimento ?? `${periodo.mesSeguinte}-04`);
      const novoInicio = proximoDiaUtil(baseData, parametros.incluirFeriadoRj);
      const novoFim = proximoDiaUtil(somarDiasIsoDossie(novoInicio, 1), parametros.incluirFeriadoRj);
      return {
        codigo: item.codigo,
        mudancas: {
          inicio: novoInicio,
          vencimento: novoFim,
          notaDecisao: `Agenda ajustada para dias úteis (${formatarDataBrDossie(novoInicio)} a ${formatarDataBrDossie(novoFim)}).`,
        },
      };
    });

    const impactoSimulado = simularImpactoMutacoes({
      mapaAtual: dossie.itens,
      mutacoes: mutacoesFeriado,
      parametros,
      equipeBase,
      dataReferencia: dataRef,
      inicioContagemDezembro,
      dezembroAntes: dezembro,
      equipeAntes: equipe,
      filaAntes: fila,
    });

    const codigosFeriado = itensFeriadoCritico.map((i) => i.codigo).join(', ');
    recomendacoes.push({
      id: 'rec-corrigir-feriado',
      ordem: recomendacoes.length + 1,
      tipoAcao: 'corrigir_feriado',
      eixoDecisao: 'higiene_agenda',
      titulo: limpar(`Corrigir datas marcadas em feriado (${codigosFeriado})`),
      problemaCurto: limpar(`${codigosFeriado} tem prazo agendado em feriado ou dia sem expediente (${primeiro.anomaliaData}).`),
      ganhoAntesDepois: limpar(`Datas inválidas: ${itensFeriadoCritico.length} -> 0 · Janela útil: 0d -> 2d úteis`),
      impactoEsperado: limpar(
        'Move entregas agendadas em feriados ou fins de semana para o próximo dia útil válido no calendário.',
      ),
      codigosAfetados: itensFeriadoCritico.map((i) => i.codigo),
      mutacoes: mutacoesFeriado,
      impactoSimulado,
    });
  }

  if (itensEmEspera.length > 0 && gargalos.length < 3)
  {
    const lista = itensEmEspera.slice(0, 2).map((i) => i.codigo).join(', ');
    gargalos.push(
      limpar(
        `Dependência de terceiros: ${itensEmEspera.length} ${itensEmEspera.length === 1 ? 'demanda depende' : 'demandas dependem'} de retorno externo antes de entrar em execução (${lista}).`,
      ),
    );
  }

  if (fila.tarefasSimultaneasAtual > fila.tarefasSimultaneasRecomendado && gargalos.length < 3)
  {
    gargalos.push(
      limpar(
        `Muitas frentes abertas ao mesmo tempo: ${fila.tarefasSimultaneasAtual} tarefas em paralelo elevam a espera média para ${fmtNumero(fila.tempoMedioAtualDias)} dias úteis (contra ${fmtNumero(fila.tempoMedioFocadoDias)} dias úteis no ritmo focado).`,
      ),
    );
  }

  // Cruzamento vivo entre Dezembro e Janeiro com horas, compromissos e capacidade
  const saldoJanTexto = janeiro.folgaEntregas > 0
    ? `${periodo.Seguinte} ainda absorve até ${janeiro.folgaEntregas} ${janeiro.folgaEntregas === 1 ? 'entrega adicional' : 'entregas adicionais'} (${fmtNumero(janeiro.horasProjetadasPlanejadas)}h comprometidas de ${fmtNumero(janeiro.capacidadePlanejavelHoras)}h disponíveis nos ${janeiro.diasUteis} dias úteis).`
    : `${periodo.Seguinte} já está no teto seguro (${janeiro.entregasPlanejadas} entregas para limite de ${janeiro.limiteSeguroEntregas} em ${janeiro.diasUteis} dias úteis), exigindo triagem rigorosa de novas entradas.`;

  const cruzamentoDezJan = limpar(
    `${periodo.Atual} concentra ${dezembro.entregasPlanejadas} ${dezembro.entregasPlanejadas === 1 ? 'entrega ativa' : 'entregas ativas'} (${fmtNumero(dezembro.horasProjetadasPlanejadas)}h projetadas contra ${fmtNumero(dezembro.capacidadePlanejavelHoras)}h úteis em ${dezembro.diasUteis} dias úteis${dezembro.compromissosCount > 0 ? `, sendo ${dezembro.compromissosCount} com compromisso firme` : ''}${dezembro.atrasadasCount > 0 ? ` e ${dezembro.atrasadasCount} já vencidas` : ''}). ${saldoJanTexto}`,
  );

  let resumoCenario = '';
  if (dezembro.nivel === 'seguro')
  {
    const pluralDez = dezembro.entregasPlanejadas === 1
      ? `a entrega ativa de ${periodo.atual} cabe`
      : `as ${dezembro.entregasPlanejadas} entregas de ${periodo.atual} (${fmtNumero(dezembro.horasProjetadasPlanejadas)}h projetadas) cabem`;
    resumoCenario = limpar(
      `Plano em zona segura (${dezembro.chanceCumprimentoPct}% de chance de cumprimento): ${pluralDez} nos ${dezembro.diasUteis} dias úteis disponíveis. Em ${periodo.seguinte}, há ${janeiro.entregasPlanejadas} ${janeiro.entregasPlanejadas === 1 ? 'entrega planejada' : 'entregas planejadas'} para um teto seguro de ${janeiro.limiteSeguroEntregas} nos ${janeiro.diasUteis} dias úteis.`,
    );
  }
  else if (dezembro.nivel === 'atencao')
  {
    resumoCenario = limpar(
      `Plano em atenção (${dezembro.chanceCumprimentoPct}% de chance de cumprimento): ${periodo.atual} soma ${dezembro.entregasPlanejadas} entregas (${fmtNumero(dezembro.horasProjetadasPlanejadas)}h projetadas) para um teto seguro de ${dezembro.limiteSeguroEntregas} em ${dezembro.diasUteis} dias úteis. Reprogramar ${Math.max(1, dezembro.excessoEntregas)} ${dezembro.excessoEntregas === 1 ? 'entrega' : 'entregas'} para ${periodo.seguinte} ou pausar frentes paralelas restabelece a margem ${periodo.antesDoFim}.`,
    );
  }
  else
  {
    resumoCenario = limpar(
      `Risco alto de atraso em ${periodo.atual} (${dezembro.chanceCumprimentoPct}% de chance de entregar tudo): há ${dezembro.entregasPlanejadas} entregas (${fmtNumero(dezembro.horasProjetadasPlanejadas)}h projetadas) disputando ${dezembro.diasUteis} dias úteis, onde cabem com segurança até ${dezembro.limiteSeguroEntregas}. ${periodo.Seguinte} dispõe de ${janeiro.diasUteis} dias úteis (teto seguro de ${janeiro.limiteSeguroEntregas} entregas, hoje com ${janeiro.entregasPlanejadas}) para absorver o excedente sem trava contratual.`,
    );
  }

  const gargalosFinais = gargalos.slice(0, 3);
  if (!gargalosFinais.length)
  {
    gargalosFinais.push('Nenhum gargalo crítico identificado com os parâmetros atuais.');
  }

  return {
    nivelSeguranca: dezembro.nivel,
    rotuloSeguranca: dezembro.rotuloNivel,
    resumoCenario,
    cruzamentoDezJan,
    gargalos: gargalosFinais,
    conflitos,
    recomendacoes: recomendacoes.map((r, idx) => ({ ...r, ordem: idx + 1 })),
    dezembro,
    janeiro,
    equipe,
    fila,
    itensEmEspera,
    itensComAnomaliaData,
    itensSemResponsavel,
    itensFuturosEmAndamento,
  };
}

export type ObjetivoReorganizacao = 'fechar_dezembro' | 'fechar_mes_seguinte' | 'fechar_trimestre' | 'fechar_janela' | 'fechar_meses' | 'equilibrar_carga' | 'datas_uteis' | 'isolar_bloqueios';

export const OBJETIVOS_REORGANIZACAO: Array<{ id: ObjetivoReorganizacao; rotulo: string }> = [
  { id: 'fechar_dezembro', rotulo: 'Fechar janela atual' },
  { id: 'fechar_janela', rotulo: 'Fechar período escolhido' },
  { id: 'fechar_meses', rotulo: 'Fechar mais de um mês' },
  { id: 'fechar_trimestre', rotulo: 'Fechar trimestre' },
  { id: 'equilibrar_carga', rotulo: 'Equilibrar a carga' },
  { id: 'datas_uteis', rotulo: 'Datas úteis' },
  { id: 'isolar_bloqueios', rotulo: 'Isolar bloqueios' },
];

const NOMES_MES_ACAO = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function mesSeguinteIso(iso: string): string
{
  const ano = Number(iso.slice(0, 4)) || 2026;
  const mes = Number(iso.slice(5, 7)) || 1;
  const destino = new Date(Date.UTC(ano, mes, 1));
  return `${destino.getUTCFullYear()}-${String(destino.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function rotuloMesCurto(anoMes: string): string
{
  const ano = Number(anoMes.slice(0, 4)) || 2026;
  const mes = Number(anoMes.slice(5, 7)) || 1;
  return `${NOMES_MES_ACAO[mes - 1]}/${String(ano).slice(2)}`;
}

export function opcoesAcaoFechamento(dataReferencia: string): Array<{ id: ObjetivoReorganizacao; rotulo: string; faixa: string }>
{
  const atual = dataReferencia.slice(0, 7);
  const tri = trimestreCivil(`${atual}-01`);
  return [
    { id: 'fechar_dezembro', rotulo: 'Fechar janela atual', faixa: rotuloMesCurto(atual) },
    { id: 'fechar_janela', rotulo: 'Fechar período escolhido', faixa: '' },
    { id: 'fechar_meses', rotulo: 'Fechar mais de um mês', faixa: '' },
    { id: 'fechar_trimestre', rotulo: 'Fechar trimestre', faixa: `${rotuloMesCurto(tri.inicio.slice(0, 7))} a ${rotuloMesCurto(tri.fim.slice(0, 7))}` },
    { id: 'equilibrar_carga', rotulo: 'Equilibrar a carga', faixa: '' },
    { id: 'datas_uteis', rotulo: 'Datas úteis', faixa: '' },
    { id: 'isolar_bloqueios', rotulo: 'Isolar bloqueios', faixa: '' },
  ];
}

export interface LinhaPlanoReorganizacao
{
  codigo: string;
  titulo: string;
  antes: string;
  depois: string;
  motivo?: string;
}

export interface CargaAntesDepois
{
  nome: string;
  capacidadeHoras: number;
  horasAntes: number;
  horasDepois: number;
  usoAntesPct: number;
  usoDepoisPct: number;
}

export interface PlanoReorganizacao
{
  objetivo: ObjetivoReorganizacao | 'diretrizes';
  mutacoes: MutacaoItemRecomendada[];
  frentesAntes: number;
  frentesDepois: number;
  esperaAntesDias: number;
  esperaDepoisDias: number;
  linhas: LinhaPlanoReorganizacao[];
  mudamDeMes: number;
  ganhamData: number;
  trocamDono: number;
  vaoParaEspera: number;
  pausadas: number;
  chanceDezembroAntesPct: number;
  chanceDezembroDepoisPct: number;
  entregasDezembroAntes: number;
  entregasDezembroDepois: number;
  carga: CargaAntesDepois[];
}

type MudancasPlano = MutacaoItemRecomendada['mudancas'];
const rotuloDaOndaPlano = (periodo: PeriodoDossie, onda: OndaPlanoDossie) => periodo.janelas[onda].rotulo.replace(' (agora)', '');

const rotuloCurtoOnda = (periodo: PeriodoDossie, onda: ItemDossie['onda']): string => ({
  estabilizacao: 'Base',
  dezembro: periodo.curtoAtual,
  espera: 'Em espera',
  janeiro: periodo.depoisCurto,
  pausado_p2: 'Pausada',
})[onda];

function ehDiaUtilPlano(iso: string, parametros: ParametrosSimulacao): boolean
{
  return !descreverDiaNaoUtilBrRj(iso, calendarioDe(parametros));
}

export function trimestreCivil(iso: string): { inicio: string; fim: string; rotulo: string }
{
  const ano = Number(iso.slice(0, 4));
  const mes = Number(iso.slice(5, 7)) || 1;
  const quarto = Math.floor((mes - 1) / 3);
  const mesInicio = quarto * 3 + 1;
  const mesFim = mesInicio + 2;
  const ultimo = new Date(Date.UTC(ano, mesFim, 0)).getUTCDate();
  const p = (n: number) => String(n).padStart(2, '0');
  return {
    inicio: `${ano}-${p(mesInicio)}-01`,
    fim: `${ano}-${p(mesFim)}-${p(ultimo)}`,
    rotulo: `${quarto + 1}º trimestre de ${ano}`,
  };
}

export function periodoDosMeses(inicioMes: string, fimMes: string): { inicio: string; fim: string; rotulo: string }
{
  const valido = (mes: string) => /^\d{4}-\d{2}$/.test(mes);
  const a = valido(inicioMes) ? inicioMes : fimMes;
  const b = valido(fimMes) ? fimMes : a;
  const ini = a <= b ? a : b;
  const fim = a <= b ? b : a;
  const [ano, mes] = fim.split('-').map(Number);
  const ultimo = new Date(Date.UTC(ano!, mes!, 0)).getUTCDate();
  const p = (n: number) => String(n).padStart(2, '0');
  return {
    inicio: `${ini}-01`,
    fim: `${ano}-${p(mes!)}-${p(ultimo)}`,
    rotulo: `${ini.slice(5)}/${ini.slice(0, 4)} a ${fim.slice(5)}/${fim.slice(0, 4)}`,
  };
}

export function periodoLivre(inicioData: string, fimData: string): { inicio: string; fim: string; rotulo: string }
{
  const valido = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso);
  const a = valido(inicioData) ? inicioData : fimData;
  const b = valido(fimData) ? fimData : a;
  const ini = a <= b ? a : b;
  const fim = a <= b ? b : a;
  return {
    inicio: ini,
    fim,
    rotulo: ini === fim ? formatarDataBrDossie(ini) : `${formatarDataBrDossie(ini)} a ${formatarDataBrDossie(fim)}`,
  };
}

function proximoDiaUtilPlano(iso: string, parametros: ParametrosSimulacao): string
{
  let atual = iso;
  for (let i = 0; i < 60 && !ehDiaUtilPlano(atual, parametros); i++) atual = somarDiasIsoDossie(atual, 1);
  return atual;
}

function ultimoDiaUtilDoMes(fimDoMes: string, parametros: ParametrosSimulacao): string
{
  let atual = fimDoMes;
  for (let i = 0; i < 31 && !ehDiaUtilPlano(atual, parametros); i++) atual = somarDiasIsoDossie(atual, -1);
  return atual;
}

function diasUteisDoIntervalo(inicio: string, fim: string, parametros: ParametrosSimulacao): string[]
{
  const dias: string[] = [];
  let atual = inicio;
  for (let i = 0; i < 120 && atual <= fim; i++)
  {
    if (ehDiaUtilPlano(atual, parametros)) dias.push(atual);
    atual = somarDiasIsoDossie(atual, 1);
  }
  return dias;
}

function chavePessoa(nome: string): string
{
  return semAcento(nome).trim().toLowerCase().split(/\s+/)[0] || '__sem_dono';
}

// Encaixa cada item no primeiro intervalo de dias uteis em que o responsavel tem menos tarefas simultaneas que o limite
function agendarEmDiasUteis(opcoes: {
  alvos: Array<{ item: ItemDossie; inicioMinimo: string }>;
  todos: ItemDossie[];
  equipe: CapacidadePessoaDossie[];
  parametros: ParametrosSimulacao;
}): Map<string, { inicio: string; vencimento: string }>
{
  const { alvos, todos, equipe, parametros } = opcoes;
  const codigosAlvo = new Set(alvos.map((a) => a.item.codigo));
  const ocupacao = new Map<string, Map<string, number>>();
  const pessoasDe = (item: ItemDossie): string[] =>
    ehParaTodos(item.responsavel) ? equipe.map((p) => chavePessoa(p.nome)) : [chavePessoa(item.responsavel)];
  const ocupar = (pessoa: string, dias: string[]): void =>
  {
    const mapa = ocupacao.get(pessoa) ?? new Map<string, number>();
    for (const d of dias) mapa.set(d, (mapa.get(d) ?? 0) + 1);
    ocupacao.set(pessoa, mapa);
  };

  for (const item of todos)
  {
    if (codigosAlvo.has(item.codigo) || itemForaDaCargaAtiva(item) || item.onda === 'pausado_p2' || item.onda === 'espera') continue;
    const ini = item.inicio ?? item.vencimento;
    const fim = item.vencimento ?? item.inicio;
    if (!ini || !fim || fim < ini) continue;
    for (const pessoa of pessoasDe(item)) ocupar(pessoa, diasUteisDoIntervalo(ini, fim, parametros));
  }

  const limite = Math.max(1, parametros.limiteSimultaneasPorPessoa);
  const fracaoPlanejavel = Math.max(0.3, (100 - parametros.reservaSuportePct) / 100);
  const resultado = new Map<string, { inicio: string; vencimento: string }>();

  for (const { item, inicioMinimo } of alvos)
  {
    const pessoas = pessoasDe(item);
    const semDono = !item.responsavel.trim();
    const jornadas = equipe.filter((p) => cabeAoResponsavel(item.responsavel, p.nome)).map((p) => p.horasSemanais);
    const horasSemana = jornadas.length ? Math.min(...jornadas) : 40;
    const horasDiaPorTarefa = (horasSemana * fracaoPlanejavel) / 5 / limite;
    const horasProj = (item.horasNominais ?? 3.5) * parametros.fatorMargem;
    const duracao = Math.min(15, Math.max(1, Math.ceil(horasProj / horasDiaPorTarefa)));

    let inicio = proximoDiaUtilPlano(inicioMinimo, parametros);
    let dias: string[] = [];
    for (let tentativa = 0; tentativa < 90; tentativa++)
    {
      dias = [];
      let atual = inicio;
      for (let guarda = 0; dias.length < duracao && guarda < 120; guarda++)
      {
        if (ehDiaUtilPlano(atual, parametros)) dias.push(atual);
        atual = somarDiasIsoDossie(atual, 1);
      }
      if (semDono || dias.every((d) => pessoas.every((p) => (ocupacao.get(p)?.get(d) ?? 0) < limite))) break;
      inicio = proximoDiaUtilPlano(somarDiasIsoDossie(inicio, 1), parametros);
    }

    if (!semDono) for (const pessoa of pessoas) ocupar(pessoa, dias);
    resultado.set(item.codigo, { inicio: dias[0] ?? inicio, vencimento: dias[dias.length - 1] ?? inicio });
  }
  return resultado;
}

function ordemPrioridadeAgenda(item: ItemDossie): number
{
  let peso = item.onda === 'janeiro' ? 100 : 0;
  if (item.compromissoDezembro) peso -= 50;
  const prio = classificarPrioridade(item);
  if (prio === 'critica') peso -= 20;
  else if (prio === 'alta') peso -= 10;
  else if (prio === 'baixa') peso += 10;
  return peso;
}

function descreverPeriodo(inicio: string | undefined, vencimento: string | undefined): string
{
  if (!vencimento) return 'Sem data';
  const fim = formatarDataBrDossie(vencimento).slice(0, 5);
  if (!inicio || inicio === vencimento) return fim;
  return `${formatarDataBrDossie(inicio).slice(0, 5)} a ${fim}`;
}

export interface JanelaPlanejamentoInformada
{
  inicioMes?: string;
  fimMes?: string;
  inicioData?: string;
  fimData?: string;
}

export function planejarReorganizacao(
  dossie: Pick<DossieVivo, 'itens' | 'parametros' | 'equipe' | 'dataReferencia'>,
  objetivo: ObjetivoReorganizacao,
  janelaInformada?: JanelaPlanejamentoInformada,
): PlanoReorganizacao
{
  const parametros = dossie.parametros ?? PARAMETROS_SIMULACAO_PADRAO;
  const equipeBase = dossie.equipe?.length ? dossie.equipe : EQUIPE_PADRAO_DEV;
  const dataRef = dossie.dataReferencia || '2026-12-10';
  const amanha = somarDiasIsoDossie(dataRef, 1);
  const periodoPlano = periodoDoDossie({ dataReferencia: dataRef, parametros });
  const inicioJaneiro = proximoDiaUtilPlano(periodoPlano.inicioSeguinte, parametros);
  const fimDezembro = ultimoDiaUtilDoMes(periodoPlano.fimAtual, parametros);
  const itensAntes = Object.values(dossie.itens);
  const janelasPlano: Array<{ onda: OndaPlanoDossie; inicio: string; fim: string }> = [
    { onda: 'DEZ', inicio: dataRef, fim: periodoPlano.janelas.DEZ.fim },
    { onda: 'VIRADA', ...periodoPlano.janelas.VIRADA },
    { onda: 'MEIO_JAN', ...periodoPlano.janelas.MEIO_JAN },
    { onda: 'Q1', ...periodoPlano.janelas.Q1 },
  ];
  const ondaDoItem = (item: ItemDossie): OndaPlanoDossie =>
  {
    if (item.ondaPlanejada) return item.ondaPlanejada;
    if (item.onda === 'dezembro' || item.onda === 'estabilizacao') return 'DEZ';
    const data = item.inicio ?? item.vencimento;
    if (!data || data <= janelasPlano[1]!.fim) return 'VIRADA';
    if (data <= janelasPlano[2]!.fim) return 'MEIO_JAN';
    return 'Q1';
  };

  const mudancas = new Map<string, MudancasPlano>();
  const mudar = (codigo: string, parcial: MudancasPlano): void =>
  {
    mudancas.set(codigo, { ...mudancas.get(codigo), ...parcial });
  };
  const estadoAtual = (): ItemDossie[] =>
    itensAntes.map((i) => (mudancas.has(i.codigo) ? recalcularItemDossie({ ...i, ...mudancas.get(i.codigo) }, parametros, dataRef) : i));

  const simularDezembro = (itens: ItemDossie[]): AnaliseMesAgente => simularMes({
    mesReferencia: periodoPlano.mesAtual,
    aPartirDeIso: amanha,
    itensDoMes: itens.filter((i) => !itemForaDaCargaAtiva(i) && (i.onda === 'dezembro' || i.onda === 'estabilizacao')),
    dataReferencia: dataRef,
    parametros,
    equipe: equipeBase,
    semente: 20261211,
    ehDezembro: periodoPlano.viraAno,
  });

  const dezembroAntes = simularDezembro(itensAntes);
  const cargaAntes = calcularCargaEquipe(itensAntes, equipeBase, parametros, dataRef);

  const fecharMesDaBase = objetivo === 'fechar_dezembro' && dataRef.slice(5, 7) !== '12';
  if (objetivo === 'fechar_dezembro' && !fecharMesDaBase)
  {
    const candidatas = selecionarCandidatasParaJaneiro(
      itensAntes.filter((i) => !itemForaDaCargaAtiva(i) && i.onda === 'dezembro' && !i.compromissoDezembro && !i.bloqueioExterno),
      dezembroAntes.excessoEntregas,
      periodoPlano,
    );
    for (const c of candidatas)
    {
      mudar(c.codigo, { onda: 'janeiro', ondaPlanejada: 'VIRADA', motivoAlocacao: 'Movido por teto P85', notaDecisao: 'Movida para a próxima janela para manter o mês atual no limite seguro.' });
    }

    const alvos: Array<{ item: ItemDossie; inicioMinimo: string }> = [];
    for (const c of candidatas)
    {
      if (!c.vencimento || c.vencimento <= fimDezembro) alvos.push({ item: { ...c, onda: 'janeiro' }, inicioMinimo: inicioJaneiro });
    }
    for (const i of itensAntes)
    {
      if (mudancas.has(i.codigo) || itemForaDaCargaAtiva(i) || i.onda === 'pausado_p2' || !i.anomaliaData) continue;
      const fimValido = Boolean(i.vencimento && ehDiaUtilPlano(i.vencimento, parametros) && (!i.inicio || i.inicio <= i.vencimento));
      if (fimValido && i.inicio && !ehDiaUtilPlano(i.inicio, parametros))
      {
        mudar(i.codigo, { inicio: proximoDiaUtilPlano(i.inicio, parametros), notaDecisao: 'Início ajustado para o próximo dia útil.' });
        continue;
      }
      if (fimValido) continue;
      const base = i.inicio && i.inicio > amanha ? i.inicio : amanha;
      alvos.push({ item: i, inicioMinimo: i.onda === 'janeiro' && base < inicioJaneiro ? inicioJaneiro : base });
    }
    const agenda = agendarEmDiasUteis({ alvos, todos: itensAntes, equipe: equipeBase, parametros });
    for (const [codigo, datas] of agenda)
    {
      mudar(codigo, mudancas.has(codigo) ? datas : { ...datas, notaDecisao: 'Datas ajustadas para dias úteis válidos.' });
    }
  }
  else if (objetivo === 'equilibrar_carga')
  {
    const sobrecarregados = cargaAntes.filter((p) => p.horasProjetadasAtivas > p.capacidadeSaudavelHoras);
    for (const i of itensAntes)
    {
      if (itemForaDaCargaAtiva(i) || !ehFuturaEmAndamento(i) || !sobrecarregados.some((p) => mesmoResponsavelDossie(i.responsavel, p.nome))) continue;
      mudar(i.codigo, { onda: 'pausado_p2', notaDecisao: `Pausada no plano até concluir as prioridades de ${periodoPlano.atual}.` });
    }

    const movidos = new Set<string>();
    for (let rodada = 0; rodada < 12; rodada++)
    {
      const carga = calcularCargaEquipe(estadoAtual(), equipeBase, parametros, dataRef);
      const origem = carga
        .filter((p) => p.horasProjetadasAtivas > p.capacidadeSaudavelHoras)
        .sort((a, b) => b.percentualUso - a.percentualUso)[0];
      if (!origem) break;
      const destinos = carga.filter((p) => p.id !== origem.id).sort((a, b) => a.percentualUso - b.percentualUso);
      const candidatos = estadoAtual()
        .filter((i) =>
          !itemForaDaCargaAtiva(i)
          && (i.onda === 'dezembro' || i.onda === 'estabilizacao')
          && !i.bloqueioExterno
          && !movidos.has(i.codigo)
          && mesmoResponsavelDossie(i.responsavel, origem.nome))
        .sort((a, b) => Number(Boolean(a.compromissoDezembro)) - Number(Boolean(b.compromissoDezembro))
          || (a.horasNominais ?? 0) - (b.horasNominais ?? 0));

      let transferiu = false;
      for (const c of candidatos)
      {
        const horas = (c.horasNominais ?? 0) * parametros.fatorMargem;
        // Aceita ate 10% acima do limite no destino, desde que ele termine menos carregado que a origem
        const destino = destinos.find((d) =>
          d.horasProjetadasAtivas + horas <= d.capacidadeSaudavelHoras * 1.1
          && (d.horasProjetadasAtivas + horas) / d.capacidadeSaudavelHoras < (origem.horasProjetadasAtivas - horas) / origem.capacidadeSaudavelHoras);
        if (!destino) continue;
        movidos.add(c.codigo);
        mudar(c.codigo, {
          responsavel: destino.nome,
          notaDecisao: `Passada de ${origem.nome.split(' ')[0]} para ${destino.nome.split(' ')[0]} para tirar sobrecarga.`,
        });
        transferiu = true;
        break;
      }
      if (!transferiu) break;
    }

    for (const i of itensAntes.filter((x) => !itemForaDaCargaAtiva(x) && x.semResponsavel && (x.onda === 'dezembro' || x.onda === 'estabilizacao')))
    {
      const horas = (i.horasNominais ?? 0) * parametros.fatorMargem;
      const destino = calcularCargaEquipe(estadoAtual(), equipeBase, parametros, dataRef)
        .filter((p) => p.horasProjetadasAtivas + horas <= p.capacidadeSaudavelHoras)
        .sort((a, b) => a.percentualUso - b.percentualUso)[0];
      if (destino) mudar(i.codigo, { responsavel: destino.nome, notaDecisao: `Atribuída a ${destino.nome.split(' ')[0]}, que tem mais folga.` });
    }
  }
  else if (fecharMesDaBase || objetivo === 'fechar_trimestre' || objetivo === 'fechar_janela' || objetivo === 'fechar_meses' || objetivo === 'fechar_mes_seguinte')
  {
    const seguinte = mesSeguinteIso(dataRef);
    const mesBase = dataRef.slice(0, 7);
    const usaDatasLivres = objetivo === 'fechar_janela' && Boolean(janelaInformada?.inicioData || janelaInformada?.fimData);
    const periodo = objetivo === 'fechar_trimestre'
      ? trimestreCivil(dataRef)
      : fecharMesDaBase
        ? periodoDosMeses(mesBase, mesBase)
        : objetivo === 'fechar_mes_seguinte'
          ? periodoDosMeses(seguinte, seguinte)
          : usaDatasLivres
            ? periodoLivre(janelaInformada?.inicioData ?? dataRef, janelaInformada?.fimData ?? janelaInformada?.inicioData ?? dataRef)
            : periodoDosMeses(janelaInformada?.inicioMes ?? mesBase, janelaInformada?.fimMes ?? mesBase);
    const naJanela = itensAntes.filter((item) =>
    {
      if (itemForaDaCargaAtiva(item) || item.onda === 'pausado_p2' || item.onda === 'espera' || item.compromissoDezembro) return false;
      const data = item.vencimento ?? item.inicio;
      if (data) return data >= periodo.inicio && data <= periodo.fim;
      return (item.onda === 'dezembro' || item.onda === 'estabilizacao') && dataRef >= periodo.inicio && dataRef <= periodo.fim;
    });
    const inicioEfetivo = periodo.inicio > dataRef ? periodo.inicio : dataRef;
    const dias = inicioEfetivo > periodo.fim ? 0 : contarDiasUteisDossie(inicioEfetivo, periodo.fim, { ...calendarioDe(parametros), considerarRecesso: true });
    const capacidade = equipeBase.reduce((soma, pessoa) => soma + (pessoa.horasSemanais * dias) / 5 * (1 - parametros.reservaSuportePct / 100), 0);
    const ordenados = [...naJanela].sort((a, b) => ordemPrioridadeAgenda(a) - ordemPrioridadeAgenda(b) || a.codigo.localeCompare(b.codigo));
    let usadas = 0;
    const saida = proximoDiaUtilPlano(somarDiasIsoDossie(periodo.fim, 1), parametros);
    for (const item of ordenados)
    {
      const horas = (item.horasNominais ?? 0) * parametros.fatorMargem;
      if (usadas + horas <= capacidade + 0.05)
      {
        usadas += horas;
        continue;
      }
      const ondaSaida: OndaPlanoDossie = saida <= janelasPlano[1]!.fim ? 'VIRADA' : saida <= janelasPlano[2]!.fim ? 'MEIO_JAN' : 'Q1';
      mudar(item.codigo, {
        onda: 'janeiro',
        inicio: saida,
        ondaPlanejada: ondaSaida,
        motivoAlocacao: 'Movido por teto P85',
        notaDecisao: `Saiu de ${periodo.rotulo} para caber na carga da equipe.`,
      });
    }
  }
  else if (objetivo === 'datas_uteis')
  {
    const alvos = itensAntes
      .filter((i) => !itemForaDaCargaAtiva(i) && !i.vencimento && i.onda !== 'pausado_p2' && i.onda !== 'espera')
      .sort((a, b) => ordemPrioridadeAgenda(a) - ordemPrioridadeAgenda(b) || a.codigo.localeCompare(b.codigo))
      .map((item) =>
      {
        const minimo = item.onda === 'janeiro' ? inicioJaneiro : amanha;
        return { item, inicioMinimo: item.inicio && item.inicio > minimo ? item.inicio : minimo };
      });
    const agenda = agendarEmDiasUteis({ alvos, todos: itensAntes, equipe: equipeBase, parametros });
    for (const { item } of alvos)
    {
      const datas = agenda.get(item.codigo);
      if (!datas) continue;
      const passaParaJaneiro = item.onda === 'dezembro' && !item.compromissoDezembro && datas.vencimento > fimDezembro;
      mudar(item.codigo, {
        ...datas,
        ...(passaParaJaneiro ? { onda: 'janeiro' as const } : {}),
        notaDecisao: `Agendada em dias úteis de ${formatarDataBrDossie(datas.inicio)} a ${formatarDataBrDossie(datas.vencimento)}.`,
      });
    }
  }
  else
  {
    for (const i of itensAntes)
    {
      if (itemForaDaCargaAtiva(i) || !i.bloqueioExterno || i.onda === 'espera') continue;
      mudar(i.codigo, { onda: 'espera', notaDecisao: `Em espera até destravar: ${i.bloqueioExterno}.` });
    }
  }

  const agendarNaJanela = (item: ItemDossie, janela: { onda: OndaPlanoDossie; inicio: string }) =>
    agendarEmDiasUteis({
      alvos: [{ item: { ...item, onda: 'janeiro' }, inicioMinimo: janela.inicio }],
      todos: estadoAtual(),
      equipe: equipeBase,
      parametros,
    }).get(item.codigo);

  // As restrições de capacidade e teto pertencem às ações que reorganizam o plano.
  // Agendamento e isolamento mantêm o escopo específico de cada ação.
  if (objetivo === 'fechar_dezembro' || objetivo === 'equilibrar_carga' || objetivo === 'fechar_trimestre' || objetivo === 'fechar_janela' || objetivo === 'fechar_meses' || objetivo === 'fechar_mes_seguinte')
  {
  // Restrição dura: capacidade individual semanal até 100%.
  const movimentadosPorCapacidade = new Set<string>();
  for (let rodada = 0; rodada < itensAntes.length; rodada++)
  {
    const carga = calcularCargaEquipe(estadoAtual(), equipeBase, parametros, dataRef);
    const origem = carga.filter((p) => p.horasProjetadasAtivas > p.capacidadeSaudavelHoras)
      .sort((a, b) => b.percentualUso - a.percentualUso)[0];
    if (!origem) break;
    const candidato = estadoAtual().filter((i) =>
      !itemForaDaCargaAtiva(i) && i.onda !== 'pausado_p2' && i.onda !== 'espera' && !i.compromissoDezembro && !i.bloqueioExterno
      && !movimentadosPorCapacidade.has(i.codigo) && mesmoResponsavelDossie(i.responsavel, origem.nome))
      .sort((a, b) => (a.horasNominais ?? 0) - (b.horasNominais ?? 0))[0];
    if (!candidato) break;
    const horas = (candidato.horasNominais ?? 0) * parametros.fatorMargem;
    const destino = carga.filter((p) => p.id !== origem.id && p.horasProjetadasAtivas + horas <= p.capacidadeSaudavelHoras)
      .sort((a, b) => a.percentualUso - b.percentualUso)[0];
    movimentadosPorCapacidade.add(candidato.codigo);
    if (destino)
    {
      mudar(candidato.codigo, { responsavel: destino.nome, motivoAlocacao: 'Capacidade livre', notaDecisao: `Redistribuída para ${destino.nome.split(' ')[0]} dentro da capacidade semanal.` });
      continue;
    }
    const idxAtual = janelasPlano.findIndex((j) => j.onda === ondaDoItem(candidato));
    if (idxAtual < 0 || idxAtual >= janelasPlano.length - 1) break;
    const proxima = janelasPlano[idxAtual + 1]!;
    const datas = agendarNaJanela(candidato, proxima);
    mudar(candidato.codigo, {
      onda: 'janeiro', ondaPlanejada: proxima.onda,
      ...(datas ? { inicio: datas.inicio, vencimento: datas.vencimento } : { inicio: proxima.inicio }),
      motivoAlocacao: 'Movido por teto P85',
      notaDecisao: 'Movida para a próxima janela para respeitar a capacidade semanal.',
    });
  }

  // Teto P50/P85 em cascata. Excesso da virada avança ao meio de janeiro, sem saltar a janela livre.
  for (let idx = 0; idx < janelasPlano.length - 1; idx++)
  {
    const janela = janelasPlano[idx]!;
    const dias = contarDiasUteisDossie(janela.inicio, janela.fim, { ...calendarioDe(parametros), considerarRecesso: true });
    const teto = limiteSeguroNaJanela(dias, parametros, equipeBase, janela.onda === 'DEZ' && periodoPlano.viraAno, 20261211 + idx);
    const ocupantes = estadoAtual().filter((i) => !itemForaDaCargaAtiva(i) && i.onda !== 'pausado_p2' && ondaDoItem(i) === janela.onda)
      .sort((a, b) => PESO_PRIORIDADE[classificarPrioridade(b)] - PESO_PRIORIDADE[classificarPrioridade(a)] || (b.horasNominais ?? 0) - (a.horasNominais ?? 0));
    while (ocupantes.length > teto)
    {
      const movel = [...ocupantes].reverse().find((i) => !i.compromissoDezembro && !i.bloqueioExterno);
      if (!movel) break;
      const proxima = janelasPlano[idx + 1]!;
      const datas = agendarNaJanela(movel, proxima);
      mudar(movel.codigo, {
        onda: 'janeiro', ondaPlanejada: proxima.onda, motivoAlocacao: 'Movido por teto P85',
        ...(datas ? { inicio: datas.inicio, vencimento: datas.vencimento } : { inicio: proxima.inicio }),
        notaDecisao: `Movida para ${rotuloDaOndaPlano(periodoPlano, proxima.onda)} pelo teto P${parametros.metaConfiancaPct ?? 85} da janela.`,
      });
      ocupantes.splice(ocupantes.findIndex((i) => i.codigo === movel.codigo), 1);
    }
  }
  }

  return montarPreviaReorganizacao(dossie, objetivo, mudancas);
}

export function agendarEmJaneiroDossie(
  dossie: Pick<DossieVivo, 'itens' | 'parametros' | 'equipe' | 'dataReferencia'>,
  itens: ItemDossie[],
): Map<string, { inicio: string; vencimento: string }>
{
  const parametros = dossie.parametros ?? PARAMETROS_SIMULACAO_PADRAO;
  const dataRef = dossie.dataReferencia || '2026-12-10';
  const inicioJaneiro = proximoDiaUtilPlano(periodoDoDossie({ dataReferencia: dataRef, parametros }).inicioSeguinte, parametros);
  return agendarEmDiasUteis({
    alvos: itens.map((item) => ({ item: { ...item, onda: 'janeiro' }, inicioMinimo: inicioJaneiro })),
    todos: Object.values(dossie.itens),
    equipe: dossie.equipe?.length ? dossie.equipe : EQUIPE_PADRAO_DEV,
    parametros,
  });
}

// Compara o estado atual com o estado apos as mudancas: chance de dezembro, carga por pessoa, fila e lista Antes -> Depois
export function montarPreviaReorganizacao(
  dossie: Pick<DossieVivo, 'itens' | 'parametros' | 'equipe' | 'dataReferencia'>,
  objetivo: ObjetivoReorganizacao | 'diretrizes',
  mudancas: Map<string, MudancasItemDossie>,
  motivos?: Map<string, string>,
): PlanoReorganizacao
{
  const parametros = dossie.parametros ?? PARAMETROS_SIMULACAO_PADRAO;
  const equipeBase = dossie.equipe?.length ? dossie.equipe : EQUIPE_PADRAO_DEV;
  const dataRef = dossie.dataReferencia || '2026-12-10';
  const periodo = periodoDoDossie({ dataReferencia: dataRef, parametros });
  const itensAntes = Object.values(dossie.itens);
  const simularDezembro = (itens: ItemDossie[]): AnaliseMesAgente => simularMes({
    mesReferencia: periodo.mesAtual,
    aPartirDeIso: somarDiasIsoDossie(dataRef, 1),
    itensDoMes: itens.filter((i) => !itemForaDaCargaAtiva(i) && (i.onda === 'dezembro' || i.onda === 'estabilizacao')),
    dataReferencia: dataRef,
    parametros,
    equipe: equipeBase,
    semente: 20261211,
    ehDezembro: periodo.viraAno,
  });

  const itensDepois = itensAntes.map((i) =>
    (mudancas.has(i.codigo) ? recalcularItemDossie({ ...i, ...mudancas.get(i.codigo) }, parametros, dataRef) : i));
  const dezembroAntes = simularDezembro(itensAntes);
  const dezembroDepois = simularDezembro(itensDepois);
  const cargaAntes = calcularCargaEquipe(itensAntes, equipeBase, parametros, dataRef);
  const cargaDepois = calcularCargaEquipe(itensDepois, equipeBase, parametros, dataRef);
  const filaAntes = calcularAnaliseFila(itensAntes, equipeBase, parametros);
  const filaDepois = calcularAnaliseFila(itensDepois, equipeBase, parametros);
  const porCodigoDepois = new Map(itensDepois.map((i) => [i.codigo, i]));

  const linhas: LinhaPlanoReorganizacao[] = [];
  let mudamDeMes = 0;
  let ganhamData = 0;
  let trocamDono = 0;
  let vaoParaEspera = 0;
  let pausadas = 0;

  for (const antes of itensAntes)
  {
    if (!mudancas.has(antes.codigo)) continue;
    const depois = porCodigoDepois.get(antes.codigo)!;
    const partesAntes: string[] = [];
    const partesDepois: string[] = [];

    if (antes.onda !== depois.onda)
    {
      partesAntes.push(rotuloCurtoOnda(periodo, antes.onda));
      partesDepois.push(rotuloCurtoOnda(periodo, depois.onda));
      if (depois.onda === 'espera') vaoParaEspera += 1;
      else if (depois.onda === 'pausado_p2') pausadas += 1;
      else mudamDeMes += 1;
    }
    if (antes.ondaPlanejada !== depois.ondaPlanejada && depois.ondaPlanejada)
    {
      partesAntes.push(antes.ondaPlanejada ? rotuloDaOndaPlano(periodo, antes.ondaPlanejada) : 'Alocação atual');
      partesDepois.push(rotuloDaOndaPlano(periodo, depois.ondaPlanejada));
    }
    if (antes.motivoAlocacao !== depois.motivoAlocacao && depois.motivoAlocacao)
    {
      partesAntes.push(antes.motivoAlocacao ?? 'Sem motivo registrado');
      partesDepois.push(depois.motivoAlocacao);
    }
    else if (mudancas.get(antes.codigo)?.onda === 'pausado_p2')
    {
      partesAntes.push('Em andamento');
      partesDepois.push('Pausada');
      pausadas += 1;
    }
    if (antes.responsavel !== depois.responsavel && !mesmoResponsavelDossie(antes.responsavel, depois.responsavel))
    {
      partesAntes.push(antes.responsavel ? antes.responsavel.split(' ')[0]! : 'Sem dono');
      partesDepois.push(depois.responsavel.split(' ')[0] || 'Sem dono');
      trocamDono += 1;
    }
    if (antes.inicio !== depois.inicio || antes.vencimento !== depois.vencimento)
    {
      partesAntes.push(descreverPeriodo(antes.inicio, antes.vencimento));
      partesDepois.push(descreverPeriodo(depois.inicio, depois.vencimento));
      if (!antes.vencimento) ganhamData += 1;
    }
    if (antes.nivelEntregaManual !== depois.nivelEntregaManual && depois.nivelEntregaManual)
    {
      partesAntes.push(ROTULOS_NIVEL_ENTREGA[classificarNivelEntrega(antes)]);
      partesDepois.push(ROTULOS_NIVEL_ENTREGA[depois.nivelEntregaManual]);
    }
    if (!partesDepois.length) continue;

    const motivo = motivos?.get(antes.codigo);
    linhas.push({
      codigo: antes.codigo,
      titulo: limpar(antes.titulo),
      antes: limpar(partesAntes.join(' · ')),
      depois: limpar(partesDepois.join(' · ')),
      ...(motivo ? { motivo: limpar(motivo) } : {}),
    });
  }

  const codigosComLinha = new Set(linhas.map((l) => l.codigo));
  const mutacoes: MutacaoItemRecomendada[] = [...mudancas]
    .filter(([codigo]) => codigosComLinha.has(codigo))
    .map(([codigo, m]) => ({ codigo, mudancas: m }));

  return {
    objetivo,
    mutacoes,
    linhas,
    mudamDeMes,
    ganhamData,
    trocamDono,
    vaoParaEspera,
    pausadas,
    chanceDezembroAntesPct: dezembroAntes.chanceCumprimentoPct,
    chanceDezembroDepoisPct: dezembroDepois.chanceCumprimentoPct,
    entregasDezembroAntes: dezembroAntes.entregasPlanejadas,
    entregasDezembroDepois: dezembroDepois.entregasPlanejadas,
    frentesAntes: filaAntes.tarefasSimultaneasAtual,
    frentesDepois: filaDepois.tarefasSimultaneasAtual,
    esperaAntesDias: filaAntes.tempoMedioAtualDias,
    esperaDepoisDias: filaDepois.tempoMedioAtualDias,
    carga: cargaAntes.map((p) =>
    {
      const d = cargaDepois.find((x) => x.id === p.id) ?? p;
      return {
        nome: p.nome,
        capacidadeHoras: p.capacidadeSaudavelHoras,
        horasAntes: p.horasProjetadasAtivas,
        horasDepois: d.horasProjetadasAtivas,
        usoAntesPct: p.percentualUso,
        usoDepoisPct: d.percentualUso,
      };
    }),
  };
}

const RE_ESTRUTURAL = /refator|arquitet|integra|\bapi\b|automat|migra|planejar|estrutur|assinatura digital|webhook|sincroniz|modulo com|dashboard/;

export function classificarPrioridade(item: ItemDossie): NivelPrioridade
{
  if (item.prioridadeManual) return item.prioridadeManual;
  const p = semAcento(item.prioridadeOriginal).toLowerCase();
  if (item.compromissoDezembro || /critic|urgent/.test(p)) return 'critica';
  if (/baixa|prioridade\s*3/.test(p)) return 'baixa';
  if (/normal|media|prioridade\s*2/.test(p)) return 'normal';
  return 'alta';
}

export const PESO_PRIORIDADE: Record<NivelPrioridade, number> = { critica: 3, alta: 2, normal: 1, baixa: 0 };

export function classificarComplexidade(item: ItemDossie): NivelComplexidade
{
  if (item.complexidadeManual) return item.complexidadeManual;
  const horas = item.horasNominais ?? 3.5;
  let pontos = horas >= 6 ? 2 : horas >= 3 ? 1 : 0;
  if (RE_ESTRUTURAL.test(semAcento(`${item.titulo} ${item.modulo}`).toLowerCase())) pontos += 1;
  if (item.bloqueioExterno) pontos += 1;
  if (pontos >= 2) return 'alta';
  return pontos === 1 ? 'media' : 'baixa';
}

export function classificarNivelEntrega(item: ItemDossie): NivelEntrega
{
  if (item.nivelEntregaManual) return item.nivelEntregaManual;
  if (classificarPrioridade(item) === 'critica') return 'compromisso_critica';
  if (RE_ESTRUTURAL.test(semAcento(item.titulo).toLowerCase()) || classificarComplexidade(item) === 'alta') return 'evolucao_estrutural';
  return 'ajuste_suporte';
}

export interface DiretrizPessoa
{
  nome: string;
  horasProjetadas: number;
  capacidadeHoras: number;
  percentualUso: number;
  rotuloStatus: CargaPessoaAgente['rotuloStatus'];
  totalEntregas: number;
  porNivel: Record<NivelEntrega, number>;
  porComplexidade: Record<NivelComplexidade, number>;
  diretriz: string;
}

export function gerarDiretrizesPorPessoa(
  dossie: Pick<DossieVivo, 'itens' | 'parametros' | 'equipe' | 'dataReferencia'>,
): DiretrizPessoa[]
{
  const parametros = dossie.parametros ?? PARAMETROS_SIMULACAO_PADRAO;
  const equipeBase = dossie.equipe?.length ? dossie.equipe : EQUIPE_PADRAO_DEV;
  const periodo = periodoDoDossie(dossie);
  const itens = Object.values(dossie.itens).filter((item) => !itemForaDaCargaAtiva(item));
  const carga = calcularCargaEquipe(itens, equipeBase, parametros, dossie.dataReferencia);

  return carga.map((pessoa) =>
  {
    const daPessoa = itens.filter((i) =>
      cabeAoResponsavel(i.responsavel, pessoa.nome)
      && (i.onda === 'dezembro' || i.onda === 'estabilizacao' || i.onda === 'janeiro'));
    const porNivel: Record<NivelEntrega, number> = { compromisso_critica: 0, evolucao_estrutural: 0, ajuste_suporte: 0 };
    const porComplexidade: Record<NivelComplexidade, number> = { alta: 0, media: 0, baixa: 0 };
    for (const i of daPessoa)
    {
      porNivel[classificarNivelEntrega(i)] += 1;
      porComplexidade[classificarComplexidade(i)] += 1;
    }

    const codigos = (lista: ItemDossie[]): string => lista.slice(0, 4).map((i) => i.codigo).join(', ');
    const criticasDez = daPessoa.filter((i) => i.onda !== 'janeiro' && classificarNivelEntrega(i) === 'compromisso_critica');
    const estruturais = daPessoa.filter((i) => classificarNivelEntrega(i) === 'evolucao_estrutural');
    const futuras = itens.filter((i) => ehFuturaEmAndamento(i) && cabeAoResponsavel(i.responsavel, pessoa.nome));
    const frases: string[] = [];

    if (futuras.length)
    {
      frases.push(`Estancar ${futuras.length} ${futuras.length === 1 ? 'item futuro aberto' : 'itens futuros abertos'} (${codigos(futuras)}) até fechar ${periodo.atual}.`);
    }
    if (pessoa.status === 'sobrecarregado')
    {
      frases.push(criticasDez.length
        ? `Foco exclusivo nas entregas críticas e compromissos (${codigos(criticasDez)}); repassar ajustes simples para quem tem folga.`
        : `Carga acima do teto: repassar ou adiar itens sem compromisso até voltar a ${fmtNumero(pessoa.capacidadeSaudavelHoras)}h ${pessoa.semanas > 1 ? 'no mês' : 'por semana'}.`);
    }
    else if (pessoa.status === 'com_espaco')
    {
      frases.push('Absorver escopos fechados de complexidade baixa e média, com validação ponta a ponta antes de entregar.');
    }
    else if (criticasDez.length)
    {
      frases.push(`Manter o ritmo nas entregas críticas (${codigos(criticasDez)}) sem abrir novas frentes.`);
    }
    if (estruturais.length && pessoa.status !== 'sobrecarregado')
    {
      frases.push(`Conduzir as evoluções estruturais (${codigos(estruturais)}) com revisão técnica antes de liberar.`);
    }
    if (!frases.length) frases.push('Seguir o cronograma atual; não há desvio de carga nem de foco.');

    return {
      nome: pessoa.nome,
      horasProjetadas: pessoa.horasProjetadasAtivas,
      capacidadeHoras: pessoa.capacidadeSaudavelHoras,
      percentualUso: pessoa.percentualUso,
      rotuloStatus: pessoa.rotuloStatus,
      totalEntregas: daPessoa.length,
      porNivel,
      porComplexidade,
      diretriz: limpar(frases.join(' ')),
    };
  });
}

export interface ExplicacaoMetodologia
{
  titulo: string;
  formula: string;
  conta: string;
  porque: string;
}

export function explicarMetodologia(parecer: ParecerAgente, parametros: ParametrosSimulacao): ExplicacaoMetodologia[]
{
  const { fila, dezembro } = parecer;
  const ritmoDia = fila.tempoMedioAtualDias > 0 ? fila.tarefasSimultaneasAtual / fila.tempoMedioAtualDias : 0;
  const reserva = parametros.reservaSuportePct;
  const mes = nomeDoMes(dezembro.mesReferencia);

  return [
    {
      titulo: 'Lei de Little: por que menos frentes abertas entregam antes',
      formula: 'Tempo médio de espera = Frentes abertas / Ritmo diário de entregas',
      conta: limpar(
        `Hoje: ${fila.tarefasSimultaneasAtual} frentes / ${fmtNumero(Math.round(ritmoDia * 100) / 100)} entregas por dia útil = ${fmtNumero(fila.tempoMedioAtualDias)} dias úteis. `
        + `Meta de ${parametros.limiteSimultaneasPorPessoa} tarefas por pessoa: ${fila.tarefasSimultaneasRecomendado} frentes / ${fmtNumero(Math.round(ritmoDia * 100) / 100)} = ${fmtNumero(fila.tempoMedioFocadoDias)} dias úteis.`,
      ),
      porque: limpar(
        'A equipe conclui mais ou menos o mesmo número de entregas por dia, tenha ela 6 ou 12 frentes abertas. '
        + 'Abrir frentes a mais não aumenta esse ritmo: só alonga a fila, e cada entrega, inclusive as críticas, passa mais dias esperando. '
        + 'Por isso cortar escopo e limitar o trabalho em paralelo reduz o prazo de todas as entregas de uma vez.',
      ),
    },
    {
      titulo: 'Probabilidade de entrega: por que o teto seguro usa 85% de confiança',
      formula: 'Chance = simulações em que todo o escopo cabe / total de simulações',
      conta: limpar(
        `${mes[0]!.toUpperCase()}${mes.slice(1)} tem ${dezembro.diasUteis} dias úteis reais (já sem recesso e feriados) e ${reserva}% da capacidade reservada para suporte e imprevistos. `
        + `Em 10.000 cenários sorteados a partir do ritmo semanal histórico, a equipe entrega pelo menos ${dezembro.limiteSeguroEntregas} itens em 85% deles; na metade dos cenários chega a ${dezembro.entregasMediana}. `
        + `Com ${dezembro.entregasPlanejadas} entregas planejadas, a chance de cumprir tudo é ${dezembro.chanceCumprimentoPct}%.`,
      ),
      porque: limpar(
        `Planejar pela média (${dezembro.entregasMediana} itens) significa falhar em uma de cada duas vezes. `
        + `O teto de 85% (${dezembro.limiteSeguroEntregas} itens) só é ultrapassado em cenários raros, então o que for prometido à diretoria dentro dele tende a ser cumprido. `
        + 'Cada item acima do teto derruba a chance de cumprir o mês inteiro, não só a do item extra.',
      ),
    },
  ];
}

export function calcularCargaComMudancas(
  dossie: Pick<DossieVivo, 'itens' | 'parametros' | 'equipe' | 'dataReferencia'>,
  mudancas: Map<string, MudancasItemDossie>,
): CargaPessoaAgente[]
{
  const parametros = dossie.parametros ?? PARAMETROS_SIMULACAO_PADRAO;
  const dataRef = dossie.dataReferencia || '2026-12-10';
  const itens = Object.values(dossie.itens).map((i) =>
    (mudancas.has(i.codigo) ? recalcularItemDossie({ ...i, ...mudancas.get(i.codigo) }, parametros, dataRef) : i));
  return calcularCargaEquipe(itens, dossie.equipe?.length ? dossie.equipe : EQUIPE_PADRAO_DEV, parametros, dataRef);
}

export function legendaReguaCarga(parametros: ParametrosSimulacao): Array<{ tipo: 'dez' | 'estouro' | 'p2' | 'traco'; rotulo: string; texto: string }>
{
  const reserva = parametros.reservaSuportePct;
  return [
    { tipo: 'dez', rotulo: 'Verde (Mês atual)', texto: 'Trabalho dentro do limite saudável semanal da pessoa.' },
    { tipo: 'estouro', rotulo: 'Vermelho (Estouro)', texto: 'Horas que passam da linha de corte e aumentam o risco de atraso.' },
    { tipo: 'p2', rotulo: 'Âmbar (Desvio futuro ou espera)', texto: 'Itens de meses futuros ou bloqueados que não deveriam consumir a semana atual.' },
    {
      tipo: 'traco',
      rotulo: 'Linha tracejada (Corte saudável)',
      texto: `Limite de ${100 - reserva}% da jornada semanal; ${reserva}% ficam reservados para suporte, urgências e imprevistos.`,
    },
  ];
}
