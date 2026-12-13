import { agoraLocal, estaConcluido, somarDias, type RelatorioInterativo } from '@supervisao/core';
import type { ConfigLinkVivo, Dados, GovernancaSemana } from '../armazenamento.ts';
import { ROTULO_CAUSA, auditarFila } from '../auditoriaFila.ts';
import { capacidadeComBuffer, configDe, slePorTipo, wipPorPessoa } from '../fluxo/motorFluxo.ts';
import { metaDoMes } from '../governanca.ts';
import { atualizarConteudo, mudarAtivo, nuvemLigada, publicar } from '../links.ts';
import { dataCurta } from '../semana.ts';
import { fotosDoProjeto, leituraParaPlanejar } from '../visao.ts';
import { aplicarEtapas } from '../../routes/semana/etapas.ts';
import { comDonoCadastrado, comLeitura, historicoDoBacklog } from '../../routes/semana/fila.ts';
import
{
  analisarConsumoTempo, analisarExcedente, calcularProbabilidadePdi,
  type AnaliseConsumoTempo, type AnaliseExcedente, type ProbabilidadePdi,
} from '../previsao/analiseTempo.ts';
import { analisarSemanaPorCategoria, classificarDemanda, fotoAnteriorDoProjeto, type AnaliseSemanaCategoria } from '../governanca/classificacao.ts';
import
{
  dependenciaExplicita, montarCadeiasDependencia, montarExcedentesImpacto, montarQuadroPessoas, resolverMotivoAtraso,
  type CadeiaDependencia, type ItemExcedenteImpacto, type QuadroPessoa,
} from '../governanca/impactoSemana.ts';
import { normalizarAutorPdf } from './pdfHigiene.ts';
import { analisarSemana } from '../semana/analiseSemanal.ts';
import { consolidarMemoriaProjeto } from '../previsao/memoriaHistorica.ts';
import { montarMotorProbabilistico, type ResultadoMotorProbabilistico } from '../previsao/motorProbabilistico.ts';

export type TomSituacao = 'brand' | 'warn' | 'danger' | 'neutral';

export interface CapacidadePublica
{
  nome: string;
  utilizado: number;
  capacidade: number;
  wip: number;
  limiteWip: number;
  risco: boolean;
  alertaWip: boolean;
}

export interface CompromissoPublico
{
  codigo: string;
  titulo: string;
  inicio?: string;
  prazo: string;
  dependencia: string;
  causa: string;
  atraso: string;
  situacao?: string;
}

export interface LinhaFilaPublica
{
  semana: string;
  entradas: string;
  saidas: string;
  saldo: string;
  backlog: string;
  desvio: boolean;
}

export interface EspelhoSemanaPublico extends RelatorioInterativo
{
  versao: 'espelho-semana-v1';
  projeto: string;
  semana: string;
  sexta: string;
  elaboradoPor: string;
  destinatario: string;
  situacaoTexto: string;
  situacaoTom: TomSituacao;
  atualizadoEm: string;
  nota: string;
  destaques: string[];
  partes: ConfigLinkVivo['partes'];
  filaResumo: {
    entradas?: number;
    saidas?: number;
    saldo?: number;
    saidasOkCount: number;
    medidasFilaCount: number;
    saidasNaMaioria: boolean;
    cresceu2Seguidas: boolean;
    prazoPct?: number;
    metaPrazo: number;
    qualidadePct?: number;
  };
  analise: AnaliseSemanaCategoria;
  excedente?: AnaliseExcedente;
  excedentesImpacto?: ItemExcedenteImpacto[];
  dependencias?: CadeiaDependencia[];
  quadroPessoas?: QuadroPessoa[];
  consumoTempo?: AnaliseConsumoTempo;
  pdi?: ProbabilidadePdi;
  previsaoProbabilistica?: ResultadoMotorProbabilistico;
  compromissos: CompromissoPublico[];
  capacidades: CapacidadePublica[];
  historicoFila: LinhaFilaPublica[];
  graficos: {
    carga: { categorias: string[]; estimado: number[]; capacidade: number[] };
    planejadoExcedente?: { categorias: string[]; planejado: number[]; excedente: number[]; capacidade: number[] };
    palavrasChave?: { categorias: string[]; horas: number[] };
    fluxo: { categorias: string[]; entradas: number[]; saidas: number[] };
    prazo: { categorias: string[]; valores: number[]; metas: number[] };
    backlog: { categorias: string[]; valores: number[] };
    qualidade: { categorias: string[]; valores: number[] };
  };
}

export function ehEspelhoSemana(conteudo: unknown): conteudo is EspelhoSemanaPublico
{
  return !!conteudo && typeof conteudo === 'object' && (conteudo as { versao?: string }).versao === 'espelho-semana-v1';
}

export function chaveLinkVivo(projeto: string, semana: string): string
{
  return `${(projeto || 'DEV').toUpperCase()}|${semana}`;
}

function tomDaSituacao(situacao: ConfigLinkVivo['situacao']): TomSituacao
{
  if (situacao === 'no_prazo') return 'brand';
  if (situacao === 'atencao') return 'warn';
  if (situacao === 'em_risco') return 'danger';
  return 'neutral';
}

const numeroTexto = (valor: number | undefined, sinal = false): string =>
{
  if (valor === undefined) return '-';
  if (!sinal) return String(valor);
  return `${valor > 0 ? '+' : ''}${valor}`;
};

export function montarEspelhoSemana(dados: Dados, cfg: ConfigLinkVivo): EspelhoSemanaPublico
{
  const semana = cfg.semana;
  const sexta = somarDias(semana, 4);
  const projeto = cfg.projeto || dados.prefixo || 'DEV';
  const gov: GovernancaSemana = dados.governancaSemanal?.[semana] ?? {};
  const leitura = leituraParaPlanejar(dados, semana, sexta, projeto);
  const foto = leitura.foto;
  const cards = comDonoCadastrado(foto?.cards ?? [], dados.pessoas);
  const fotoAnterior = fotoAnteriorDoProjeto(dados, foto, projeto);
  const cardsAnteriores = fotoAnterior ? comDonoCadastrado(fotoAnterior.cards ?? [], dados.pessoas) : undefined;
  const pessoas = dados.pessoas.filter((p) => !p.removidaDaOrganizacao);
  const abertas = aplicarEtapas(cards.filter((c) => !estaConcluido(c)), gov);
  const configFluxo = configDe(dados.fluxo);
  const capacidadesCalc = pessoas.map((p) => capacidadeComBuffer(p, abertas, configFluxo));
  const wips = new Map(wipPorPessoa(cards, pessoas, configFluxo.wipMax).map((w) => [w.pessoaId, w]));

  const historico = comLeitura(historicoDoBacklog(dados, semana, projeto), foto, semana);
  const linhaAtual = historico.find((l) => l.semana === semana) ?? historico.at(-1);
  const medidasFila = historico.filter((l) => l.saidasOk !== undefined);
  const saidasOkCount = medidasFila.filter((l) => l.saidasOk).length;
  const saidasNaMaioria = medidasFila.length > 0 && saidasOkCount * 2 > medidasFila.length;

  const cardsComEtapas = aplicarEtapas(cards, gov);
  const analise = analisarSemanaPorCategoria(cardsComEtapas, cardsAnteriores, dados.pessoas);
  const excedente = analisarExcedente(abertas, gov.extrato, dados.pessoas);
  const consumoTempo = analisarConsumoTempo(abertas, excedente.codigosExcedente);
  const sle = slePorTipo(fotosDoProjeto(dados, projeto, true), configFluxo);
  const pdi = calcularProbabilidadePdi(historico, abertas, sle, metaDoMes(sexta), excedente.totalHoras, analise.totais.capacidade);
  const memoriaProjeto = consolidarMemoriaProjeto(dados, projeto);
  const previsaoProbabilistica = montarMotorProbabilistico({
    semana,
    historico,
    cardsAbertos: abertas,
    memoria: memoriaProjeto,
    capacidadeTotal: analise.totais.capacidade,
    numDevs: pessoas.length || 1,
    bufferPct: configFluxo.bufferPct,
    wipMax: configFluxo.wipMax,
    wipAtualFila: abertas.length,
    excedenteHoras: excedente.totalHoras,
    excedenteCards: excedente.totalCards,
    escopoOnda: Math.max(1, abertas.length || 10),
    regimeRecesso: 'recesso_24_31',
    incluirFeriadoRj: true,
  });

  const corte = agoraLocal().slice(0, 10);
  const diasEntre = (isoA: string, isoB: string) => Math.round((new Date(`${isoB}T12:00:00Z`).getTime() - new Date(`${isoA}T12:00:00Z`).getTime()) / 86400000);
  const excedentesImpacto = montarExcedentesImpacto(abertas, gov, dados.pessoas, excedente.codigosExcedente);
  const dependencias = montarCadeiasDependencia(cardsComEtapas, gov, dados.pessoas, corte);
  const quadroPessoas = montarQuadroPessoas(cardsComEtapas, gov, dados.pessoas, corte, excedente.codigosExcedente);
  const auditoria = auditarFila(cards, cardsAnteriores, corte, dados.pessoas);
  const porCodigo = new Map(cards.map((c) => [c.codigo, c]));
  const compromissos: CompromissoPublico[] = auditoria.compromissos.map((item) =>
  {
    const card = porCodigo.get(item.codigo);
    const inicioIso = (card?.inicio || card?.abertura || '').slice(0, 10);
    const prazoIso = (gov.prazoAssumido?.[item.codigo] ?? card?.vencimento ?? card?.previsao ?? item.prazo ?? '').slice(0, 10);
    const atrasoCalculado = item.atrasoDias ?? (prazoIso && !(card && estaConcluido(card)) ? Math.max(0, diasEntre(prazoIso, corte)) : 0);
    const motivoPrioritario = resolverMotivoAtraso(item.codigo, { cards: cardsComEtapas, gov, pessoas: dados.pessoas });
    const depExplicita = dependenciaExplicita(item.codigo, cardsComEtapas, gov);
    let causa = motivoPrioritario || (item.causa ? ROTULO_CAUSA[item.causa] : '');
    if (!causa)
    {
      if (item.dependencia?.trim()) causa = item.dependencia.replace(/^depende de\s+/i, 'Aguardando ');
      else if (card && classificarDemanda(card) === 'suporte') causa = 'Demanda de suporte';
      else if (atrasoCalculado > 0 || card?.situacao === 'atrasado' || card?.ritmoPainel === 'atrasado') causa = 'Acima do prazo previsto';
      else if (card?.etapaAtualStatus === 'parada_na_fila' || /parad|bloquead|aguard/i.test(card?.statusCard ?? '')) causa = 'Parada na fila';
    }
    let situacao = 'Sem prazo';
    if (card && estaConcluido(card)) situacao = 'Concluída';
    else if (atrasoCalculado > 0) situacao = `Atrasada (${atrasoCalculado} ${atrasoCalculado === 1 ? 'dia' : 'dias'})`;
    else if (prazoIso)
    {
      const faltam = diasEntre(corte, prazoIso);
      if (faltam === 0) situacao = 'Em risco (vence hoje)';
      else if (faltam === 1) situacao = 'Em risco (vence amanhã)';
      else situacao = 'No prazo';
    }
    else if (card?.situacao === 'atrasado' || card?.ritmoPainel === 'atrasado') situacao = 'Atrasada';
    else if (card?.ritmoPainel === 'em_risco') situacao = 'Em risco';
    return {
      codigo: item.codigo,
      titulo: item.titulo || item.codigo,
      inicio: inicioIso ? dataCurta(inicioIso) : '-',
      prazo: prazoIso ? dataCurta(prazoIso) : '-',
      dependencia: depExplicita || item.dependencia?.trim() || '-',
      causa: causa || '-',
      atraso: atrasoCalculado > 0 ? `${atrasoCalculado} ${atrasoCalculado === 1 ? 'dia' : 'dias'}` : '-',
      situacao,
    };
  });

  const capacidades: CapacidadePublica[] = capacidadesCalc.map((c) =>
  {
    const wip = wips.get(c.pessoaId);
    return {
      nome: c.nome,
      utilizado: Math.round((c.planejado + c.suporte) * 10) / 10,
      capacidade: c.capacidade,
      wip: wip?.wip ?? 0,
      limiteWip: wip?.limite ?? configFluxo.wipMax,
      risco: c.risco,
      alertaWip: !!wip?.alerta,
    };
  });

  const fluxo = historico.filter((l) => l.entradas !== undefined || l.saidas !== undefined);
  const prazo = historico.filter((l) => l.prazoPct !== undefined);
  const backlog = historico.filter((l) => l.backlog !== undefined);
  const qualidade = historico.filter((l) => l.qualidadePct !== undefined);

  const agora = agoraLocal();
  const pulsoEspelho = analisarSemana({
    dados,
    projeto,
    segunda: semana,
    fotoAtual: foto,
    fotoAnterior,
    gov,
    historico: consolidarMemoriaProjeto(dados, projeto),
    hoje: agora.slice(0, 10),
  });
  const notaPulso = [pulsoEspelho.textos.resumo, pulsoEspelho.textos.oQueAndou, pulsoEspelho.textos.bloqueios, pulsoEspelho.textos.chance].filter((trecho) => trecho.trim()).join('\n\n');
  const destaquesPulso = pulsoEspelho.itens
    .filter((item) => item.sinal === 'travado' || item.sinal === 'estagnacao')
    .slice(0, 6)
    .map((item) => `${item.codigo}: ${item.motivo}`);
  const destaques = cfg.destaques
    .split('\n')
    .map((l) => l.replace(/^[-*•]\s*/, '').trim())
    .filter(Boolean);

  const espelho: EspelhoSemanaPublico = {
    versao: 'espelho-semana-v1',
    titulo: cfg.titulo.trim() || 'Relatório de Acompanhamento',
    subtitulo: `Projeto ${projeto}`,
    periodo: cfg.periodo.trim() || `Semana de ${dataCurta(semana)} a ${dataCurta(sexta)}`,
    geradoEm: agora,
    autor: normalizarAutorPdf(cfg.elaboradoPor.trim() || dados.identificacao.elaboradoPor),
    situacao: cfg.situacaoTexto.trim() || 'No prazo',
    secoes: [],
    projeto,
    semana,
    sexta,
    elaboradoPor: normalizarAutorPdf(cfg.elaboradoPor.trim() || dados.identificacao.elaboradoPor),
    destinatario: cfg.destinatario.trim() || 'Diretoria / Gestão',
    situacaoTexto: cfg.situacaoTexto.trim() || 'No prazo',
    situacaoTom: tomDaSituacao(cfg.situacao),
    atualizadoEm: agora,
    nota: cfg.nota.trim() || notaPulso,
    destaques: destaques.length ? destaques : destaquesPulso,
    partes: { ...cfg.partes },
    filaResumo: {
      ...(linhaAtual?.entradas !== undefined ? { entradas: linhaAtual.entradas } : {}),
      ...(linhaAtual?.saidas !== undefined ? { saidas: linhaAtual.saidas } : {}),
      ...(linhaAtual?.saldo !== undefined ? { saldo: linhaAtual.saldo } : {}),
      saidasOkCount,
      medidasFilaCount: medidasFila.length,
      saidasNaMaioria,
      cresceu2Seguidas: !!linhaAtual?.cresceu2Seguidas,
      ...(linhaAtual?.prazoPct !== undefined ? { prazoPct: linhaAtual.prazoPct } : {}),
      metaPrazo: metaDoMes(sexta),
      ...(linhaAtual?.qualidadePct !== undefined ? { qualidadePct: linhaAtual.qualidadePct } : {}),
    },
    analise,
    excedente,
    excedentesImpacto,
    dependencias,
    quadroPessoas,
    consumoTempo,
    pdi,
    previsaoProbabilistica,
    compromissos,
    capacidades,
    historicoFila: historico.map((l) => ({
      semana: dataCurta(l.semana),
      entradas: numeroTexto(l.entradas),
      saidas: numeroTexto(l.saidas),
      saldo: numeroTexto(l.saldo, true),
      backlog: numeroTexto(l.backlog),
      desvio: l.saidasOk === false || l.cresceu2Seguidas,
    })),
    graficos: {
      carga: {
        categorias: capacidades.map((c) => c.nome),
        estimado: capacidades.map((c) => c.utilizado),
        capacidade: capacidades.map((c) => c.capacidade),
      },
      planejadoExcedente: {
        categorias: excedente.porPessoa.map((p) => p.nome),
        planejado: excedente.porPessoa.map((p) => p.horasPlanejado),
        excedente: excedente.porPessoa.map((p) => p.horasExcedente),
        capacidade: excedente.porPessoa.map((p) => p.capacidade),
      },
      palavrasChave: {
        categorias: consumoTempo.palavrasChave.map((k) => k.termo),
        horas: consumoTempo.palavrasChave.map((k) => k.horas),
      },
      fluxo: {
        categorias: fluxo.map((l) => dataCurta(l.semana)),
        entradas: fluxo.map((l) => l.entradas ?? 0),
        saidas: fluxo.map((l) => l.saidas ?? 0),
      },
      prazo: {
        categorias: prazo.map((l) => dataCurta(l.semana)),
        valores: prazo.map((l) => l.prazoPct ?? 0),
        metas: prazo.map((l) => metaDoMes(l.semana)),
      },
      backlog: {
        categorias: backlog.map((l) => dataCurta(l.semana)),
        valores: backlog.map((l) => l.backlog ?? 0),
      },
      qualidade: {
        categorias: qualidade.map((l) => dataCurta(l.semana)),
        valores: qualidade.map((l) => l.qualidadePct ?? 0),
      },
    },
  };

  // Firestore não aceita propriedades undefined em objetos aninhados
  return JSON.parse(JSON.stringify(espelho)) as EspelhoSemanaPublico;
}

export async function publicarOuAtualizarLinkVivo(
  dados: Dados,
  configSemCodigo: Omit<ConfigLinkVivo, 'codigo' | 'ativo' | 'atualizadoEm'>,
  codigoExistente?: string,
): Promise<ConfigLinkVivo>
{
  const agora = agoraLocal();
  const rascunho: ConfigLinkVivo = {
    ...configSemCodigo,
    codigo: codigoExistente ?? '',
    ativo: true,
    atualizadoEm: agora,
  };
  const espelho = montarEspelhoSemana(dados, rascunho);
  if (codigoExistente)
  {
    await atualizarConteudo(codigoExistente, espelho);
    await mudarAtivo(codigoExistente, true);
    return { ...rascunho, codigo: codigoExistente };
  }
  const codigo = await publicar(espelho);
  return { ...rascunho, codigo };
}

export async function desativarLinkVivo(codigo: string): Promise<void>
{
  await mudarAtivo(codigo, false);
}

let timerSync: ReturnType<typeof setTimeout> | undefined;
const ultimoHashPorCodigo = new Map<string, string>();

// sincroniza silenciosamente em segundo plano todos os links vivos ativos quando o Diário ou /semana salva alterações
export function sincronizarLinksVivosEmSegundoPlano(dados: Dados): void
{
  if (!nuvemLigada()) return;
  const ativos = Object.values(dados.linksVivosSemana ?? {}).filter((cfg) => cfg.ativo && !!cfg.codigo);
  if (!ativos.length) return;
  if (timerSync) clearTimeout(timerSync);
  timerSync = setTimeout(() =>
  {
    for (const cfg of ativos)
    {
      try
      {
        const espelho = montarEspelhoSemana(dados, cfg);
        const assinatura = JSON.stringify({ ...espelho, geradoEm: '', atualizadoEm: '' });
        if (ultimoHashPorCodigo.get(cfg.codigo) === assinatura) continue;
        ultimoHashPorCodigo.set(cfg.codigo, assinatura);
        void atualizarConteudo(cfg.codigo, espelho).catch(() =>
        {
          ultimoHashPorCodigo.delete(cfg.codigo);
        });
      }
      catch
      {
        // falha silenciosa em segundo plano para nunca interromper a edição local
      }
    }
  }, 1200);
}
