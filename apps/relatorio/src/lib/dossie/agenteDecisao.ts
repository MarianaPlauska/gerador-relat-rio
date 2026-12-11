import { semAcento } from '@supervisao/core';
import { simularMonteCarlo } from '../fluxo/monteCarlo.ts';
import { higienizarTextoPdf } from '../pdfHigiene.ts';
import {
  calcularDiasUteisJanelaMes,
  descreverDiaNaoUtilBrRj,
  formatarDataBrDossie,
  recalcularItemDossie,
  somarDiasIsoDossie,
} from './parserAvantExpandido.ts';
import {
  EQUIPE_PADRAO_DEV,
  PARAMETROS_SIMULACAO_PADRAO,
  type CapacidadePessoaDossie,
  type DossieVivo,
  type ItemDossie,
  type ParametrosSimulacao,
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
  mudancas: Partial<Pick<ItemDossie, 'onda' | 'inicio' | 'vencimento' | 'responsavel' | 'horasNominais' | 'notaDecisao'>>;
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

  const limiteSeguroEntregas = sim.p85;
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

function calcularCargaEquipe(
  itens: ItemDossie[],
  equipe: CapacidadePessoaDossie[],
  parametros: ParametrosSimulacao,
): CargaPessoaAgente[]
{
  const fracaoPlanejavel = Math.max(0.3, (100 - parametros.reservaSuportePct) / 100);
  const fatorMargem = parametros.fatorMargem;

  return equipe.map((pessoa) =>
  {
    const capacidadeSaudavelHoras = arred1(pessoa.horasSemanais * fracaoPlanejavel);
    const itensDaPessoa = itens.filter((item) => mesmoResponsavelDossie(item.responsavel, pessoa.nome));

    let horasNominaisDezembro = 0;
    let horasFuturasEmAndamento = 0;
    let horasJaneiroNominais = 0;
    const ativosLista: ItemDossie[] = [];

    for (const item of itensDaPessoa)
    {
      const horas = item.horasNominais ?? 0;
      if (item.onda === 'janeiro')
      {
        horasJaneiroNominais += horas;
      }

      if (item.onda === 'dezembro' || item.onda === 'estabilizacao')
      {
        horasNominaisDezembro += horas;
        ativosLista.push(item);
      }
      else if (ehFuturaEmAndamento(item))
      {
        horasFuturasEmAndamento += horas;
        ativosLista.push(item);
      }
      else if (item.onda === 'janeiro' && estaEmAndamentoItem(item))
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

function selecionarCandidatasParaJaneiro(itensDezembro: ItemDossie[], quantidade: number): ItemDossie[]
{
  if (quantidade <= 0) return [];
  const pontuacaoRemocao = (item: ItemDossie): number =>
  {
    let pontos = 0;
    if (item.compromissoDezembro) pontos -= 100;
    if (/critica|urgente/i.test(semAcento(item.prioridadeOriginal))) pontos -= 60;
    if (estaEmAndamentoItem(item)) pontos -= 20;
    if (/refator/i.test(semAcento(item.titulo))) pontos += 40;
    if (item.semResponsavel) pontos += 25;
    if (item.vencimento && item.vencimento >= '2026-12-15') pontos += 15;
    if (/baixa|normal|prioridade\s*2/i.test(semAcento(item.prioridadeOriginal))) pontos += 20;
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

  const itensDepois = Object.values(copiaMapa);
  const itensDezDepois = itensDepois.filter((i) => i.onda === 'dezembro' || i.onda === 'estabilizacao');
  const dezembroDepois = simularMes({
    mesReferencia: '2026-12',
    aPartirDeIso: inicioContagemDezembro,
    itensDoMes: itensDezDepois,
    dataReferencia,
    parametros,
    equipe: equipeBase,
    semente: 20261211,
    ehDezembro: true,
  });
  const equipeDepois = calcularCargaEquipe(itensDepois, equipeBase, parametros);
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
    partes.push(`Chance em dezembro: ${dezembroAntes.chanceCumprimentoPct}% para ${dezembroDepois.chanceCumprimentoPct}%`);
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

  // 1. Colisoes diretas de prazo na mesma pessoa em dezembro
  for (const pessoa of equipe)
  {
    const daPessoaDez = itens
      .filter((i) => (i.onda === 'dezembro' || i.onda === 'estabilizacao') && mesmoResponsavelDossie(i.responsavel, pessoa.nome) && i.vencimento)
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
            `${colidindo.map((i) => i.codigo).join(', ')} vencem na mesma janela de 24h a 48h e somam ${fmtNumero(horasColisao)}h projetadas frente ao teto semanal de ${fmtNumero(pessoa.capacidadeSaudavelHoras)}h.`,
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
      titulo: limpar(`Frentes futuras abertas desviando ${fmtNumero(horasProj)}h do fechamento de dezembro`),
      detalhe: limpar(
        `${itensFuturosEmAndamento.map((i) => i.codigo).join(', ')} têm prazo a partir de fevereiro, mas estão em execução agora com ${donos.length ? donos.join(' e ') : 'a equipe'}.`,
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
        `${maisCheio.nome} acumula ${fmtNumero(maisCheio.horasProjetadasAtivas)}h projetadas para um limite saudável de ${fmtNumero(maisCheio.capacidadeSaudavelHoras)}h, enquanto ${maisLivre.nome.split(' ')[0]} ainda dispõe de ${fmtNumero(folgaLivre)}h livres na semana.`,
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
      titulo: limpar(`${semDonoCriticas.length} ${semDonoCriticas.length === 1 ? 'entrega de dezembro está' : 'entregas de dezembro estão'} sem responsável`),
      detalhe: limpar(
        `${semDonoCriticas.map((i) => `${i.codigo} (${i.titulo})`).join(', ')} precisa de dono definido para não virar atraso silencioso antes do recesso.`,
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
  if (deltaChanceDezembroPct !== 0)
  {
    trechos.push(`Chance em dezembro: ${antes.dezembro.chanceCumprimentoPct}% para ${depois.dezembro.chanceCumprimentoPct}%`);
  }
  if (deltaEntregasDezembro !== 0)
  {
    trechos.push(`Escopo de dezembro: ${antes.dezembro.entregasPlanejadas} para ${depois.dezembro.entregasPlanejadas} entregas`);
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
  const itens = Object.values(dossie.itens);
  const inicioContagemDezembro = somarDiasIsoDossie(dataRef, 1);

  const itensDezembro = itens.filter((i) => i.onda === 'dezembro' || i.onda === 'estabilizacao');
  const itensJaneiro = itens.filter((i) => i.onda === 'janeiro');
  const itensEmEspera = itens.filter((i) => i.onda === 'espera' || Boolean(i.bloqueioExterno));
  const itensComAnomaliaData = itens.filter((i) => Boolean(i.anomaliaData));
  const itensSemResponsavel = itens.filter((i) => Boolean(i.semResponsavel) && i.onda !== 'pausado_p2');
  const itensFuturosEmAndamento = itens.filter((i) => ehFuturaEmAndamento(i));

  const dezembro = simularMes({
    mesReferencia: '2026-12',
    aPartirDeIso: inicioContagemDezembro,
    itensDoMes: itensDezembro,
    dataReferencia: dataRef,
    parametros,
    equipe: equipeBase,
    semente: 20261211,
    ehDezembro: true,
  });

  const janeiro = simularMes({
    mesReferencia: '2027-01',
    aPartirDeIso: '2027-01-01',
    itensDoMes: itensJaneiro,
    dataReferencia: dataRef,
    parametros,
    equipe: equipeBase,
    semente: 20270104,
    ehDezembro: false,
  });

  const equipe = calcularCargaEquipe(itens, equipeBase, parametros);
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
        `Desvio de foco em demandas futuras: ${itensFuturosEmAndamento.length} ${itensFuturosEmAndamento.length === 1 ? 'tarefa prevista' : 'tarefas previstas'} para fevereiro ou março ${verbo} ocupando ${fmtNumero(horasProjetadas)}h estimadas de ${donoTexto}.`,
      ),
    );

    const mutacoesP2: MutacaoItemRecomendada[] = itensFuturosEmAndamento.map((i) => ({
      codigo: i.codigo,
      mudancas: {
        onda: 'pausado_p2',
        notaDecisao: 'Pausada no plano até concluir as prioridades de dezembro.',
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
      titulo: limpar(`Estancar ${itensFuturosEmAndamento.length} ${itensFuturosEmAndamento.length === 1 ? 'demanda futura' : 'demandas futuras'} (${listaCodigos}) até fechar dezembro`),
      problemaCurto: limpar(`${donoTexto} tem ${itensFuturosEmAndamento.length} ${itensFuturosEmAndamento.length === 1 ? 'tarefa de Fev/Mar aberta' : 'tarefas de Fev/Mar abertas'} consumindo ${fmtNumero(horasProjetadas)}h da semana (${listaCodigos}).`),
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
        `Calendário apertado em dezembro: há ${dezembro.entregasPlanejadas} entregas (${fmtNumero(dezembro.horasProjetadasPlanejadas)}h projetadas) para ${dezembro.diasUteis} dias úteis, mas cabem com alta segurança até ${dezembro.limiteSeguroEntregas} (chance atual de ${dezembro.chanceCumprimentoPct}%).`,
      ),
    );

    const candidatas = selecionarCandidatasParaJaneiro(
      itens.filter((i) => i.onda === 'dezembro'),
      dezembro.excessoEntregas,
    );
    if (candidatas.length > 0)
    {
      for (const c of candidatas) codigosMovidosJaneiro.add(c.codigo);

      const mutacoesCorte: MutacaoItemRecomendada[] = candidatas.map((c) => ({
        codigo: c.codigo,
        mudancas: {
          onda: 'janeiro',
          notaDecisao: 'Movida para janeiro para preservar a previsibilidade das entregas de dezembro.',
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
        `Entregas Dez: ${impactoSimulado.entregasDezembroAntes} -> ${impactoSimulado.entregasDezembroDepois}`,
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
        titulo: limpar(`Reprogramar ${candidatas.length} ${candidatas.length === 1 ? 'entrega' : 'entregas'} sem trava contratual para janeiro (${listaCodigos})`),
        problemaCurto: limpar(`Dezembro tem ${dezembro.entregasPlanejadas} entregas para um teto seguro de ${dezembro.limiteSeguroEntregas} nos ${dezembro.diasUteis} dias úteis restantes (${listaCodigos} podem ir para janeiro).`),
        ganhoAntesDepois: limpar(ganhosCorte.join(' · ')),
        impactoEsperado: limpar(
          `Eleva a chance de cumprir dezembro de ${dezembro.chanceCumprimentoPct}% para ${impactoSimulado.chanceDezembroDepoisPct}% e alivia ${fmtNumero(impactoSimulado.horasLiberadas)}h projetadas da janela pré-recesso.`,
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
        `Desequilíbrio na equipe: ${nomesCheios} ${sobrecarregados.length === 1 ? 'opera acima' : 'operam acima'} do limite saudável semanal enquanto ${nomeLivre} opera a ${destinoLivre.percentualUso}% (${fmtNumero(destinoLivre.horasProjetadasAtivas)}h de ${fmtNumero(destinoLivre.capacidadeSaudavelHoras)}h).`,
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
            notaDecisao: `Transferida de ${origemSobrecarregada.nome.split(' ')[0]} para ${destinoLivre.nome.split(' ')[0]} para destravar gargalo de dezembro.`,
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
        problemaCurto: limpar(`${origemSobrecarregada.nome.split(' ')[0]} está acima do limite semanal (${fmtNumero(origemSobrecarregada.horasProjetadasAtivas)}h / ${fmtNumero(origemSobrecarregada.capacidadeSaudavelHoras)}h) enquanto ${destinoLivre.nome.split(' ')[0]} tem margem disponível.`),
        ganhoAntesDepois: limpar(ganhosTroca || `${origemSobrecarregada.nome.split(' ')[0]}: menos ${fmtNumero(horasItemProj)}h`),
        impactoEsperado: limpar(
          `Redistribui ${fmtNumero(horasItemProj)}h projetadas na semana sem adiar a entrega de dezembro (${impactoSimulado.resumoDelta}).`,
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
        ? `Sem dono em Dez: ${semDonoDezembro.length} -> 0 · ${destino.nome.split(' ')[0]}: ${fmtNumero(pDestino.horasAntes)}h -> ${fmtNumero(pDestino.horasDepois)}h`
        : `Sem dono em Dez: ${semDonoDezembro.length} -> 0`;

      recomendacoes.push({
        id: 'rec-alocar-sem-dono',
        ordem: recomendacoes.length + 1,
        tipoAcao: 'alocar_sem_dono',
        eixoDecisao: 'equilibrio_equipe',
        titulo: limpar(`Atribuir ${codigos} para ${destino.nome}`),
        problemaCurto: limpar(`${codigos} está prevista para dezembro sem responsável definido e pode travar antes do recesso.`),
        ganhoAntesDepois: limpar(ganhoAlocar),
        impactoEsperado: limpar(
          `Elimina demanda sem responsável em dezembro aproveitando a disponibilidade de ${destino.nome.split(' ')[0]} (${destino.percentualUso}% de uso atual).`,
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
        : (item.vencimento ?? '2027-01-04');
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
    ? `Janeiro ainda absorve até ${janeiro.folgaEntregas} ${janeiro.folgaEntregas === 1 ? 'entrega adicional' : 'entregas adicionais'} (${fmtNumero(janeiro.horasProjetadasPlanejadas)}h comprometidas de ${fmtNumero(janeiro.capacidadePlanejavelHoras)}h disponíveis nos ${janeiro.diasUteis} dias úteis).`
    : `Janeiro já está no teto seguro (${janeiro.entregasPlanejadas} entregas para limite de ${janeiro.limiteSeguroEntregas} em ${janeiro.diasUteis} dias úteis), exigindo triagem rigorosa de novas entradas.`;

  const cruzamentoDezJan = limpar(
    `Dezembro concentra ${dezembro.entregasPlanejadas} ${dezembro.entregasPlanejadas === 1 ? 'entrega ativa' : 'entregas ativas'} (${fmtNumero(dezembro.horasProjetadasPlanejadas)}h projetadas contra ${fmtNumero(dezembro.capacidadePlanejavelHoras)}h úteis em ${dezembro.diasUteis} dias úteis${dezembro.compromissosCount > 0 ? `, sendo ${dezembro.compromissosCount} com compromisso firme` : ''}${dezembro.atrasadasCount > 0 ? ` e ${dezembro.atrasadasCount} já vencidas` : ''}). ${saldoJanTexto}`,
  );

  let resumoCenario = '';
  if (dezembro.nivel === 'seguro')
  {
    const pluralDez = dezembro.entregasPlanejadas === 1
      ? 'a entrega ativa de dezembro cabe'
      : `as ${dezembro.entregasPlanejadas} entregas de dezembro (${fmtNumero(dezembro.horasProjetadasPlanejadas)}h projetadas) cabem`;
    resumoCenario = limpar(
      `Plano em zona segura (${dezembro.chanceCumprimentoPct}% de chance de cumprimento): ${pluralDez} nos ${dezembro.diasUteis} dias úteis disponíveis. Em janeiro, há ${janeiro.entregasPlanejadas} ${janeiro.entregasPlanejadas === 1 ? 'entrega planejada' : 'entregas planejadas'} para um teto seguro de ${janeiro.limiteSeguroEntregas} nos ${janeiro.diasUteis} dias úteis.`,
    );
  }
  else if (dezembro.nivel === 'atencao')
  {
    resumoCenario = limpar(
      `Plano em atenção (${dezembro.chanceCumprimentoPct}% de chance de cumprimento): dezembro soma ${dezembro.entregasPlanejadas} entregas (${fmtNumero(dezembro.horasProjetadasPlanejadas)}h projetadas) para um teto seguro de ${dezembro.limiteSeguroEntregas} em ${dezembro.diasUteis} dias úteis. Reprogramar ${Math.max(1, dezembro.excessoEntregas)} ${dezembro.excessoEntregas === 1 ? 'entrega' : 'entregas'} para janeiro ou pausar frentes paralelas restabelece a margem antes do recesso.`,
    );
  }
  else
  {
    resumoCenario = limpar(
      `Risco alto de atraso em dezembro (${dezembro.chanceCumprimentoPct}% de chance de entregar tudo): há ${dezembro.entregasPlanejadas} entregas (${fmtNumero(dezembro.horasProjetadasPlanejadas)}h projetadas) disputando ${dezembro.diasUteis} dias úteis, onde cabem com segurança até ${dezembro.limiteSeguroEntregas}. Janeiro dispõe de ${janeiro.diasUteis} dias úteis (teto seguro de ${janeiro.limiteSeguroEntregas} entregas, hoje com ${janeiro.entregasPlanejadas}) para absorver o excedente sem trava contratual.`,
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
