import {
  estaConcluido,
  lerCsv,
  lerSinaisDaDescricao,
  numeroBr,
  semAcento,
  type CardSnapshot,
  type Pessoa,
} from '@supervisao/core';
import { higienizarTextoPdf } from '../pdfHigiene.ts';
import { dataMaisRecente, prazoDoCard } from '../prazoAvant.ts';
import { tituloDoChamado } from './guiaDossie.ts';
import { montarHistorico, type TarefaHistorico } from './historicoDossie.ts';
import { periodoDoDossie, type PeriodoDossie } from './periodoDossie.ts';
import {
  ehParaTodos,
  PARAMETROS_SIMULACAO_PADRAO,
  type HistoricoDossie,
  type ItemDossie,
  type OndaDossie,
  type ParametrosSimulacao,
  type ResumoImportacaoAvant,
} from './typesDossie.ts';

const FERIADOS_NACIONAIS_FIXOS: Record<string, string> = {
  '01-01': 'Confraternização Universal (Ano Novo)',
  '04-21': 'Tiradentes',
  '05-01': 'Dia do Trabalho',
  '09-07': 'Independência do Brasil',
  '10-12': 'Nossa Senhora Aparecida',
  '11-02': 'Finados',
  '11-15': 'Proclamação da República',
  '11-20': 'Dia da Consciência Negra',
  '12-25': 'Natal',
};

const FERIADOS_RJ_FIXOS: Record<string, string> = {
  '01-20': 'São Sebastião (RJ)',
  '04-23': 'São Jorge (RJ)',
};

const MESES_CURTOS: Record<string, { mes: number; diaPadrao: number }> = {
  jan: { mes: 1, diaPadrao: 20 },
  fev: { mes: 2, diaPadrao: 15 },
  mar: { mes: 3, diaPadrao: 15 },
  abr: { mes: 4, diaPadrao: 15 },
  mai: { mes: 5, diaPadrao: 15 },
  jun: { mes: 6, diaPadrao: 15 },
  jul: { mes: 7, diaPadrao: 15 },
  ago: { mes: 8, diaPadrao: 15 },
  set: { mes: 9, diaPadrao: 15 },
  out: { mes: 10, diaPadrao: 15 },
  nov: { mes: 11, diaPadrao: 20 },
  dez: { mes: 12, diaPadrao: 18 },
};

const pad2 = (n: number): string => String(n).padStart(2, '0');
const isoDe = (ano: number, mes: number, dia: number): string => `${ano}-${pad2(mes)}-${pad2(dia)}`;
const arredMeio = (n: number): number => Math.round(n * 2) / 2;

function limparTexto(texto: string | undefined): string
{
  return higienizarTextoPdf((texto ?? '').replace(/\s+/g, ' ').trim());
}

export function somarDiasIsoDossie(iso: string, dias: number): string
{
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return isoDe(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

function pascoaDoAno(ano: number): string
{
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return isoDe(ano, mes, dia);
}

function feriadosMoveisMapa(ano: number): Map<string, string>
{
  const pascoa = pascoaDoAno(ano);
  return new Map([
    [somarDiasIsoDossie(pascoa, -48), 'Carnaval (segunda)'],
    [somarDiasIsoDossie(pascoa, -47), 'Carnaval (terça)'],
    [somarDiasIsoDossie(pascoa, -2), 'Sexta-Feira Santa'],
    [somarDiasIsoDossie(pascoa, 60), 'Corpus Christi'],
  ]);
}

function diasExcluidosRegimeDezembro(
  ano: number,
  regime: ParametrosSimulacao['regime'],
): { inicio?: string; fim?: string; avulsos: Set<string>; motivoPorDia: Map<string, string> }
{
  const motivoPorDia = new Map<string, string>();
  const avulsos = new Set<string>();
  if (regime === 'recesso_21_31')
  {
    return { inicio: `${ano}-12-21`, fim: `${ano}-12-31`, avulsos, motivoPorDia };
  }
  if (regime === 'recesso_24_31')
  {
    return { inicio: `${ano}-12-24`, fim: `${ano}-12-31`, avulsos, motivoPorDia };
  }
  if (regime === 'sem_24_25_31')
  {
    const vespNatal = `${ano}-12-24`;
    const vespAno = `${ano}-12-31`;
    avulsos.add(vespNatal);
    avulsos.add(vespAno);
    motivoPorDia.set(vespNatal, 'Véspera de Natal sem expediente');
    motivoPorDia.set(vespAno, 'Véspera de Ano Novo sem expediente');
    return { avulsos, motivoPorDia };
  }
  return { avulsos, motivoPorDia };
}

export function calendarioDe(parametros: Pick<ParametrosSimulacao, 'incluirFeriadoRj' | 'regime' | 'usarRecessoInformado' | 'recessoInicio' | 'recessoFim'>): {
  incluirFeriadoRj: boolean;
  regime?: ParametrosSimulacao['regime'];
  recesso?: { inicio: string; fim: string };
}
{
  const informado = Boolean(parametros.usarRecessoInformado && parametros.recessoInicio && parametros.recessoFim);
  return {
    incluirFeriadoRj: parametros.incluirFeriadoRj,
    ...(informado ? { recesso: { inicio: parametros.recessoInicio!, fim: parametros.recessoFim! } } : { regime: parametros.regime }),
  };
}

export function descreverDiaNaoUtilBrRj(
  iso: string,
  opcoes: { incluirFeriadoRj?: boolean; regime?: ParametrosSimulacao['regime']; recesso?: { inicio: string; fim: string } } = {},
): string | undefined
{
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return undefined;
  const d = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return undefined;
  const diaSemana = d.getUTCDay();
  if (diaSemana === 0) return 'Domingo';
  if (diaSemana === 6) return 'Sábado';

  const ano = d.getUTCFullYear();
  const mmdd = iso.slice(5, 10);

  const fixoNacional = FERIADOS_NACIONAIS_FIXOS[mmdd];
  if (fixoNacional) return fixoNacional;

  const movel = feriadosMoveisMapa(ano).get(iso);
  if (movel) return movel;

  if (opcoes.incluirFeriadoRj ?? true)
  {
    const fixoRj = FERIADOS_RJ_FIXOS[mmdd];
    if (fixoRj) return fixoRj;
  }

  if (opcoes.regime)
  {
    const escopo = diasExcluidosRegimeDezembro(ano, opcoes.regime);
    if (escopo.inicio && escopo.fim && iso >= escopo.inicio && iso <= escopo.fim)
    {
      return 'Recesso de fim de ano';
    }
    const avulso = escopo.motivoPorDia.get(iso);
    if (avulso) return avulso;
  }

  if (opcoes.recesso && iso >= opcoes.recesso.inicio && iso <= opcoes.recesso.fim) return 'Recesso informado';

  return undefined;
}

export function contarDiasUteisDossie(
  inicioIso: string,
  fimIso: string,
  opcoes: {
    incluirFeriadoRj?: boolean;
    regime?: ParametrosSimulacao['regime'];
    considerarRecesso?: boolean;
    recesso?: { inicio: string; fim: string };
  } = {},
): number
{
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inicioIso) || !/^\d{4}-\d{2}-\d{2}$/.test(fimIso)) return 0;
  if (fimIso < inicioIso) return 0;

  let atual = inicioIso;
  let total = 0;
  const usarRegime = opcoes.considerarRecesso ? opcoes.regime : undefined;

  while (atual <= fimIso)
  {
    const motivo = descreverDiaNaoUtilBrRj(atual, {
      incluirFeriadoRj: opcoes.incluirFeriadoRj ?? true,
      ...(usarRegime ? { regime: usarRegime } : {}),
      ...(opcoes.considerarRecesso && opcoes.recesso ? { recesso: opcoes.recesso } : {}),
    });
    if (!motivo) total += 1;
    atual = somarDiasIsoDossie(atual, 1);
  }
  return total;
}

export function somarDiasUteisDossie(
  inicioIso: string,
  diasUteis: number,
  incluirFeriadoRj = true,
): string
{
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inicioIso) || diasUteis <= 0) return inicioIso;
  let atual = inicioIso;
  let restantes = Math.round(diasUteis);
  let guarda = 0;
  while (restantes > 0 && guarda < 180)
  {
    atual = somarDiasIsoDossie(atual, 1);
    guarda += 1;
    if (!descreverDiaNaoUtilBrRj(atual, { incluirFeriadoRj })) restantes -= 1;
  }
  return atual;
}

export function calcularDiasUteisJanelaMes(
  anoMes: string,
  aPartirDeIso: string,
  parametros: ParametrosSimulacao = PARAMETROS_SIMULACAO_PADRAO,
): number
{
  const [anoStr, mesStr] = anoMes.split('-');
  const ano = Number(anoStr);
  const mes = Number(mesStr);
  if (!ano || !mes) return 0;
  const primeiro = isoDe(ano, mes, 1);
  const ultimoDia = new Date(Date.UTC(ano, mes, 0, 12)).getUTCDate();
  const fim = isoDe(ano, mes, ultimoDia);
  const inicio = aPartirDeIso > primeiro ? aPartirDeIso : primeiro;
  if (inicio > fim) return 0;

  const cal = calendarioDe(parametros);
  return contarDiasUteisDossie(inicio, fim, {
    ...cal,
    considerarRecesso: mes === 12 || Boolean(cal.recesso),
  });
}

export function formatarDataBrDossie(iso: string | undefined): string
{
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

export function extrairChaveCard(
  codigoBruto: string,
  prefixoPadrao = 'DEV',
): { codigo: string; numeroUnico: number } | undefined
{
  const limpo = codigoBruto.trim().toUpperCase().replace(/\s+/g, '');
  if (!limpo) return undefined;

  const comPrefixo = limpo.match(/^([A-Z][A-Z0-9]*)-0*(\d+)$/);
  if (comPrefixo)
  {
    const prefixo = comPrefixo[1]!;
    const numeroUnico = Number(comPrefixo[2]!);
    if (!Number.isFinite(numeroUnico) || numeroUnico <= 0) return undefined;
    const codigo = numeroUnico < 1000 ? `${prefixo}-${String(numeroUnico).padStart(3, '0')}` : `${prefixo}-${numeroUnico}`;
    return { codigo, numeroUnico };
  }

  const soNumero = limpo.match(/^0*(\d+)$/);
  if (soNumero)
  {
    const numeroUnico = Number(soNumero[1]!);
    if (!Number.isFinite(numeroUnico) || numeroUnico <= 0) return undefined;
    const codigo = numeroUnico < 1000 ? `${prefixoPadrao}-${String(numeroUnico).padStart(3, '0')}` : `${prefixoPadrao}-${numeroUnico}`;
    return { codigo, numeroUnico };
  }

  return undefined;
}

function validarIso(ano: number, mes: number, dia: number): string | undefined
{
  if (ano < 2020 || ano > 2035 || mes < 1 || mes > 12 || dia < 1 || dia > 31) return undefined;
  const iso = isoDe(ano, mes, dia);
  const dt = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(dt.getTime()) || dt.getUTCMonth() + 1 !== mes || dt.getUTCDate() !== dia) return undefined;
  return iso;
}

function parseDataParaIso(bruto: string | undefined, permitirMesAno = false): string | undefined
{
  const valor = (bruto ?? '').trim();
  if (!valor || /^(dd\/mm\/aaaa|--|-|sem data|n\/a)$/i.test(valor)) return undefined;

  const isoDireto = valor.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (isoDireto)
  {
    return validarIso(Number(isoDireto[1]), Number(isoDireto[2]), Number(isoDireto[3]));
  }

  const br = valor.match(/(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})/);
  if (br)
  {
    const ano = Number(br[3]!.length === 2 ? `20${br[3]}` : br[3]!);
    return validarIso(ano, Number(br[2]), Number(br[1]));
  }

  const brTraco = valor.match(/\b(\d{1,2})-(\d{1,2})-(\d{4})\b/);
  if (brTraco)
  {
    return validarIso(Number(brTraco[3]), Number(brTraco[2]), Number(brTraco[1]));
  }

  if (permitirMesAno)
  {
    const norm = semAcento(valor).toLowerCase();
    const mesAno = norm.match(/\b(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\s*[/.-]\s*(\d{2,4})\b/);
    if (mesAno)
    {
      const info = MESES_CURTOS[mesAno[1]!];
      const ano = Number(mesAno[2]!.length === 2 ? `20${mesAno[2]}` : mesAno[2]!);
      if (info) return validarIso(ano, info.mes, info.diaPadrao);
    }
  }

  return undefined;
}

function instanteAbertura(bruto: string): number | undefined
{
  const data = parseDataParaIso(bruto);
  if (!data) return undefined;
  const hora = bruto.match(/(?:T|\s)(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  const [, hh = '00', mm = '00', ss = '00'] = hora ?? [];
  const instante = Date.parse(`${data}T${hh.padStart(2, '0')}:${mm}:${ss}Z`);
  return Number.isFinite(instante) ? instante : undefined;
}

export function parseDuracaoHoras(bruto: string | undefined): { horas?: number; unidade?: 'min' | 'h' | 'd' }
{
  const texto = semAcento((bruto ?? '').trim()).toLowerCase();
  if (!texto || /^(0|0[.,]0+|0\s*min|0\s*h|-|--|n\/a|sem estimativa)$/.test(texto)) return {};

  const hhmm = texto.match(/^(\d{1,3}):(\d{2})$/);
  if (hhmm)
  {
    const h = Number(hhmm[1]) + Number(hhmm[2]) / 60;
    return h > 0 ? { horas: Math.round(h * 10) / 10, unidade: 'h' } : {};
  }

  const comUnidade = texto.match(/(-?\d+(?:[.,]\d+)?)\s*(min|minutos?|h|hs|horas?|d|dias?)\b/);
  if (comUnidade)
  {
    const num = numeroBr(comUnidade[1]!);
    if (!Number.isFinite(num) || num <= 0) return {};
    const un = comUnidade[2]!;
    if (un.startsWith('min'))
    {
      return { horas: Math.max(0.5, Math.round((num / 60) * 10) / 10), unidade: 'min' };
    }
    if (un.startsWith('d'))
    {
      return { horas: Math.round(num * 8 * 10) / 10, unidade: 'd' };
    }
    return { horas: Math.round(num * 10) / 10, unidade: 'h' };
  }

  const puro = numeroBr(texto.replace(/[^\d.,-]/g, ''));
  if (Number.isFinite(puro) && puro > 0)
  {
    return { horas: Math.round(puro * 10) / 10, unidade: 'h' };
  }
  return {};
}

function extrairDiasNivelDificuldade(dificuldadeBruta: string): { nivel?: number; diasMax?: number; horasBase?: number }
{
  const norm = semAcento(dificuldadeBruta).toLowerCase().trim();
  if (!norm) return {};

  const faixaDias = norm.match(/(\d+)\s*a\s*(\d+)\s*dias?\s*uteis/);
  const ateDias = norm.match(/ate\s*(\d+)\s*dias?\s*uteis/);
  const nivelMatch = norm.match(/^(\d)\b|nivel\s*(\d)/);
  const nivel = nivelMatch ? Number(nivelMatch[1] ?? nivelMatch[2]) : undefined;

  let diasMax: number | undefined;
  if (faixaDias) diasMax = Number(faixaDias[2]);
  else if (ateDias) diasMax = Number(ateDias[1]);
  else if (nivel === 1) diasMax = 2;
  else if (nivel === 2) diasMax = 5;
  else if (nivel === 3) diasMax = 10;
  else if (nivel && nivel >= 4) diasMax = 15;

  let horasBase: number | undefined;
  if (nivel === 1) horasBase = 2.5;
  else if (nivel === 2) horasBase = 4.5;
  else if (nivel === 3) horasBase = 7.5;
  else if (nivel && nivel >= 4) horasBase = 10;
  else if (diasMax !== undefined) horasBase = Math.min(10, Math.max(2, arredMeio(diasMax * 0.9)));

  return {
    ...(nivel !== undefined ? { nivel } : {}),
    ...(diasMax !== undefined ? { diasMax } : {}),
    ...(horasBase !== undefined ? { horasBase } : {}),
  };
}

export const horasBaseDaDificuldade = (dificuldade: string): number | undefined => extrairDiasNivelDificuldade(dificuldade).horasBase;

// só o que a pessoa digitou é hora informada; regra e mediana do histórico são conta do Orbis
export const origemHorasDoCard = (card: CardSnapshot): 'informada' | 'estimada' => (card.origemHoras === 'regra' || card.origemHoras === 'historico' ? 'estimada' : 'informada');

function extrairProgressoEtapas(bruto: string, descricao: string): { progresso?: string; fracaoRestante?: number }
{
  const fonte = `${bruto} ${descricao}`;
  const barra = fonte.match(/\b(\d{1,2})\s*\/\s*(\d{1,2})\b/);
  if (barra)
  {
    const feitas = Number(barra[1]);
    const total = Number(barra[2]);
    if (total >= 2 && total <= 30 && feitas <= total)
    {
      const restantes = Math.max(0, total - feitas);
      return {
        progresso: `${feitas}/${total}`,
        fracaoRestante: total > 0 ? restantes / total : 1,
      };
    }
  }
  const porExtenso = semAcento(fonte).match(/\b(\d{1,2})\s+de\s+(\d{1,2})\s+(?:etapas?\s+)?concluidas?/i);
  if (porExtenso)
  {
    const feitas = Number(porExtenso[1]);
    const total = Number(porExtenso[2]);
    if (total >= 2 && feitas <= total)
    {
      return {
        progresso: `${feitas}/${total}`,
        fracaoRestante: (total - feitas) / total,
      };
    }
  }
  return {};
}

interface HistoricoHorasCsv
{
  porChave: Map<string, number>;
  geral?: number;
}

function chaveHistorico(modulo: string, prioridade: string): string
{
  const mod = /suporte/i.test(semAcento(modulo)) ? 'suporte' : 'sistema';
  const p = semAcento(prioridade).toLowerCase();
  let prio = 'p1';
  if (/critica|urgente/.test(p)) prio = 'critica';
  else if (/\balta\b/.test(p)) prio = 'alta';
  else if (/p2|prioridade\s*2|baixa/.test(p)) prio = 'p2';
  return `${mod}|${prio}`;
}

function medianaNumeros(lista: number[]): number | undefined
{
  if (!lista.length) return undefined;
  const ord = [...lista].sort((a, b) => a - b);
  const meio = Math.floor(ord.length / 2);
  return ord.length % 2 === 1 ? ord[meio]! : (ord[meio - 1]! + ord[meio]!) / 2;
}

function normalizarEsforcoHistorico(horasBrutas: number): number
{
  // No CSV do AVANT, "Horas" em demandas resolvidas frequentemente mede horas corridas da abertura ate a conclusao.
  if (horasBrutas <= 12) return Math.max(1, horasBrutas);
  if (horasBrutas <= 32) return arredMeio(Math.max(2.5, horasBrutas * 0.32));
  return arredMeio(Math.min(10, Math.max(3.5, Math.log2(horasBrutas) * 1.45)));
}

export function estimarHorasContextuaisDossie(opcoes: {
  modulo: string;
  prioridade: string;
  titulo: string;
  descricao?: string;
  dificuldade?: string;
  fracaoRestante?: number;
  historico?: HistoricoHorasCsv;
}): number
{
  const infoDif = extrairDiasNivelDificuldade(opcoes.dificuldade ?? '');
  const pNorm = semAcento(opcoes.prioridade).toLowerCase();
  const mNorm = semAcento(opcoes.modulo).toLowerCase();
  const texto = semAcento(`${opcoes.titulo} ${opcoes.descricao ?? ''}`).toLowerCase();

  let base = infoDif.horasBase ?? 3.5;
  if (infoDif.horasBase === undefined)
  {
    if (/suporte/.test(mNorm)) base = /critica|urgente/.test(pNorm) ? 3.0 : 2.0;
    else if (/critica|urgente/.test(pNorm)) base = 6.5;
    else if (/\balta\b/.test(pNorm)) base = 5.0;
    else if (/p2|prioridade\s*2|\bbaixa\b/.test(pNorm)) base = 2.5;
    else base = 3.5;
  }

  let bonusComplexidade = 0;
  const regrasCondicionais = texto.match(/\bse\s+[a-z0-9\s/]+,\s*entao\b/g)?.length ?? 0;
  bonusComplexidade += Math.min(2.5, regrasCondicionais * 0.7);
  if (/\b(api|integracao|octadesk|esocial|proteus|peoplenet|webhook|supabase|staging)\b/.test(texto)) bonusComplexidade += 1.0;
  if (/\b(automatic[oa]|assinatura\s+digital|multiplos\s+cnpjs|dashboard|votacao\s+eletronica|comparativo)\b/.test(texto)) bonusComplexidade += 1.0;
  if (/\b(trocar\s+o\s+local|alterar\s+a\s+fonte|ponto\s+focal|cor\s+do\s+botao|texto\s+simples)\b/.test(texto)) bonusComplexidade -= 1.0;

  let estimada = Math.max(1.0, Math.min(12, base + bonusComplexidade));

  if (opcoes.historico)
  {
    const chave = chaveHistorico(opcoes.modulo, opcoes.prioridade);
    const amostra = opcoes.historico.porChave.get(chave) ?? opcoes.historico.geral;
    if (amostra !== undefined)
    {
      estimada = estimada * 0.65 + amostra * 0.35;
    }
  }

  if (opcoes.fracaoRestante !== undefined && opcoes.fracaoRestante > 0 && opcoes.fracaoRestante < 1)
  {
    estimada = Math.max(1.0, estimada * opcoes.fracaoRestante);
  }

  return Math.max(1.0, arredMeio(estimada));
}

function normalizarModuloEReferencia(
  tipoBruto: string,
  descricaoBruta: string,
  colunaSst: string,
): { modulo: string; referenciaSst?: string }
{
  let sst = limparTexto(colunaSst);
  let tipoLimpo = limparTexto(tipoBruto);

  if (/^SST-\d+$/i.test(tipoLimpo))
  {
    if (!sst) sst = tipoLimpo.toUpperCase();
    tipoLimpo = 'Kitu Sistema';
  }

  if (/^kitusistema$/i.test(tipoLimpo.replace(/\s+/g, ''))) tipoLimpo = 'Kitu Sistema';
  else if (/^suportekitu$/i.test(tipoLimpo.replace(/\s+/g, ''))) tipoLimpo = 'Suporte Kitu';

  if (!sst)
  {
    const match = `${tipoBruto} ${descricaoBruta}`.match(/\b(SST-\d+)\b/i);
    if (match) sst = match[1]!.toUpperCase();
  }

  return {
    modulo: tipoLimpo || 'Kitu Sistema',
    ...(sst ? { referenciaSst: sst.replace(/^SS+T-/i, 'SST-').toUpperCase() } : {}),
  };
}

function extrairInicioContextual(
  inicioColuna: string,
  aberturaColuna: string,
  statusBruto: string,
  situacaoBruta: string,
): string | undefined
{
  const direto = parseDataParaIso(inicioColuna);
  if (direto) return direto;

  const combinado = `${statusBruto} ${situacaoBruta}`;
  const comecaMatch = semAcento(combinado).match(/comeca(?:\s+em)?\s+(\d{1,2}[/.]\d{1,2}[/.]\d{2,4})/);
  if (comecaMatch)
  {
    const dt = parseDataParaIso(comecaMatch[1]);
    if (dt) return dt;
  }

  return parseDataParaIso(aberturaColuna);
}

function extrairVencimentoContextual(opcoes: {
  vencimentoColuna: string;
  descricaoBruta: string;
  modulo: string;
  statusBruto: string;
  situacaoBruta: string;
  dificuldadeBruta: string;
  inicio?: string;
  dataReferencia: string;
  incluirFeriadoRj: boolean;
}): { vencimento?: string; compromissoDezembro: boolean; urgenteDezembro: boolean }
{
  const descNorm = semAcento(opcoes.descricaoBruta);
  const sitNorm = semAcento(`${opcoes.statusBruto} ${opcoes.situacaoBruta}`).toLowerCase();

  const { fimAtual, mesAtual } = periodoDoDossie({ dataReferencia: opcoes.dataReferencia });
  let compromissoDezembro = mesAtual === '2026-12' && /compromisso.*dez\/26|\bdez\/26\b|dezembro\s*(?:de\s*)?2026/i.test(descNorm);
  let urgenteDezembro = false;

  const direto = parseDataParaIso(opcoes.vencimentoColuna, true);
  if (direto && direto > fimAtual) compromissoDezembro = false;
  // sem coluna de prazo, a data planejada (Abertura) vale quando é mais nova que a do texto
  const comPlanejada = (doTexto: string) =>
  {
    const vencimento = dataMaisRecente(opcoes.inicio, doTexto)!;
    return { vencimento, compromissoDezembro: compromissoDezembro && vencimento <= fimAtual, urgenteDezembro };
  };
  if (direto)
  {
    if (direto <= fimAtual && /compromisso|fixada|★|\*/i.test(`${opcoes.vencimentoColuna} ${opcoes.descricaoBruta}`))
    {
      compromissoDezembro = true;
    }
    return { vencimento: direto, compromissoDezembro, urgenteDezembro };
  }

  // Sinais explícitos na descrição ("data fixada em DD/MM/YY", datas explícitas ou mês/ano)
  const sinais = lerSinaisDaDescricao(opcoes.descricaoBruta, opcoes.modulo);
  const temDataDiaMesNaDescricao = /\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/.test(opcoes.descricaoBruta);
  if (sinais.prazo && temDataDiaMesNaDescricao)
  {
    if (sinais.dataFixada && sinais.prazo <= fimAtual) compromissoDezembro = true;
    return comPlanejada(sinais.prazo);
  }

  // Mês/ano explícito na descrição sem dia fixo (ex.: "disponível a partir de DEZ/26", "JAN/27", "FEV/27")
  const mesAnoDesc = descNorm.match(/\b(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\/(\d{2,4})\b/i);
  if (mesAnoDesc)
  {
    const mesIso = parseDataParaIso(`${mesAnoDesc[1]}/${mesAnoDesc[2]}`, true);
    if (mesIso) return comPlanejada(mesIso);
  }

  // Sinais relativos de situação do painel AVANT
  if (/\bvence\s+hoje\b/.test(sitNorm))
  {
    return { vencimento: opcoes.dataReferencia, compromissoDezembro, urgenteDezembro: true };
  }
  if (/\bvence\s+amanha\b/.test(sitNorm))
  {
    return {
      vencimento: somarDiasIsoDossie(opcoes.dataReferencia, 1),
      compromissoDezembro,
      urgenteDezembro: true,
    };
  }
  const atrasoDias = sitNorm.match(/(\d+(?:[.,]\d+)?)\s*d(?:ias?)?\s+de\s+atraso/);
  if (atrasoDias)
  {
    const dias = Math.max(1, Math.round(numeroBr(atrasoDias[1]!)));
    return {
      vencimento: somarDiasIsoDossie(opcoes.dataReferencia, -dias),
      compromissoDezembro,
      urgenteDezembro: true,
    };
  }
  if (/\batrasad[oa]s?\b/.test(sitNorm))
  {
    urgenteDezembro = true;
  }
  if (/vence\s+em\s+(?:ate\s+)?15\s*d/.test(sitNorm))
  {
    urgenteDezembro = true;
  }
  else
  {
    const venceEmDias = sitNorm.match(/vence\s+em\s+(\d{1,2})\s*d/);
    if (venceEmDias)
    {
      const dias = Number(venceEmDias[1]);
      if (dias > 0 && dias <= 30)
      {
        return {
          vencimento: somarDiasIsoDossie(opcoes.dataReferencia, dias),
          compromissoDezembro,
          urgenteDezembro: dias <= 15,
        };
      }
    }
  }

  // Nível de dificuldade + abertura/início recente
  const infoDif = extrairDiasNivelDificuldade(opcoes.dificuldadeBruta);
  if (infoDif.diasMax && opcoes.inicio)
  {
    return {
      vencimento: somarDiasUteisDossie(opcoes.inicio, infoDif.diasMax, opcoes.incluirFeriadoRj),
      compromissoDezembro,
      urgenteDezembro,
    };
  }

  if (opcoes.inicio) return comPlanejada(opcoes.inicio);
  return { compromissoDezembro, urgenteDezembro };
}

function detectarBloqueioExterno(texto: string, status: string, situacao: string, colunaBloqueio: string): string | undefined
{
  const direto = limparTexto(colunaBloqueio);
  if (direto && !/^(nao|não|nenhum|-|n\/a|com_a_gente|equipe interna)$/i.test(semAcento(direto)))
  {
    if (/com_o_cliente/i.test(direto)) return 'Aguardando retorno do cliente';
    if (/com_times_internos/i.test(direto)) return 'Aguardando alinhamento com outro time interno';
    return direto;
  }

  // nome de aba ou botão entre aspas ("Aguardando retorno") não é espera de verdade
  const combinado = `${status} ${situacao} ${texto.replace(/["“”][^"“”\n]{1,80}["“”]/g, ' ')}`;
  const norm = semAcento(combinado);

  if (/aguardando time comercial/i.test(norm)) return 'Aguardando Time Comercial';
  if (/gsh|daiane/i.test(norm)) return 'Aguardando retorno externo (GSH / Daiane)';
  if (/evandro/i.test(norm)) return 'Aguardando alinhamento com Evandro';
  if (/votacao eletronica/i.test(norm) && /⚑|🚩|fora do compromisso|nao consta/i.test(combinado))
  {
    return 'Escopo de votação eletrônica sem definição fechada';
  }
  if (/escopo indefinido|aguardando retorno|bloqueio externo|aguardando cliente|dependencia externa/i.test(norm))
  {
    return 'Aguardando definição ou retorno externo';
  }
  if (/aguardando/i.test(norm) && !/aguardando start/i.test(norm))
  {
    return 'Aguardando insumo externo';
  }
  return undefined;
}

function ehPrioridade1(prioridade: string): boolean
{
  const norm = semAcento(prioridade);
  return /\bp1\b|prioridade\s*1|critica|urgente|alta/i.test(norm) && !/\bp2\b|prioridade\s*2/i.test(norm);
}

function ehPrioridade2OuMenor(prioridade: string): boolean
{
  const norm = semAcento(prioridade);
  if (!norm) return false;
  if (ehPrioridade1(prioridade)) return false;
  return /\bp2\b|prioridade\s*[2-9]|\bmedia\b|\bnormal\b|\bbaixa\b/i.test(norm);
}

function estaEmExecucao(status: string, situacao: string): boolean
{
  const norm = semAcento(`${status} ${situacao}`);
  return /em execucao|em andamento|rodando|homologacao|em revisao|em teste/.test(norm);
}

function detectarVazamentoP2(
  prioridade: string,
  status: string,
  situacao: string,
  vencimento: string | undefined,
  dataReferencia: string,
  ondaColuna?: string,
  periodoFim?: string,
): boolean
{
  const ondaNorm = semAcento(ondaColuna ?? '').toLowerCase();
  const ondaFuturaAvant = /prioridade\s*[2-9]|^[2-9]$/.test(ondaNorm);
  if (!ehPrioridade2OuMenor(prioridade) && !ondaFuturaAvant) return false;
  if (!estaEmExecucao(status, situacao)) return false;
  if (ondaFuturaAvant && !vencimento) return true;
  if (!vencimento) return false;

  if (vencimento > periodoDoDossie({ dataReferencia, parametros: periodoFim ? { periodoFim } : {} }).limite) return true;
  if (periodoFim) return false;
  const diffDias = Math.round((Date.parse(`${vencimento}T12:00:00Z`) - Date.parse(`${dataReferencia}T12:00:00Z`)) / 86_400_000);
  return diffDias >= 45;
}

function diagnosticarAnomaliaData(
  inicio: string | undefined,
  vencimento: string | undefined,
  parametros: ParametrosSimulacao,
): { diasUteis?: number; anomaliaData?: string }
{
  if (!inicio && !vencimento) return {};

  const ini = inicio ?? vencimento!;
  const fim = vencimento ?? inicio!;

  if (fim < ini)
  {
    return {
      diasUteis: 0,
      anomaliaData: `Data final (${formatarDataBrDossie(fim)}) anterior ao início (${formatarDataBrDossie(ini)})`,
    };
  }

  const diasUteis = contarDiasUteisDossie(ini, fim, {
    incluirFeriadoRj: parametros.incluirFeriadoRj,
    regime: parametros.regime,
    considerarRecesso: false,
  });

  const motivoInicio = inicio
    ? descreverDiaNaoUtilBrRj(inicio, { incluirFeriadoRj: parametros.incluirFeriadoRj })
    : undefined;
  const motivoFim = vencimento
    ? descreverDiaNaoUtilBrRj(vencimento, { incluirFeriadoRj: parametros.incluirFeriadoRj })
    : undefined;

  if (diasUteis === 0)
  {
    const motivo = motivoFim ?? motivoInicio ?? 'dia sem expediente';
    return {
      diasUteis: 0,
      anomaliaData: `Agendada em dia sem expediente (${formatarDataBrDossie(fim)}: ${motivo}) com 0 dias úteis`,
    };
  }

  if (ini <= '2027-02-09' && fim >= '2027-02-08')
  {
    return {
      diasUteis,
      anomaliaData: 'Janela atravessa o Carnaval (08 e 09/02/2027)',
    };
  }

  if (motivoFim)
  {
    return {
      diasUteis,
      anomaliaData: `Vencimento cai em dia sem expediente (${formatarDataBrDossie(vencimento)}: ${motivoFim})`,
    };
  }

  if (motivoInicio)
  {
    return {
      diasUteis,
      anomaliaData: `Início marcado em dia sem expediente (${formatarDataBrDossie(inicio)}: ${motivoInicio})`,
    };
  }

  return { diasUteis };
}

function parseOndaExplicita(valor: string | undefined): OndaDossie | undefined
{
  const norm = semAcento(valor ?? '').trim().toLowerCase();
  if (!norm) return undefined;
  if (/estabiliz|infra|staging|onda\s*0/.test(norm)) return 'estabilizacao';
  if (/pausad|vazamento|prioridade\s*[2-9]|^[2-9]$/.test(norm)) return 'pausado_p2';
  if (/espera|bloquei|terceiro/.test(norm)) return 'espera';
  if (/dezembro|dez\/26|onda\s*1\b/.test(norm) && !/^prioridade\s*1$/.test(norm)) return 'dezembro';
  if (/janeiro|jan\/27|onda\s*2\b/.test(norm)) return 'janeiro';
  return undefined;
}

function classificarOndaInicial(opcoes: {
  ondaExplicita?: string;
  codigo: string;
  titulo: string;
  modulo: string;
  prioridade: string;
  status: string;
  situacao: string;
  inicio?: string;
  vencimento?: string;
  bloqueioExterno?: string;
  vazamentoP2: boolean;
  compromissoDezembro: boolean;
  urgenteDezembro?: boolean;
  periodo: PeriodoDossie;
}): OndaDossie
{
  const { fimAtual, inicioSeguinte, limite } = opcoes.periodo;
  const explicita = parseOndaExplicita(opcoes.ondaExplicita);
  if (explicita) return explicita;

  if (opcoes.vazamentoP2) return 'pausado_p2';
  if (opcoes.bloqueioExterno) return 'espera';

  const textoNorm = semAcento(`${opcoes.codigo} ${opcoes.titulo} ${opcoes.modulo}`);
  if (
    /\bDEV-359\b|\bDEV-362\b|\bDEV-383\b/i.test(opcoes.codigo)
    || /\bstaging\b|\bsupabase\b|integridade.*banco|homologacao.*ambiente/.test(textoNorm)
  )
  {
    return 'estabilizacao';
  }

  // Demandas agendadas para depois do período ficam na faixa futura
  if (
    (opcoes.vencimento && opcoes.vencimento > limite)
    || (!opcoes.vencimento && opcoes.inicio && opcoes.inicio > limite)
  )
  {
    return 'pausado_p2';
  }

  const venceDepois = Boolean(opcoes.vencimento && opcoes.vencimento > fimAtual);
  if (
    (!venceDepois && (opcoes.compromissoDezembro || opcoes.urgenteDezembro))
    || (opcoes.vencimento && opcoes.vencimento <= fimAtual)
  )
  {
    return 'dezembro';
  }

  if (opcoes.vencimento && opcoes.vencimento >= inicioSeguinte)
  {
    return 'janeiro';
  }

  if (opcoes.inicio && opcoes.inicio >= inicioSeguinte && opcoes.inicio <= limite)
  {
    return 'janeiro';
  }

  // Sem data futura: demandas em execucao, de suporte ou criticas/altas pertencem ao mes atual
  const prioNorm = semAcento(opcoes.prioridade).toLowerCase();
  const modNorm = semAcento(opcoes.modulo).toLowerCase();
  const emAndamentoAgora = estaEmExecucao(opcoes.status, opcoes.situacao);
  const urgenteSemPrazoFuturo = /critica|urgente|\balta\b/.test(prioNorm) || /suporte/.test(modNorm);

  if (emAndamentoAgora || urgenteSemPrazoFuturo)
  {
    return 'dezembro';
  }

  return 'janeiro';
}

function normalizarResponsavel(bruto: string | undefined): { responsavel: string; semResponsavel: boolean }
{
  const limpo = limparTexto(bruto).replace(/\s+v$/i, '').trim();
  const norm = semAcento(limpo);
  if (!limpo || /^(nao consta|sem responsavel|sem dono|ninguem|-|--|n\/a|a definir)$/i.test(norm))
  {
    return { responsavel: '', semResponsavel: true };
  }
  return { responsavel: limpo, semResponsavel: false };
}

function limparCamposOpcionais(item: ItemDossie): ItemDossie
{
  const saida: ItemDossie = {
    codigo: item.codigo,
    numeroUnico: item.numeroUnico,
    titulo: item.titulo,
    modulo: item.modulo,
    onda: item.onda,
    prioridadeOriginal: item.prioridadeOriginal,
    statusOriginal: item.statusOriginal,
    responsavel: item.responsavel,
  };
  if (item.descricao) saida.descricao = item.descricao;
  if (item.textoPdf) saida.textoPdf = item.textoPdf;
  if (item.inicio) saida.inicio = item.inicio;
  if (item.vencimento) saida.vencimento = item.vencimento;
  if (item.vencimentoOriginal) saida.vencimentoOriginal = item.vencimentoOriginal;
  if (item.horasNominais !== undefined && Number.isFinite(item.horasNominais) && item.horasNominais > 0)
  {
    saida.horasNominais = Math.round(item.horasNominais * 10) / 10;
  }
  if (item.origemHoras) saida.origemHoras = item.origemHoras;
  if (item.bloqueioExterno) saida.bloqueioExterno = item.bloqueioExterno;
  if (item.anomaliaData) saida.anomaliaData = item.anomaliaData;
  if (item.notaDecisao) saida.notaDecisao = item.notaDecisao;
  if (item.diasUteis !== undefined) saida.diasUteis = item.diasUteis;
  if (item.referenciaSst) saida.referenciaSst = item.referenciaSst;
  if (item.situacaoOriginal) saida.situacaoOriginal = item.situacaoOriginal;
  if (item.etapaAtual) saida.etapaAtual = item.etapaAtual;
  if (item.progressoEtapas) saida.progressoEtapas = item.progressoEtapas;
  if (item.semResponsavel) saida.semResponsavel = true;
  if (item.semEstimativa) saida.semEstimativa = true;
  if (item.vazamentoP2) saida.vazamentoP2 = true;
  if (item.compromissoDezembro) saida.compromissoDezembro = true;
  if (item.situacao) saida.situacao = item.situacao;
  if (item.situacao === 'concluida' || (!item.situacao && item.concluida)) saida.concluida = true;
  if (item.prioridadeManual) saida.prioridadeManual = item.prioridadeManual;
  if (item.ondaPlanejada) saida.ondaPlanejada = item.ondaPlanejada;
  if (item.motivoAlocacao) saida.motivoAlocacao = item.motivoAlocacao;
  if (item.nivelEntregaManual) saida.nivelEntregaManual = item.nivelEntregaManual;
  if (item.complexidadeManual) saida.complexidadeManual = item.complexidadeManual;
  if (item.dependeDe?.length) saida.dependeDe = [...new Set(item.dependeDe)].filter((c) => c !== item.codigo);
  return saida;
}

export function recalcularItemDossie(
  item: ItemDossie,
  parametros: ParametrosSimulacao = PARAMETROS_SIMULACAO_PADRAO,
  dataReferencia = '2026-12-10',
): ItemDossie
{
  const diag = diagnosticarAnomaliaData(item.inicio, item.vencimento, parametros);
  const { responsavel, semResponsavel } = normalizarResponsavel(item.responsavel);
  const temHorasValidas = item.horasNominais !== undefined && Number.isFinite(item.horasNominais) && item.horasNominais > 0;
  const semEstimativa = !temHorasValidas || item.origemHoras === 'estimada';
  const horasNominais = temHorasValidas
    ? item.horasNominais
    : estimarHorasContextuaisDossie({
        modulo: item.modulo,
        prioridade: item.prioridadeOriginal,
        titulo: item.titulo,
      });
  const origemHoras: ItemDossie['origemHoras'] = temHorasValidas
    ? (item.origemHoras ?? 'informada')
    : 'estimada';

  const vazamentoP2 = Boolean(
    item.vazamentoP2
    || detectarVazamentoP2(
      item.prioridadeOriginal,
      item.statusOriginal,
      item.situacaoOriginal ?? '',
      item.vencimento,
      dataReferencia,
      undefined,
      parametros.periodoFim,
    ),
  );

  const atualizado: ItemDossie = {
    ...item,
    titulo: limparTexto(item.titulo),
    modulo: limparTexto(item.modulo) || 'Kitu Sistema',
    responsavel,
    horasNominais,
    origemHoras,
    semResponsavel,
    semEstimativa,
    vazamentoP2,
    ...(diag.diasUteis !== undefined ? { diasUteis: diag.diasUteis } : {}),
    ...(diag.anomaliaData ? { anomaliaData: limparTexto(diag.anomaliaData) } : {}),
  };

  if (diag.diasUteis === undefined) delete atualizado.diasUteis;
  if (!diag.anomaliaData) delete atualizado.anomaliaData;
  if (item.notaDecisao) atualizado.notaDecisao = limparTexto(item.notaDecisao);
  if (item.bloqueioExterno) atualizado.bloqueioExterno = limparTexto(item.bloqueioExterno);
  if (item.etapaAtual) atualizado.etapaAtual = limparTexto(item.etapaAtual);

  return limparCamposOpcionais(atualizado);
}

function mesclarItensDuplicados(
  anterior: ItemDossie,
  novo: ItemDossie,
  parametros: ParametrosSimulacao,
  dataReferencia: string,
): ItemDossie
{
  const usarHorasNovo = novo.origemHoras === 'informada'
    || (anterior.origemHoras !== 'informada' && novo.horasNominais !== undefined);
  const horasNominais = usarHorasNovo ? (novo.horasNominais ?? anterior.horasNominais) : anterior.horasNominais;
  const origemHoras = novo.origemHoras === 'informada' || anterior.origemHoras === 'informada'
    ? 'informada'
    : (novo.origemHoras ?? anterior.origemHoras);

  const mesclado: ItemDossie = {
    ...anterior,
    titulo: novo.titulo.length >= anterior.titulo.length ? novo.titulo : anterior.titulo,
    ...((novo.descricao?.length ?? 0) > (anterior.descricao?.length ?? 0) ? { descricao: novo.descricao! } : {}),
    modulo: novo.modulo && novo.modulo !== 'Kitu Sistema' ? novo.modulo : (anterior.modulo || novo.modulo),
    prioridadeOriginal: novo.prioridadeOriginal || anterior.prioridadeOriginal,
    statusOriginal: novo.statusOriginal || anterior.statusOriginal,
    responsavel: ehParaTodos(anterior.responsavel) ? anterior.responsavel : novo.responsavel || anterior.responsavel,
    ...(novo.inicio ?? anterior.inicio ? { inicio: novo.inicio ?? anterior.inicio } : {}),
    ...(novo.vencimento ?? anterior.vencimento ? { vencimento: novo.vencimento ?? anterior.vencimento } : {}),
    ...(horasNominais !== undefined ? { horasNominais } : {}),
    ...(origemHoras ? { origemHoras } : {}),
    ...(novo.bloqueioExterno ?? anterior.bloqueioExterno ? { bloqueioExterno: novo.bloqueioExterno ?? anterior.bloqueioExterno } : {}),
    ...(novo.notaDecisao ?? anterior.notaDecisao ? { notaDecisao: novo.notaDecisao ?? anterior.notaDecisao } : {}),
    ...(novo.referenciaSst ?? anterior.referenciaSst ? { referenciaSst: novo.referenciaSst ?? anterior.referenciaSst } : {}),
    ...(novo.situacaoOriginal ?? anterior.situacaoOriginal ? { situacaoOriginal: novo.situacaoOriginal ?? anterior.situacaoOriginal } : {}),
    ...(novo.etapaAtual ?? anterior.etapaAtual ? { etapaAtual: novo.etapaAtual ?? anterior.etapaAtual } : {}),
    ...(novo.progressoEtapas ?? anterior.progressoEtapas ? { progressoEtapas: novo.progressoEtapas ?? anterior.progressoEtapas } : {}),
    compromissoDezembro: Boolean(anterior.compromissoDezembro || novo.compromissoDezembro),
    onda: novo.onda,
  };
  return recalcularItemDossie(mesclado, parametros, dataReferencia);
}

const LIMITE_DESCRICAO = 4000;

// guarda a descrição só quando ela diz mais do que o título
export function descricaoDoItem(texto: string | undefined, titulo: string): string | undefined
{
  const limpo = (texto ?? '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (limpo.length <= titulo.length) return undefined;
  return limpo.length > LIMITE_DESCRICAO ? `${limpo.slice(0, LIMITE_DESCRICAO).trimEnd()}...` : limpo;
}

export function parseCsvAvantExpandido(
  csvTexto: string,
  opcoes: {
    prefixo?: string;
    parametros?: ParametrosSimulacao;
    dataReferencia?: string;
    incluirConcluidos?: boolean;
  } = {},
): {
  itens: ItemDossie[];
  mapaItens: Record<string, ItemDossie>;
  ordemCodigos: string[];
  resumo: ResumoImportacaoAvant;
  historico?: HistoricoDossie;
}
{
  const parametros = opcoes.parametros ?? PARAMETROS_SIMULACAO_PADRAO;
  const dataReferencia = opcoes.dataReferencia ?? '2026-12-10';
  const periodo = periodoDoDossie({ dataReferencia, parametros });
  const prefixoPadrao = (opcoes.prefixo ?? 'DEV').toUpperCase();
  const textoLimpo = csvTexto.replace(/^\uFEFF/, '');

  const linhasTabela = lerCsv(textoLimpo);
  if (linhasTabela.length < 2)
  {
    return {
      itens: [],
      mapaItens: {},
      ordemCodigos: [],
      resumo: {
        totalLinhas: 0,
        abertosImportados: 0,
        resolvidosIgnorados: 0,
        duplicados: [],
        anomaliasData: 0,
        semResponsavel: 0,
        semEstimativa: 0,
        vazamentosP2: 0,
        bloqueiosExternos: 0,
        horasTotaisAtivas: 0,
        contagemPorOnda: {
          estabilizacao: 0,
          dezembro: 0,
          espera: 0,
          janeiro: 0,
          pausado_p2: 0,
        },
      },
    };
  }

  const [cabecalho, ...linhas] = linhasTabela;
  const cabNorm = cabecalho!.map((c) => semAcento(c.trim()).toLowerCase());

  const acharColuna = (candidatos: string[], regex?: RegExp, excluir?: RegExp): number =>
  {
    for (const nome of candidatos)
    {
      const alvo = semAcento(nome).toLowerCase();
      const idx = cabNorm.findIndex((c) => c === alvo);
      if (idx >= 0) return idx;
    }
    if (regex)
    {
      return cabNorm.findIndex((c) => regex.test(c) && (!excluir || !excluir.test(c)));
    }
    return -1;
  };

  const col = {
    id: acharColuna(['ID', 'Codigo', 'Card', 'Chave'], /^(id|codigo|card|chave)$/),
    tipo: acharColuna(['Tipo', 'Tipo de Demanda', 'Modulo', 'Sistema', 'Projeto'], /\b(tipo|modulo|sistema)\b/),
    abertura: acharColuna(['Abertura', 'Data de Abertura', 'Criado em', 'Data Criacao'], /\babertura\b|criad/),
    descricao: acharColuna(
      ['Descricao', 'O que foi pedido', 'Demanda', 'Titulo', 'Assunto', 'Resumo', 'Item'],
      /descric|o que foi pedido|demanda|titulo|assunto|resumo/,
    ),
    status: acharColuna(['Status', 'Status do Card', 'Estado'], /\bstatus\b|^estado$/),
    prioridade: acharColuna(
      ['Prioridade', 'Prioridade Original', 'Criticidade', 'Prioridade Card'],
      /^prioridade|criticidade/,
      /onda/,
    ),
    responsavel: acharColuna(
      ['Responsavel', 'Responsavel Atual', 'Etapa Atual Quem', 'Dono', 'Executor', 'Atribuido'],
      /responsavel|dono|executor|atribuido/,
    ),
    conclusao: acharColuna(['Conclusao', 'Data de Conclusao', 'Concluido em', 'Resolvido em'], /conclus|concluido|resolvido\s+em/),
    horasEstimadas: acharColuna(
      ['Horas Estimadas', 'Estimativa', 'Estimativa (h)', 'Horas Nominais', 'Horas Planejadas', 'Horas Previstas', 'Esforco'],
      /horas\s*(estimad|nomin|planejad|previst)|estimativa|esforco/,
    ),
    horas: acharColuna(['Horas', 'Tempo Limpo', 'Tempo Total', 'Tempo Rodando', 'Tempo'], /^(horas|tempo|tempo\s+limpo|tempo\s+total)$/),
    dificuldade: acharColuna(['Nivel de Dificuldade', 'Dificuldade', 'Nivel', 'Complexidade'], /dificuldade|complexidade|^nivel\b/),
    etapas: acharColuna(['Etapas', 'Progresso Etapas', 'Progresso'], /^etapas$|^progresso/),
    etapaAtual: acharColuna(['Etapa Atual', 'Etapa'], /^etapa\s*atual$|^etapa$/),
    onda: acharColuna(['Onda/Prioridade', 'Onda', 'Onda Cronograma', 'Faixa', 'Ciclo'], /\bonda\b|^faixa$|^ciclo$/),
    inicio: acharColuna(['Inicio', 'Data Inicio', 'Data de Inicio', 'Inicio Previsto', 'Planejado para', 'Comeca em'], /\binicio\b|planejado\s+para|comeca/),
    vencimento: acharColuna(
      ['Vencimento', 'Venc.', 'Venc', 'Previsao', 'Previsao de Resolucao', 'Previsao de Entrega', 'Prazo', 'Prazo Estimado', 'Data Prevista', 'Data Limite', 'Fim'],
      /vencim|^venc\.?$|previs|prazo|data\s*limite|^fim$/,
    ),
    situacao: acharColuna(['Situacao', 'Situacao Atual', 'Situacao Cronograma', 'Ritmo'], /situac|^ritmo$/),
    sst: acharColuna(['Referencia SST', 'SST', 'Referencia', 'Codigo Externo', 'Item ID'], /\bsst\b|referencia|item\s*id/),
    bloqueio: acharColuna(['Bloqueio', 'Dependencia', 'Espera', 'Impedimento', 'Com Quem'], /bloquei|dependenc|espera|impediment|com\s*quem/),
    nota: acharColuna(['Nota de Decisao', 'Nota', 'Observacao', 'Observacoes', 'Combinado'], /\bnota\b|observac|combinad/),
  };

  const cel = (linha: string[], idx: number): string => (idx >= 0 ? (linha[idx] ?? '').trim() : '');

  // Passagem 1: aprende o esforço típico das demandas já concluídas no mesmo CSV
  const amostrasPorChave = new Map<string, number[]>();
  const todasAmostras: number[] = [];
  const tarefas = new Map<number, TarefaHistorico>();

  for (const linha of linhas)
  {
    const chave = extrairChaveCard(cel(linha, col.id), prefixoPadrao);
    if (!chave) continue;
    const statusBruto = cel(linha, col.status);
    const situacaoBruta = cel(linha, col.situacao);
    const conclusaoData = parseDataParaIso(cel(linha, col.conclusao));
    const jaConcluido = Boolean(conclusaoData) || /resolvido|cancelado|conclu/i.test(semAcento(`${statusBruto} ${situacaoBruta}`));
    const durReal = parseDuracaoHoras(cel(linha, col.horas));
    if (!/cancel/i.test(`${statusBruto} ${situacaoBruta}`))
    {
      tarefas.set(chave.numeroUnico, {
        responsavel: normalizarResponsavel(cel(linha, col.responsavel)).responsavel,
        concluida: jaConcluido,
        horas: durReal.horas,
        tipo: cel(linha, col.tipo),
      });
    }
    if (!jaConcluido) continue;

    const durEst = parseDuracaoHoras(cel(linha, col.horasEstimadas));
    const brutoH = durEst.horas ?? durReal.horas;
    if (!brutoH || brutoH <= 0) continue;

    const esforco = durEst.horas ? Math.min(16, durEst.horas) : normalizarEsforcoHistorico(brutoH);
    const modulo = cel(linha, col.tipo) || 'Kitu Sistema';
    const prioridade = cel(linha, col.prioridade) || 'Prioridade 1';
    const k = chaveHistorico(modulo, prioridade);
    amostrasPorChave.set(k, [...(amostrasPorChave.get(k) ?? []), esforco]);
    todasAmostras.push(esforco);
  }

  const historicoCsv: HistoricoHorasCsv = {
    porChave: new Map(),
    ...(todasAmostras.length >= 3 ? { geral: medianaNumeros(todasAmostras)! } : {}),
  };
  for (const [k, lista] of amostrasPorChave.entries())
  {
    if (lista.length >= 2)
    {
      const med = medianaNumeros(lista);
      if (med !== undefined) historicoCsv.porChave.set(k, med);
    }
  }

  // Passagem 2: importa demandas abertas com contexto completo
  const porNumero = new Map<number, ItemDossie>();
  const concluidoPorNumero = new Map<number, boolean>();
  const aberturaPorNumero = new Map<number, number | undefined>();
  const duplicados: string[] = [];
  let resolvidosIgnorados = 0;

  for (const linha of linhas)
  {
    const idBruto = cel(linha, col.id);
    const chave = extrairChaveCard(idBruto, prefixoPadrao);
    if (!chave) continue;

    const statusOriginal = limparTexto(cel(linha, col.status)) || 'Planejado';
    const situacaoOriginal = limparTexto(cel(linha, col.situacao));
    const conclusaoData = parseDataParaIso(cel(linha, col.conclusao));
    const jaConcluido = Boolean(conclusaoData) || /resolvido|cancelado|conclu/i.test(semAcento(`${statusOriginal} ${situacaoOriginal}`));
    const aberturaAtual = instanteAbertura(cel(linha, col.abertura));

    if (jaConcluido && !opcoes.incluirConcluidos)
    {
      resolvidosIgnorados += 1;
      continue;
    }

    const descricaoBruta = cel(linha, col.descricao);
    const primeiraLinha = descricaoBruta
      .split(/\r?\n/)
      .map((p) => p.replace(/^[•*⚑🚩\s-]+/, '').trim())
      .find(Boolean) ?? '';
    const titulo = limparTexto(tituloDoChamado(primeiraLinha, descricaoBruta) || `Demanda ${chave.codigo}`);
    const { modulo, referenciaSst } = normalizarModuloEReferencia(
      cel(linha, col.tipo),
      descricaoBruta,
      cel(linha, col.sst),
    );
    const prioridadeOriginal = limparTexto(cel(linha, col.prioridade)) || 'Prioridade 1';
    const { responsavel } = normalizarResponsavel(cel(linha, col.responsavel));
    const dificuldadeBruta = cel(linha, col.dificuldade);
    const etapasInfo = extrairProgressoEtapas(cel(linha, col.etapas), descricaoBruta);
    const etapaAtual = limparTexto(cel(linha, col.etapaAtual));

    const inicio = extrairInicioContextual(
      cel(linha, col.inicio),
      cel(linha, col.abertura),
      statusOriginal,
      situacaoOriginal,
    );

    const prazoCtx = extrairVencimentoContextual({
      vencimentoColuna: cel(linha, col.vencimento),
      descricaoBruta,
      modulo,
      statusBruto: statusOriginal,
      situacaoBruta: situacaoOriginal,
      dificuldadeBruta,
      ...(inicio ? { inicio } : {}),
      dataReferencia,
      incluirFeriadoRj: parametros.incluirFeriadoRj,
    });
    const vencimento = prazoCtx.vencimento;

    // Horas: prioriza estimativa explícita; aceita Horas nominais <= 24h; estima com histórico+complexidade quando ausente
    const durExplicita = parseDuracaoHoras(cel(linha, col.horasEstimadas));
    const durColunaHoras = parseDuracaoHoras(cel(linha, col.horas));

    let horasNominais: number | undefined;
    let origemHoras: ItemDossie['origemHoras'] = 'estimada';

    if (durExplicita.horas !== undefined && durExplicita.horas > 0)
    {
      horasNominais = durExplicita.horas;
      origemHoras = 'informada';
    }
    else if (durColunaHoras.horas !== undefined && durColunaHoras.horas > 0 && durColunaHoras.horas <= 24)
    {
      horasNominais = durColunaHoras.horas;
      origemHoras = 'informada';
    }
    else
    {
      horasNominais = estimarHorasContextuaisDossie({
        modulo,
        prioridade: prioridadeOriginal,
        titulo,
        descricao: descricaoBruta,
        dificuldade: dificuldadeBruta,
        ...(etapasInfo.fracaoRestante !== undefined ? { fracaoRestante: etapasInfo.fracaoRestante } : {}),
        historico: historicoCsv,
      });
      origemHoras = 'estimada';
    }

    const bloqueioExterno = detectarBloqueioExterno(
      descricaoBruta,
      statusOriginal,
      situacaoOriginal,
      cel(linha, col.bloqueio),
    );
    const ondaBruta = cel(linha, col.onda);
    const vazamentoP2 = detectarVazamentoP2(
      prioridadeOriginal,
      statusOriginal,
      situacaoOriginal,
      vencimento,
      dataReferencia,
      ondaBruta,
    );

    const onda = classificarOndaInicial({
      ondaExplicita: ondaBruta,
      codigo: chave.codigo,
      titulo,
      modulo,
      prioridade: prioridadeOriginal,
      status: statusOriginal,
      situacao: situacaoOriginal,
      ...(inicio ? { inicio } : {}),
      ...(vencimento ? { vencimento } : {}),
      ...(bloqueioExterno ? { bloqueioExterno } : {}),
      vazamentoP2,
      compromissoDezembro: prazoCtx.compromissoDezembro,
      urgenteDezembro: prazoCtx.urgenteDezembro,
      periodo,
    });

    const notaRaw = limparTexto(cel(linha, col.nota));
    const descricao = jaConcluido ? undefined : descricaoDoItem(descricaoBruta, titulo);

    const itemBruto: ItemDossie = {
      codigo: chave.codigo,
      numeroUnico: chave.numeroUnico,
      titulo,
      ...(descricao ? { descricao } : {}),
      modulo,
      onda,
      prioridadeOriginal,
      statusOriginal,
      responsavel,
      ...(inicio ? { inicio } : {}),
      ...(vencimento ? { vencimento } : {}),
      ...(horasNominais !== undefined ? { horasNominais } : {}),
      origemHoras,
      ...(bloqueioExterno ? { bloqueioExterno } : {}),
      ...(notaRaw ? { notaDecisao: notaRaw } : {}),
      ...(referenciaSst ? { referenciaSst } : {}),
      ...(situacaoOriginal ? { situacaoOriginal } : {}),
      ...(etapaAtual ? { etapaAtual } : {}),
      ...(etapasInfo.progresso ? { progressoEtapas: etapasInfo.progresso } : {}),
      ...(prazoCtx.compromissoDezembro ? { compromissoDezembro: true } : {}),
      ...(vazamentoP2 ? { vazamentoP2: true } : {}),
    };

    const itemFinal = recalcularItemDossie(itemBruto, parametros, dataReferencia);

    const existente = porNumero.get(chave.numeroUnico);
    if (existente)
    {
      duplicados.push(chave.codigo);
      const concluidoExistente = concluidoPorNumero.get(chave.numeroUnico) ?? false;
      const aberturaExistente = aberturaPorNumero.get(chave.numeroUnico);
      if (concluidoExistente !== jaConcluido)
      {
        const sobrevivente = concluidoExistente ? itemFinal : existente;
        porNumero.set(chave.numeroUnico, sobrevivente);
        concluidoPorNumero.set(chave.numeroUnico, false);
        aberturaPorNumero.set(chave.numeroUnico, concluidoExistente ? aberturaAtual : aberturaExistente);
      }
      else
      {
        const novoDevePrevalecer = aberturaAtual === undefined && aberturaExistente === undefined
          ? true
          : aberturaAtual !== undefined && (aberturaExistente === undefined || aberturaAtual >= aberturaExistente);
        const anterior = novoDevePrevalecer ? existente : itemFinal;
        const maisRecente = novoDevePrevalecer ? itemFinal : existente;
        porNumero.set(chave.numeroUnico, mesclarItensDuplicados(anterior, maisRecente, parametros, dataReferencia));
        aberturaPorNumero.set(chave.numeroUnico, novoDevePrevalecer ? aberturaAtual : aberturaExistente);
      }
    }
    else
    {
      porNumero.set(chave.numeroUnico, itemFinal);
      concluidoPorNumero.set(chave.numeroUnico, jaConcluido);
      aberturaPorNumero.set(chave.numeroUnico, aberturaAtual);
    }
  }

  const itens = [...porNumero.values()];
  const mapaItens: Record<string, ItemDossie> = {};
  const ordemCodigos: string[] = [];
  const contagemPorOnda: Record<OndaDossie, number> = {
    estabilizacao: 0,
    dezembro: 0,
    espera: 0,
    janeiro: 0,
    pausado_p2: 0,
  };

  for (const item of itens)
  {
    mapaItens[item.codigo] = item;
    ordemCodigos.push(item.codigo);
    contagemPorOnda[item.onda] += 1;
  }

  const horasTotaisAtivas = Math.round(
    itens.reduce((soma, i) => soma + (i.horasNominais ?? 0), 0) * 10,
  ) / 10;

  const resumo: ResumoImportacaoAvant = {
    totalLinhas: linhas.length,
    abertosImportados: itens.length,
    resolvidosIgnorados,
    duplicados,
    anomaliasData: itens.filter((i) => Boolean(i.anomaliaData)).length,
    semResponsavel: itens.filter((i) => i.semResponsavel).length,
    semEstimativa: itens.filter((i) => i.semEstimativa).length,
    vazamentosP2: itens.filter((i) => i.vazamentoP2).length,
    bloqueiosExternos: itens.filter((i) => Boolean(i.bloqueioExterno)).length,
    horasTotaisAtivas,
    contagemPorOnda,
  };

  const historico = montarHistorico([...tarefas.values()], parametros.metaConfiancaPct);
  return { itens, mapaItens, ordemCodigos, resumo, ...(historico ? { historico } : {}) };
}

export function historicoDosCards(cards: CardSnapshot[], nomePessoa: (id: string | undefined) => string): HistoricoDossie | undefined
{
  return montarHistorico(cards.filter((card) => !/cancel/i.test(card.statusCard ?? '')).map((card) => ({
    responsavel: normalizarResponsavel(nomePessoa(card.responsavelEtapaAtual ?? card.responsaveis[0])).responsavel,
    concluida: estaConcluido(card),
    horas: card.horasAteConcluir,
    tipo: card.sistema ?? '',
  })));
}

export function converterCardsSnapshotParaItensDossie(
  cards: CardSnapshot[],
  pessoas: Pessoa[] = [],
  opcoes: {
    prefixo?: string;
    parametros?: ParametrosSimulacao;
    dataReferencia?: string;
  } = {},
): {
  itens: ItemDossie[];
  mapaItens: Record<string, ItemDossie>;
  ordemCodigos: string[];
  historico?: HistoricoDossie;
}
{
  const parametros = opcoes.parametros ?? PARAMETROS_SIMULACAO_PADRAO;
  const dataReferencia = opcoes.dataReferencia ?? '2026-12-10';
  const periodo = periodoDoDossie({ dataReferencia, parametros });
  const prefixoPadrao = (opcoes.prefixo ?? 'DEV').toUpperCase();
  const porNumero = new Map<number, ItemDossie>();

  const nomePessoa = (idOuNome: string | undefined): string =>
  {
    if (!idOuNome) return '';
    const achada = pessoas.find((p) => p.id === idOuNome || semAcento(p.nome) === semAcento(idOuNome));
    return achada ? achada.nome : idOuNome;
  };

  for (const card of cards)
  {
    if (estaConcluido(card)) continue;
    const chave = extrairChaveCard(card.codigo, prefixoPadrao);
    if (!chave) continue;

    const texto = `${card.titulo ?? ''} ${card.descricaoCompleta ?? ''} ${card.porque ?? ''}`;
    const prioridadeOriginal = limparTexto(card.prioridadeCard)
      || (card.criticidade === 3 ? 'Crítica' : card.criticidade === 2 ? 'Alta' : card.prioridade === 2 ? 'Prioridade 2' : 'Prioridade 1');
    const statusOriginal = limparTexto(card.statusCard) || 'Planejado';
    const situacaoOriginal = limparTexto(card.situacao);
    const respBruto = nomePessoa(card.responsavelEtapaAtual ?? card.responsaveis[0]);
    const { responsavel } = normalizarResponsavel(respBruto);
    const inicio = card.inicio ?? card.planejadoPara ?? card.abertura;
    const vencimento = prazoDoCard(card);

    const horasInformadas = card.horasEstimadas && card.horasEstimadas > 0
      ? card.horasEstimadas
      : (card.horasAteConcluir && card.horasAteConcluir > 0 && card.horasAteConcluir <= 24 ? card.horasAteConcluir : undefined);
    const origemHoras: ItemDossie['origemHoras'] = horasInformadas !== undefined ? origemHorasDoCard(card) : 'estimada';
    const horasNominais = horasInformadas ?? estimarHorasContextuaisDossie({
      modulo: card.sistema ?? 'Kitu Sistema',
      prioridade: prioridadeOriginal,
      titulo: card.titulo ?? chave.codigo,
      descricao: card.descricaoCompleta,
      ...(card.etapasTotal && card.etapasConcluidas !== undefined && card.etapasTotal > 0
        ? { fracaoRestante: Math.max(0.2, (card.etapasTotal - card.etapasConcluidas) / card.etapasTotal) }
        : {}),
    });

    const bloqueioExterno = detectarBloqueioExterno(
      texto,
      statusOriginal,
      situacaoOriginal,
      '',
    );
    const { modulo, referenciaSst } = normalizarModuloEReferencia(card.sistema ?? 'Kitu Sistema', texto, '');
    const compromissoDezembro = Boolean(
      (card.dataFixada && vencimento && vencimento <= periodo.fimAtual)
      || (periodo.mesAtual === '2026-12' && !(vencimento && vencimento > periodo.fimAtual) && /compromisso.*dez\/26|\bdez\/26\b|dezembro\s*2026/i.test(semAcento(texto))),
    );
    const urgenteDezembro = card.situacao === 'atrasado' || card.situacao === 'vence_15_dias';
    const vazamentoP2 = detectarVazamentoP2(prioridadeOriginal, statusOriginal, situacaoOriginal, vencimento, dataReferencia, undefined, parametros.periodoFim);

    const titulo = limparTexto(tituloDoChamado(card.titulo ?? '', card.descricaoCompleta)) || limparTexto(card.assunto) || `Demanda ${chave.codigo}`;
    const descricao = descricaoDoItem(card.descricaoCompleta, titulo);

    const onda = classificarOndaInicial({
      codigo: chave.codigo,
      titulo,
      modulo,
      prioridade: prioridadeOriginal,
      status: statusOriginal,
      situacao: situacaoOriginal,
      ...(inicio ? { inicio } : {}),
      ...(vencimento ? { vencimento } : {}),
      ...(bloqueioExterno ? { bloqueioExterno } : {}),
      vazamentoP2,
      compromissoDezembro,
      urgenteDezembro,
      periodo,
    });

    const progressoEtapas = card.etapasTotal && card.etapasConcluidas !== undefined
      ? `${card.etapasConcluidas}/${card.etapasTotal}`
      : undefined;

    const itemBruto: ItemDossie = {
      codigo: chave.codigo,
      numeroUnico: chave.numeroUnico,
      titulo,
      ...(descricao ? { descricao } : {}),
      modulo,
      onda,
      prioridadeOriginal,
      statusOriginal,
      responsavel,
      ...(inicio ? { inicio } : {}),
      ...(vencimento ? { vencimento } : {}),
      horasNominais,
      origemHoras,
      ...(bloqueioExterno ? { bloqueioExterno } : {}),
      ...(referenciaSst ? { referenciaSst } : {}),
      ...(situacaoOriginal ? { situacaoOriginal } : {}),
      ...(card.etapaAtual ? { etapaAtual: limparTexto(card.etapaAtual) } : {}),
      ...(progressoEtapas ? { progressoEtapas } : {}),
      ...(compromissoDezembro ? { compromissoDezembro: true } : {}),
      ...(vazamentoP2 ? { vazamentoP2: true } : {}),
    };

    const itemFinal = recalcularItemDossie(itemBruto, parametros, dataReferencia);
    const existente = porNumero.get(chave.numeroUnico);
    porNumero.set(
      chave.numeroUnico,
      existente ? mesclarItensDuplicados(existente, itemFinal, parametros, dataReferencia) : itemFinal,
    );
  }

  const itens = [...porNumero.values()];
  const mapaItens: Record<string, ItemDossie> = {};
  const ordemCodigos: string[] = [];
  for (const item of itens)
  {
    mapaItens[item.codigo] = item;
    ordemCodigos.push(item.codigo);
  }
  const historico = historicoDosCards(cards, nomePessoa);
  return { itens, mapaItens, ordemCodigos, ...(historico ? { historico } : {}) };
}

export function criarItensBaselineDevKitu(parametros: ParametrosSimulacao = PARAMETROS_SIMULACAO_PADRAO): {
  itens: ItemDossie[];
  mapaItens: Record<string, ItemDossie>;
  ordemCodigos: string[];
}
{
  const base: Omit<ItemDossie, 'numeroUnico'>[] = [
    {
      codigo: 'DEV-049',
      titulo: 'Ponto focal',
      modulo: 'Kitu Sistema',
      onda: 'dezembro',
      prioridadeOriginal: 'Prioridade 1',
      statusOriginal: 'Planejado',
      situacaoOriginal: 'Atrasado',
      responsavel: 'Douglas Cerqueira',
      inicio: '2026-11-03',
      vencimento: '2026-12-09',
      horasNominais: 1.0,
      origemHoras: 'informada',
      referenciaSst: 'SST-090',
      notaDecisao: 'Fechamento imediato de baixa complexidade.',
    },
    {
      codigo: 'DEV-360',
      titulo: 'Agendamento confidencial',
      modulo: 'Kitu Sistema',
      onda: 'dezembro',
      prioridadeOriginal: 'Prioridade 1',
      statusOriginal: 'Planejado',
      situacaoOriginal: 'Atrasado',
      responsavel: 'Mariana Coutinho',
      inicio: '2026-12-07',
      vencimento: '2026-12-09',
      horasNominais: 3.5,
      origemHoras: 'informada',
      notaDecisao: 'Concorre diretamente com a fila crítica da Mariana.',
    },
    {
      codigo: 'DEV-343',
      titulo: 'Criação do agendamento automático',
      modulo: 'Kitu Sistema',
      onda: 'dezembro',
      prioridadeOriginal: 'Prioridade 1 (Crítica)',
      statusOriginal: 'Em andamento',
      situacaoOriginal: 'Vence hoje',
      responsavel: 'Mariana Coutinho',
      inicio: '2026-11-26',
      vencimento: '2026-12-10',
      horasNominais: 7.5,
      origemHoras: 'informada',
      compromissoDezembro: true,
      notaDecisao: 'Entrega crítica prioritária de dezembro.',
    },
    {
      codigo: 'DEV-331',
      titulo: 'Refatorar (Kitu Sistema)',
      modulo: 'Kitu Sistema',
      onda: 'dezembro',
      prioridadeOriginal: 'Prioridade 1',
      statusOriginal: 'Planejado',
      situacaoOriginal: 'Vence hoje',
      responsavel: 'Douglas Cerqueira',
      inicio: '2026-12-02',
      vencimento: '2026-12-10',
      horasNominais: 3.0,
      origemHoras: 'informada',
      notaDecisao: 'Candidata a ajuste de prazo para janeiro sem impacto comercial.',
    },
    {
      codigo: 'DEV-045',
      titulo: 'Vacina: módulo com dashboard',
      modulo: 'Kitu Sistema',
      onda: 'dezembro',
      prioridadeOriginal: 'Prioridade 1',
      statusOriginal: 'Planejado',
      situacaoOriginal: 'Vence amanhã',
      responsavel: 'Douglas Cerqueira',
      inicio: '2026-11-03',
      vencimento: '2026-12-11',
      horasNominais: 3.0,
      origemHoras: 'informada',
      referenciaSst: 'SST-124',
      compromissoDezembro: true,
      notaDecisao: 'Compromisso comercial confirmado para dezembro.',
    },
    {
      codigo: 'DEV-205',
      titulo: 'Área eSocial no Portal do cliente',
      modulo: 'Kitu Sistema',
      onda: 'dezembro',
      prioridadeOriginal: 'Prioridade 1',
      statusOriginal: 'Planejado',
      situacaoOriginal: 'Vence amanhã',
      responsavel: 'Rodrigo Cinelli',
      inicio: '2026-11-21',
      vencimento: '2026-12-11',
      horasNominais: 2.0,
      origemHoras: 'informada',
      compromissoDezembro: true,
    },
    {
      codigo: 'DEV-374',
      titulo: 'Troca do e-mail',
      modulo: 'Kitu Sistema',
      onda: 'dezembro',
      prioridadeOriginal: 'Prioridade 1 (Crítica)',
      statusOriginal: 'Planejado',
      situacaoOriginal: 'Vence amanhã',
      responsavel: 'Rodrigo Cinelli',
      inicio: '2026-12-07',
      vencimento: '2026-12-11',
      horasNominais: 4.0,
      origemHoras: 'informada',
      compromissoDezembro: true,
      notaDecisao: 'Entrega crítica de infraestrutura.',
    },
    {
      codigo: 'DEV-112',
      titulo: 'Resultado exames (FICHA)',
      modulo: 'Kitu Sistema',
      onda: 'dezembro',
      prioridadeOriginal: 'Prioridade 1',
      statusOriginal: 'Novo',
      situacaoOriginal: 'Vence em 15d',
      responsavel: '',
      inicio: '2026-12-14',
      vencimento: '2026-12-17',
      horasNominais: 3.0,
      origemHoras: 'informada',
      notaDecisao: 'Sem responsável atribuído; avaliar alocação para o Douglas.',
    },
    {
      codigo: 'DEV-043',
      titulo: 'Acidente Biológico: cadastro',
      modulo: 'Kitu Sistema',
      onda: 'espera',
      prioridadeOriginal: 'Prioridade 1',
      statusOriginal: 'Planejado',
      situacaoOriginal: 'Vence em 15d',
      responsavel: 'Rodrigo Cinelli',
      inicio: '2026-11-03',
      vencimento: '2026-12-21',
      horasNominais: 4.0,
      origemHoras: 'informada',
      referenciaSst: 'SST-125',
      bloqueioExterno: 'Aguardando dados da GSH / Daiane',
    },
    {
      codigo: 'DEV-020',
      titulo: 'Lançamento automático múltiplos CNPJs',
      modulo: 'Kitu Sistema',
      onda: 'janeiro',
      prioridadeOriginal: 'Prioridade 1',
      statusOriginal: 'Em execução',
      situacaoOriginal: 'Em execução',
      responsavel: 'Mariana Coutinho',
      inicio: '2026-11-23',
      vencimento: '2027-01-15',
      horasNominais: 5.5,
      origemHoras: 'informada',
    },
    {
      codigo: 'DEV-176',
      titulo: 'Octadesk API WhatsApp pós-atendimento',
      modulo: 'Kitu Sistema',
      onda: 'janeiro',
      prioridadeOriginal: 'Prioridade 1',
      statusOriginal: 'Planejado',
      situacaoOriginal: 'A iniciar',
      responsavel: 'Mariana Coutinho',
      inicio: '2026-12-15',
      vencimento: '2027-01-26',
      horasNominais: 6.0,
      origemHoras: 'informada',
    },
    {
      codigo: 'DEV-027',
      titulo: 'Davita: Anexar resultado exame ao kit',
      modulo: 'Kitu Sistema',
      onda: 'janeiro',
      prioridadeOriginal: 'Prioridade 1',
      statusOriginal: 'Planejado',
      situacaoOriginal: 'A iniciar',
      responsavel: '',
      inicio: '2027-01-01',
      vencimento: '2027-01-01',
      notaDecisao: 'Corrigir agenda marcada no feriado de 01/01/2027.',
    },
    {
      codigo: 'DEV-082',
      titulo: 'Cartão CNPJ',
      modulo: 'Kitu Sistema',
      onda: 'janeiro',
      prioridadeOriginal: 'Prioridade 1',
      statusOriginal: 'Planejado',
      situacaoOriginal: 'A iniciar',
      responsavel: '',
      inicio: '2027-01-04',
      vencimento: '2027-01-05',
      referenciaSst: 'SST-103',
    },
    {
      codigo: 'DEV-366',
      titulo: 'Planejar Kitu para clínicas',
      modulo: 'Kitu Sistema',
      onda: 'janeiro',
      prioridadeOriginal: 'Prioridade 1',
      statusOriginal: 'Planejado',
      situacaoOriginal: 'A iniciar',
      responsavel: '',
      inicio: '2027-01-04',
      vencimento: '2027-01-06',
    },
    {
      codigo: 'DEV-059',
      titulo: 'Pedido de serviço',
      modulo: 'Kitu Sistema',
      onda: 'janeiro',
      prioridadeOriginal: 'Prioridade 1',
      statusOriginal: 'Planejado',
      situacaoOriginal: 'A iniciar',
      responsavel: '',
      inicio: '2027-01-07',
      vencimento: '2027-01-15',
      referenciaSst: 'SST-083',
    },
    {
      codigo: 'DEV-109',
      titulo: 'Painel de atendimento (Proteus)',
      modulo: 'Kitu Sistema',
      onda: 'janeiro',
      prioridadeOriginal: 'Prioridade 1',
      statusOriginal: 'Planejado',
      situacaoOriginal: 'A iniciar',
      responsavel: '',
      inicio: '2027-01-08',
      vencimento: '2027-01-29',
    },
    {
      codigo: 'DEV-108',
      titulo: 'Assinatura digital ASO pelos médicos',
      modulo: 'Kitu Sistema',
      onda: 'janeiro',
      prioridadeOriginal: 'Prioridade 1',
      statusOriginal: 'Planejado',
      situacaoOriginal: 'A iniciar',
      responsavel: '',
      inicio: '2027-01-11',
      vencimento: '2027-01-25',
    },
    {
      codigo: 'DEV-062',
      titulo: 'Cadastro da empresa',
      modulo: 'Kitu Sistema',
      onda: 'janeiro',
      prioridadeOriginal: 'Prioridade 1',
      statusOriginal: 'Planejado',
      situacaoOriginal: 'A iniciar',
      responsavel: '',
      inicio: '2027-01-22',
      vencimento: '2027-01-25',
      referenciaSst: 'SST-051',
    },
    {
      codigo: 'DEV-007',
      titulo: 'Octadesk no Kitu via API',
      modulo: 'Kitu Sistema',
      onda: 'pausado_p2',
      prioridadeOriginal: 'Prioridade 2',
      statusOriginal: 'Em execução',
      situacaoOriginal: 'Em execução',
      responsavel: 'Rodrigo Cinelli',
      inicio: '2026-10-19',
      vencimento: '2027-02-01',
      horasNominais: 2.5,
      origemHoras: 'informada',
      vazamentoP2: true,
    },
    {
      codigo: 'DEV-148',
      titulo: 'Copiar contratos (Peoplenet)',
      modulo: 'Kitu Sistema',
      onda: 'pausado_p2',
      prioridadeOriginal: 'Prioridade 2',
      statusOriginal: 'Em execução',
      situacaoOriginal: 'Em execução',
      responsavel: 'Rodrigo Cinelli',
      inicio: '2026-11-09',
      vencimento: '2027-03-12',
      horasNominais: 4.0,
      origemHoras: 'informada',
      bloqueioExterno: 'Aguardando alinhamento com Evandro',
      vazamentoP2: true,
    },
    {
      codigo: 'DEV-204',
      titulo: 'ASO com data do agendamento',
      modulo: 'Kitu Sistema',
      onda: 'pausado_p2',
      prioridadeOriginal: 'Prioridade 2',
      statusOriginal: 'Em execução',
      situacaoOriginal: 'Em execução',
      responsavel: 'Rodrigo Cinelli',
      inicio: '2026-11-16',
      vencimento: '2027-03-19',
      horasNominais: 0.5,
      origemHoras: 'informada',
      vazamentoP2: true,
    },
  ];

  const itens: ItemDossie[] = [];
  const mapaItens: Record<string, ItemDossie> = {};
  const ordemCodigos: string[] = [];

  for (const raw of base)
  {
    const chave = extrairChaveCard(raw.codigo)!;
    const item = recalcularItemDossie(
      {
        ...raw,
        codigo: chave.codigo,
        numeroUnico: chave.numeroUnico,
      },
      parametros,
      '2026-12-10',
    );
    itens.push(item);
    mapaItens[item.codigo] = item;
    ordemCodigos.push(item.codigo);
  }

  return { itens, mapaItens, ordemCodigos };
}
