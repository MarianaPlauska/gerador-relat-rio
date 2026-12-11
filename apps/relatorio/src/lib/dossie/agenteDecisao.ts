import { semAcento } from '@supervisao/core';
import { simularMonteCarlo } from '../fluxo/monteCarlo.ts';
import { higienizarTextoPdf } from '../pdfHigiene.ts';
import {
  calcularDiasUteisJanelaMes,
  descreverDiaNaoUtilBrRj,
  formatarDataBrDossie,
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
  | 'corrigir_feriado'
  | 'alocar_sem_dono';

export interface MutacaoItemRecomendada
{
  codigo: string;
  mudancas: Partial<Pick<ItemDossie, 'onda' | 'inicio' | 'vencimento' | 'responsavel' | 'horasNominais' | 'notaDecisao'>>;
}

export interface RecomendacaoAgente
{
  id: string;
  ordem: number;
  tipoAcao: TipoAcaoRecomendada;
  titulo: string;
  impactoEsperado: string;
  codigosAfetados: string[];
  mutacoes: MutacaoItemRecomendada[];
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
  percentualUso: number;
  status: 'com_espaco' | 'no_limite' | 'sobrecarregado';
  rotuloStatus: 'Com espaço' | 'No limite' | 'Sobrecarregado';
  itensAtivos: number;
}

export interface AnaliseMesAgente
{
  mesReferencia: string;
  diasUteis: number;
  capacidadePlanejavelHoras: number;
  entregasPlanejadas: number;
  limiteSeguroEntregas: number;
  entregasMediana: number;
  chanceCumprimentoPct: number;
  excessoEntregas: number;
  folgaEntregas: number;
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

export interface ParecerAgente
{
  nivelSeguranca: NivelSegurancaCenario;
  rotuloSeguranca: 'Seguro' | 'Atenção' | 'Risco alto';
  resumoCenario: string;
  gargalos: string[];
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

function mesmoResponsavel(nomeItem: string, nomePessoa: string): boolean
{
  const a = semAcento(nomeItem).trim();
  const b = semAcento(nomePessoa).trim();
  if (!a || !b) return false;
  if (a === b) return true;
  const primeiroA = a.split(' ')[0] ?? '';
  const primeiroB = b.split(' ')[0] ?? '';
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
  entregasPlanejadas: number;
  parametros: ParametrosSimulacao;
  equipe: CapacidadePessoaDossie[];
  semente: number;
  ehDezembro: boolean;
}): AnaliseMesAgente
{
  const { mesReferencia, aPartirDeIso, entregasPlanejadas, parametros, equipe, semente, ehDezembro } = opcoes;
  const diasUteis = calcularDiasUteisJanelaMes(mesReferencia, aPartirDeIso, parametros);
  const horasSemanaEquipe = equipe.reduce((soma, p) => soma + (p.horasSemanais || 0), 0) || 110;
  const horasPorDiaPlanejaveis = (horasSemanaEquipe * ((100 - parametros.reservaSuportePct) / 100)) / 5;
  const capacidadePlanejavelHoras = arred1(horasPorDiaPlanejaveis * diasUteis);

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
    entregasPlanejadas,
    limiteSeguroEntregas,
    entregasMediana,
    chanceCumprimentoPct,
    excessoEntregas,
    folgaEntregas,
    nivel,
    rotuloNivel: rotulo,
  };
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
    const itensDaPessoa = itens.filter((item) => mesmoResponsavel(item.responsavel, pessoa.nome));

    let horasNominaisDezembro = 0;
    let horasFuturasEmAndamento = 0;
    let itensAtivos = 0;

    for (const item of itensDaPessoa)
    {
      const horas = item.horasNominais ?? 0;
      if (item.onda === 'dezembro' || item.onda === 'estabilizacao')
      {
        horasNominaisDezembro += horas;
        itensAtivos += 1;
      }
      else if (ehFuturaEmAndamento(item))
      {
        horasFuturasEmAndamento += horas;
        itensAtivos += 1;
      }
      else if (item.onda === 'janeiro' && /em execucao|em andamento/i.test(semAcento(item.statusOriginal)))
      {
        horasNominaisDezembro += horas;
        itensAtivos += 1;
      }
    }

    const horasNominaisAtivas = arred1(horasNominaisDezembro + horasFuturasEmAndamento);
    const horasProjetadasAtivas = arred1(horasNominaisAtivas * fatorMargem);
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

    return {
      id: pessoa.id,
      nome: pessoa.nome,
      horasSemanais: pessoa.horasSemanais,
      capacidadeSaudavelHoras,
      horasNominaisAtivas,
      horasProjetadasAtivas,
      horasFuturasEmAndamento: arred1(horasFuturasEmAndamento),
      percentualUso,
      status,
      rotuloStatus,
      itensAtivos,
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
    if (item.onda === 'janeiro' && /em execucao|em andamento/i.test(semAcento(item.statusOriginal))) return true;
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
    if (/critica/i.test(semAcento(item.prioridadeOriginal))) pontos -= 60;
    if (/refator/i.test(semAcento(item.titulo))) pontos += 40;
    if (item.semResponsavel) pontos += 25;
    if (item.vencimento && item.vencimento >= '2026-12-15') pontos += 15;
    return pontos;
  };

  return [...itensDezembro]
    .sort((a, b) => pontuacaoRemocao(b) - pontuacaoRemocao(a) || (b.vencimento ?? '').localeCompare(a.vencimento ?? ''))
    .slice(0, quantidade);
}

export function gerarParecerAgente(
  dossie: Pick<DossieVivo, 'itens' | 'parametros' | 'equipe' | 'dataReferencia'>,
): ParecerAgente
{
  const parametros = dossie.parametros ?? PARAMETROS_SIMULACAO_PADRAO;
  const equipeBase = dossie.equipe?.length ? dossie.equipe : EQUIPE_PADRAO_DEV;
  const itens = Object.values(dossie.itens);
  const inicioContagemDezembro = somarDiasIsoDossie(dossie.dataReferencia || '2026-12-10', 1);

  const itensDezembro = itens.filter((i) => i.onda === 'dezembro' || i.onda === 'estabilizacao');
  const itensJaneiro = itens.filter((i) => i.onda === 'janeiro');
  const itensEmEspera = itens.filter((i) => i.onda === 'espera' || Boolean(i.bloqueioExterno));
  const itensComAnomaliaData = itens.filter((i) => Boolean(i.anomaliaData));
  const itensSemResponsavel = itens.filter((i) => Boolean(i.semResponsavel) && i.onda !== 'pausado_p2');
  const itensFuturosEmAndamento = itens.filter((i) => ehFuturaEmAndamento(i));

  const dezembro = simularMes({
    mesReferencia: '2026-12',
    aPartirDeIso: inicioContagemDezembro,
    entregasPlanejadas: itensDezembro.length,
    parametros,
    equipe: equipeBase,
    semente: 20261211,
    ehDezembro: true,
  });

  const janeiro = simularMes({
    mesReferencia: '2027-01',
    aPartirDeIso: '2027-01-01',
    entregasPlanejadas: itensJaneiro.length,
    parametros,
    equipe: equipeBase,
    semente: 20270104,
    ehDezembro: false,
  });

  const equipe = calcularCargaEquipe(itens, equipeBase, parametros);
  const fila = calcularAnaliseFila(itens, equipeBase, parametros);

  const gargalos: string[] = [];
  const recomendacoes: RecomendacaoAgente[] = [];

  // 1. Estouro de entregas no mes
  if (dezembro.excessoEntregas > 0)
  {
    gargalos.push(
      limpar(
        `Calendário apertado em dezembro: há ${dezembro.entregasPlanejadas} entregas planejadas para ${dezembro.diasUteis} dias úteis, mas cabem com alta segurança até ${dezembro.limiteSeguroEntregas} (chance atual de ${dezembro.chanceCumprimentoPct}%).`,
      ),
    );

    const candidatas = selecionarCandidatasParaJaneiro(
      itens.filter((i) => i.onda === 'dezembro'),
      dezembro.excessoEntregas,
    );
    if (candidatas.length > 0)
    {
      const simulacaoAposCorte = simularMes({
        mesReferencia: '2026-12',
        aPartirDeIso: inicioContagemDezembro,
        entregasPlanejadas: Math.max(0, dezembro.entregasPlanejadas - candidatas.length),
        parametros,
        equipe: equipeBase,
        semente: 20261211,
        ehDezembro: true,
      });
      const listaCodigos = candidatas.map((c) => c.codigo).join(', ');
      recomendacoes.push({
        id: 'rec-mover-excesso-janeiro',
        ordem: recomendacoes.length + 1,
        tipoAcao: 'mover_excesso_janeiro',
        titulo: limpar(`Mover ${candidatas.length} ${candidatas.length === 1 ? 'entrega' : 'entregas'} sem compromisso contratual para janeiro (${listaCodigos})`),
        impactoEsperado: limpar(
          `Sobe a chance de cumprir dezembro de ${dezembro.chanceCumprimentoPct}% para ${simulacaoAposCorte.chanceCumprimentoPct}%, voltando para a faixa segura.`,
        ),
        codigosAfetados: candidatas.map((c) => c.codigo),
        mutacoes: candidatas.map((c) => ({
          codigo: c.codigo,
          mudancas: {
            onda: 'janeiro',
            notaDecisao: 'Movida para janeiro para preservar a previsibilidade das entregas de dezembro.',
          },
        })),
      });
    }
  }

  // 2. Desvio de foco em tarefas de meses futuros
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

    const listaCodigos = itensFuturosEmAndamento.map((i) => i.codigo).join(', ');
    recomendacoes.push({
      id: 'rec-pausar-p2',
      ordem: recomendacoes.length + 1,
      tipoAcao: 'pausar_p2',
      titulo: limpar(`Pausar ${itensFuturosEmAndamento.length} ${itensFuturosEmAndamento.length === 1 ? 'tarefa futura' : 'tarefas futuras'} (${listaCodigos}) até fechar dezembro`),
      impactoEsperado: limpar(
        `Libera ${fmtNumero(horasProjetadas)}h reais de foco para ${donoTexto} concluir as entregas imediatas desta semana.`,
      ),
      codigosAfetados: itensFuturosEmAndamento.map((i) => i.codigo),
      mutacoes: itensFuturosEmAndamento.map((i) => ({
        codigo: i.codigo,
        mudancas: {
          onda: 'pausado_p2',
          notaDecisao: 'Pausada no plano até concluir as prioridades de dezembro.',
        },
      })),
    });
  }

  // 3. Desequilibrio da equipe e demandas sem responsavel
  const sobrecarregados = equipe.filter((p) => p.status === 'sobrecarregado');
  const comEspaco = [...equipe]
    .filter((p) => p.status === 'com_espaco')
    .sort((a, b) => a.percentualUso - b.percentualUso);

  if (sobrecarregados.length > 0 && comEspaco.length > 0)
  {
    const nomesCheios = sobrecarregados.map((p) => p.nome.split(' ')[0]).join(' e ');
    const nomeLivre = comEspaco[0]!.nome.split(' ')[0]!;
    gargalos.push(
      limpar(
        `Desequilíbrio na equipe: ${nomesCheios} ${sobrecarregados.length === 1 ? 'está acima' : 'estão acima'} do limite saudável enquanto ${nomeLivre} ainda tem espaço na semana para apoiar.`,
      ),
    );
  }

  const semDonoDezembro = itensSemResponsavel.filter((i) => i.onda === 'dezembro' || i.onda === 'estabilizacao');
  if (semDonoDezembro.length > 0)
  {
    const destino = comEspaco[0] ?? [...equipe].sort((a, b) => a.percentualUso - b.percentualUso)[0];
    if (destino)
    {
      const codigos = semDonoDezembro.map((i) => i.codigo).join(', ');
      recomendacoes.push({
        id: 'rec-alocar-sem-dono',
        ordem: recomendacoes.length + 1,
        tipoAcao: 'alocar_sem_dono',
        titulo: limpar(`Atribuir ${codigos} para ${destino.nome}`),
        impactoEsperado: limpar(
          `Elimina demanda sem responsável em dezembro aproveitando a disponibilidade de ${destino.nome.split(' ')[0]}.`,
        ),
        codigosAfetados: semDonoDezembro.map((i) => i.codigo),
        mutacoes: semDonoDezembro.map((i) => ({
          codigo: i.codigo,
          mudancas: {
            responsavel: destino.nome,
            notaDecisao: `Alocada para ${destino.nome} na reunião de equilíbrio da equipe.`,
          },
        })),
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
    gargalos.push(
      limpar(
        `Erro de agenda no calendário: ${itensFeriadoCritico.length} ${itensFeriadoCritico.length === 1 ? 'entrega cai' : 'entregas caem'} em feriado ou data inválida (${primeiro.codigo}: ${primeiro.anomaliaData}).`,
      ),
    );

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

    recomendacoes.push({
      id: 'rec-corrigir-feriado',
      ordem: recomendacoes.length + 1,
      tipoAcao: 'corrigir_feriado',
      titulo: limpar(`Corrigir datas marcadas em feriado (${itensFeriadoCritico.map((i) => i.codigo).join(', ')})`),
      impactoEsperado: limpar(
        'Garante que o cronograma apresentado à diretoria não tenha entregas agendadas em dias sem expediente.',
      ),
      codigosAfetados: itensFeriadoCritico.map((i) => i.codigo),
      mutacoes: mutacoesFeriado,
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

  // Resumo executivo direto (1 a 2 frases)
  let resumoCenario = '';
  if (dezembro.nivel === 'seguro')
  {
    resumoCenario = limpar(
      `Plano em zona segura (${dezembro.chanceCumprimentoPct}% de chance de cumprimento): as ${dezembro.entregasPlanejadas} entregas de dezembro cabem nos ${dezembro.diasUteis} dias úteis disponíveis. Em janeiro, a equipe comporta com folga até ${janeiro.limiteSeguroEntregas} entregas nos ${janeiro.diasUteis} dias úteis do mês.`,
    );
  }
  else if (dezembro.nivel === 'atencao')
  {
    resumoCenario = limpar(
      `Plano em atenção (${dezembro.chanceCumprimentoPct}% de chance de cumprimento): dezembro tem ${dezembro.entregasPlanejadas} entregas para um teto seguro de ${dezembro.limiteSeguroEntregas} nos ${dezembro.diasUteis} dias úteis disponíveis. Ajustar ${dezembro.excessoEntregas} ${dezembro.excessoEntregas === 1 ? 'item' : 'itens'} para janeiro devolve previsibilidade ao mês.`,
    );
  }
  else
  {
    resumoCenario = limpar(
      `Risco alto de atraso em dezembro (${dezembro.chanceCumprimentoPct}% de chance de entregar tudo): há ${dezembro.entregasPlanejadas} entregas planejadas, mas nos ${dezembro.diasUteis} dias úteis do cenário escolhido cabem com alta segurança até ${dezembro.limiteSeguroEntregas}. Janeiro tem espaço confortável para até ${janeiro.limiteSeguroEntregas} entregas.`,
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
    gargalos: gargalosFinais,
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
