import { estaConcluido, lerCsv, numeroBr, semAcento, type CardSnapshot, type Pessoa } from '@supervisao/core';
import { higienizarTextoPdf } from '../pdfHigiene.ts';
import {
  PARAMETROS_SIMULACAO_PADRAO,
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

const pad2 = (n: number): string => String(n).padStart(2, '0');
const isoDe = (ano: number, mes: number, dia: number): string => `${ano}-${pad2(mes)}-${pad2(dia)}`;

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

function diasExcluidosRegimeDezembro(ano: number, regime: ParametrosSimulacao['regime']): { inicio?: string; fim?: string; avulsos: Set<string>; motivoPorDia: Map<string, string> }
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

export function descreverDiaNaoUtilBrRj(
  iso: string,
  opcoes: { incluirFeriadoRj?: boolean; regime?: ParametrosSimulacao['regime'] } = {},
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

  return undefined;
}

export function contarDiasUteisDossie(
  inicioIso: string,
  fimIso: string,
  opcoes: {
    incluirFeriadoRj?: boolean;
    regime?: ParametrosSimulacao['regime'];
    considerarRecesso?: boolean;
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
    });
    if (!motivo) total += 1;
    atual = somarDiasIsoDossie(atual, 1);
  }
  return total;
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

  return contarDiasUteisDossie(inicio, fim, {
    incluirFeriadoRj: parametros.incluirFeriadoRj,
    regime: parametros.regime,
    considerarRecesso: mes === 12,
  });
}

export function formatarDataBrDossie(iso: string | undefined): string
{
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

export function extrairChaveCard(codigoBruto: string, prefixoPadrao = 'DEV'): { codigo: string; numeroUnico: number } | undefined
{
  const limpo = codigoBruto.trim().toUpperCase();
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

function parseDataParaIso(bruto: string | undefined): string | undefined
{
  const valor = (bruto ?? '').trim();
  if (!valor) return undefined;

  const isoDireto = valor.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (isoDireto) return `${isoDireto[1]}-${isoDireto[2]}-${isoDireto[3]}`;

  const br = valor.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/);
  if (br)
  {
    const ano = br[3]!.length === 2 ? `20${br[3]}` : br[3]!;
    return `${ano}-${pad2(Number(br[2]))}-${pad2(Number(br[1]))}`;
  }
  return undefined;
}

function detectarBloqueioExterno(texto: string, status: string, situacao: string, colunaBloqueio: string): string | undefined
{
  const direto = limparTexto(colunaBloqueio);
  if (direto && !/^(nao|não|nenhum|-|n\/a)$/i.test(direto)) return direto;

  const combinado = `${status} ${situacao} ${texto}`;
  const norm = semAcento(combinado);

  if (/aguardando time comercial/i.test(norm)) return 'Aguardando Time Comercial';
  if (/gsh|daiane/i.test(norm)) return 'Aguardando retorno externo (GSH / Daiane)';
  if (/evandro/i.test(norm)) return 'Aguardando alinhamento com Evandro';
  if (/votacao eletronica/i.test(norm) && /⚑|🚩|fora do compromisso|nao consta/i.test(combinado))
  {
    return 'Escopo de votação eletrônica sem definição fechada';
  }
  if (/⚑|🚩/.test(combinado) || /escopo indefinido|aguardando retorno|bloqueio externo|aguardando cliente|dependencia externa/i.test(norm))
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
  return /\bp1\b|prioridade\s*1|critica|alta/i.test(norm) && !/\bp2\b|prioridade\s*2/i.test(norm);
}

function ehPrioridade2OuMenor(prioridade: string): boolean
{
  const norm = semAcento(prioridade);
  if (!norm) return false;
  if (ehPrioridade1(prioridade)) return false;
  return /\bp2\b|prioridade\s*2|\bmedia\b|\bnormal\b|\bbaixa\b/i.test(norm);
}

function estaEmExecucao(status: string, situacao: string): boolean
{
  const norm = semAcento(`${status} ${situacao}`);
  return /em execucao|em andamento|rodando/.test(norm);
}

function detectarVazamentoP2(
  prioridade: string,
  status: string,
  situacao: string,
  vencimento: string | undefined,
  dataReferencia: string,
): boolean
{
  if (!ehPrioridade2OuMenor(prioridade)) return false;
  if (!estaEmExecucao(status, situacao)) return false;
  if (!vencimento) return false;

  if (vencimento >= '2027-02-01') return true;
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
  const norm = semAcento(valor ?? '').trim();
  if (!norm) return undefined;
  if (/estabiliz|infra|staging|onda\s*0/.test(norm)) return 'estabilizacao';
  if (/pausad|vazamento/.test(norm)) return 'pausado_p2';
  if (/espera|bloquei|terceiro/.test(norm)) return 'espera';
  if (/dezembro|dez\/26|onda\s*1/.test(norm)) return 'dezembro';
  if (/janeiro|jan\/27|onda\s*2/.test(norm)) return 'janeiro';
  return undefined;
}

function classificarOndaInicial(opcoes: {
  ondaExplicita?: string;
  codigo: string;
  titulo: string;
  modulo: string;
  vencimento?: string;
  bloqueioExterno?: string;
  vazamentoP2: boolean;
  compromissoDezembro: boolean;
}): OndaDossie
{
  const explicita = parseOndaExplicita(opcoes.ondaExplicita);
  if (explicita) return explicita;

  if (opcoes.vazamentoP2) return 'pausado_p2';
  if (opcoes.bloqueioExterno) return 'espera';

  const textoNorm = semAcento(`${opcoes.codigo} ${opcoes.titulo} ${opcoes.modulo}`);
  if (/\bDEV-359\b|\bDEV-362\b|\bDEV-383\b/i.test(opcoes.codigo) || /\bstaging\b|\bsupabase\b|integridade.*banco/.test(textoNorm))
  {
    return 'estabilizacao';
  }

  if (opcoes.compromissoDezembro || (opcoes.vencimento && opcoes.vencimento <= '2026-12-31'))
  {
    return 'dezembro';
  }

  return 'janeiro';
}

function extrairReferenciaSst(texto: string, colunaSst: string): string | undefined
{
  const direto = limparTexto(colunaSst);
  if (direto) return direto;
  const match = texto.match(/\b(SST-\d+)\b/i);
  return match ? match[1]!.toUpperCase() : undefined;
}

function normalizarResponsavel(bruto: string | undefined): { responsavel: string; semResponsavel: boolean }
{
  const limpo = limparTexto(bruto);
  const norm = semAcento(limpo);
  if (!limpo || /^(nao consta|sem responsavel|sem dono|ninguem|-|n\/a)$/i.test(norm))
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
  if (item.inicio) saida.inicio = item.inicio;
  if (item.vencimento) saida.vencimento = item.vencimento;
  if (item.horasNominais !== undefined && Number.isFinite(item.horasNominais) && item.horasNominais > 0)
  {
    saida.horasNominais = Math.round(item.horasNominais * 10) / 10;
  }
  if (item.bloqueioExterno) saida.bloqueioExterno = item.bloqueioExterno;
  if (item.anomaliaData) saida.anomaliaData = item.anomaliaData;
  if (item.notaDecisao) saida.notaDecisao = item.notaDecisao;
  if (item.diasUteis !== undefined) saida.diasUteis = item.diasUteis;
  if (item.referenciaSst) saida.referenciaSst = item.referenciaSst;
  if (item.situacaoOriginal) saida.situacaoOriginal = item.situacaoOriginal;
  if (item.semResponsavel) saida.semResponsavel = true;
  if (item.semEstimativa) saida.semEstimativa = true;
  if (item.vazamentoP2) saida.vazamentoP2 = true;
  if (item.compromissoDezembro) saida.compromissoDezembro = true;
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
  const semEstimativa = !(item.horasNominais !== undefined && Number.isFinite(item.horasNominais) && item.horasNominais > 0);
  const vazamentoP2 = detectarVazamentoP2(
    item.prioridadeOriginal,
    item.statusOriginal,
    item.situacaoOriginal ?? '',
    item.vencimento,
    dataReferencia,
  );

  const atualizado: ItemDossie = {
    ...item,
    titulo: limparTexto(item.titulo),
    modulo: limparTexto(item.modulo) || 'Kitu Sistema',
    responsavel,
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

  return limparCamposOpcionais(atualizado);
}

function mesclarItensDuplicados(anterior: ItemDossie, novo: ItemDossie, parametros: ParametrosSimulacao, dataReferencia: string): ItemDossie
{
  const mesclado: ItemDossie = {
    ...anterior,
    titulo: novo.titulo.length >= anterior.titulo.length ? novo.titulo : anterior.titulo,
    modulo: novo.modulo && novo.modulo !== 'Kitu Sistema' ? novo.modulo : (anterior.modulo || novo.modulo),
    prioridadeOriginal: novo.prioridadeOriginal || anterior.prioridadeOriginal,
    statusOriginal: novo.statusOriginal || anterior.statusOriginal,
    responsavel: novo.responsavel || anterior.responsavel,
    inicio: novo.inicio ?? anterior.inicio,
    vencimento: novo.vencimento ?? anterior.vencimento,
    horasNominais: novo.horasNominais ?? anterior.horasNominais,
    bloqueioExterno: novo.bloqueioExterno ?? anterior.bloqueioExterno,
    notaDecisao: novo.notaDecisao ?? anterior.notaDecisao,
    referenciaSst: novo.referenciaSst ?? anterior.referenciaSst,
    situacaoOriginal: novo.situacaoOriginal ?? anterior.situacaoOriginal,
    compromissoDezembro: Boolean(anterior.compromissoDezembro || novo.compromissoDezembro),
    onda: novo.onda,
  };
  return recalcularItemDossie(mesclado, parametros, dataReferencia);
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
}
{
  const parametros = opcoes.parametros ?? PARAMETROS_SIMULACAO_PADRAO;
  const dataReferencia = opcoes.dataReferencia ?? '2026-12-10';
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
      },
    };
  }

  const [cabecalho, ...linhas] = linhasTabela;
  const acharColuna = (candidatos: string[], regex?: RegExp): number =>
  {
    for (const nome of candidatos)
    {
      const idx = cabecalho!.findIndex((c) => semAcento(c.trim()) === semAcento(nome));
      if (idx >= 0) return idx;
    }
    if (regex) return cabecalho!.findIndex((c) => regex.test(semAcento(c.trim())));
    return -1;
  };

  const col = {
    id: acharColuna(['ID', 'Codigo', 'Card'], /^(id|codigo|card)$/),
    tipo: acharColuna(['Tipo', 'Modulo', 'Sistema'], /tipo|modulo|sistema/),
    abertura: acharColuna(['Abertura', 'Criado em']),
    descricao: acharColuna(['Descricao', 'Demanda', 'Titulo'], /descric|demanda|titulo/),
    status: acharColuna(['Status'], /\bstatus\b/),
    prioridade: acharColuna(['Prioridade', 'Prioridade Original'], /^prioridade/),
    responsavel: acharColuna(['Responsavel', 'Dono'], /responsavel|dono/),
    conclusao: acharColuna(['Conclusao', 'Concluido em'], /conclus|concluido/),
    horas: acharColuna(['Horas', 'Horas Nominais', 'Estimativa'], /\bhoras\b|estimativa/),
    onda: acharColuna(['Onda/Prioridade', 'Onda', 'Faixa'], /onda/),
    inicio: acharColuna(['Inicio', 'Data Inicio', 'Data de Inicio'], /\binicio\b/),
    vencimento: acharColuna(['Vencimento', 'Previsao', 'Prazo', 'Data Prevista'], /vencim|previs|prazo/),
    situacao: acharColuna(['Situacao', 'Situacao Atual'], /situac/),
    sst: acharColuna(['Referencia SST', 'SST', 'Referencia'], /\bsst\b|referencia/),
    bloqueio: acharColuna(['Bloqueio', 'Dependencia', 'Espera'], /bloquei|dependenc|espera/),
    nota: acharColuna(['Nota de Decisao', 'Nota', 'Observacao'], /nota|observa/),
  };

  const cel = (linha: string[], idx: number): string => (idx >= 0 ? (linha[idx] ?? '').trim() : '');

  const porNumero = new Map<number, ItemDossie>();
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

    if (jaConcluido && !opcoes.incluirConcluidos)
    {
      resolvidosIgnorados += 1;
      continue;
    }

    const descricaoBruta = cel(linha, col.descricao);
    const primeiraLinha = descricaoBruta.split(/\r?\n/).map((p) => p.trim()).find(Boolean) ?? '';
    const titulo = limparTexto(primeiraLinha || `Demanda ${chave.codigo}`);
    const modulo = limparTexto(cel(linha, col.tipo)) || 'Kitu Sistema';
    const prioridadeOriginal = limparTexto(cel(linha, col.prioridade)) || 'Prioridade 1';
    const { responsavel } = normalizarResponsavel(cel(linha, col.responsavel));
    const inicio = parseDataParaIso(cel(linha, col.inicio)) ?? parseDataParaIso(cel(linha, col.abertura));
    const vencimento = parseDataParaIso(cel(linha, col.vencimento));
    const horasBruto = cel(linha, col.horas);
    const horasParse = horasBruto ? numeroBr(horasBruto.replace(/[^\d.,-]/g, '')) : Number.NaN;
    const horasNominais = Number.isFinite(horasParse) && horasParse > 0 ? horasParse : undefined;
    const bloqueioExterno = detectarBloqueioExterno(descricaoBruta, statusOriginal, situacaoOriginal, cel(linha, col.bloqueio));
    const referenciaSst = extrairReferenciaSst(descricaoBruta, cel(linha, col.sst));
    const compromissoDezembro = /compromisso.*dez\/26|\bdez\/26\b|dezembro\s*2026/i.test(semAcento(descricaoBruta));
    const vazamentoP2 = detectarVazamentoP2(prioridadeOriginal, statusOriginal, situacaoOriginal, vencimento, dataReferencia);

    const onda = classificarOndaInicial({
      ondaExplicita: cel(linha, col.onda),
      codigo: chave.codigo,
      titulo,
      modulo,
      ...(vencimento ? { vencimento } : {}),
      ...(bloqueioExterno ? { bloqueioExterno } : {}),
      vazamentoP2,
      compromissoDezembro,
    });

    const notaRaw = limparTexto(cel(linha, col.nota));

    const itemBruto: ItemDossie = {
      codigo: chave.codigo,
      numeroUnico: chave.numeroUnico,
      titulo,
      modulo,
      onda,
      prioridadeOriginal,
      statusOriginal,
      responsavel,
      ...(inicio ? { inicio } : {}),
      ...(vencimento ? { vencimento } : {}),
      ...(horasNominais !== undefined ? { horasNominais } : {}),
      ...(bloqueioExterno ? { bloqueioExterno } : {}),
      ...(notaRaw ? { notaDecisao: notaRaw } : {}),
      ...(referenciaSst ? { referenciaSst } : {}),
      ...(situacaoOriginal ? { situacaoOriginal } : {}),
      ...(compromissoDezembro ? { compromissoDezembro: true } : {}),
    };

    const itemFinal = recalcularItemDossie(itemBruto, parametros, dataReferencia);

    const existente = porNumero.get(chave.numeroUnico);
    if (existente)
    {
      duplicados.push(chave.codigo);
      porNumero.set(chave.numeroUnico, mesclarItensDuplicados(existente, itemFinal, parametros, dataReferencia));
    }
    else
    {
      porNumero.set(chave.numeroUnico, itemFinal);
    }
  }

  const itens = [...porNumero.values()];
  const mapaItens: Record<string, ItemDossie> = {};
  const ordemCodigos: string[] = [];
  for (const item of itens)
  {
    mapaItens[item.codigo] = item;
    ordemCodigos.push(item.codigo);
  }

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
  };

  return { itens, mapaItens, ordemCodigos, resumo };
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
}
{
  const parametros = opcoes.parametros ?? PARAMETROS_SIMULACAO_PADRAO;
  const dataReferencia = opcoes.dataReferencia ?? '2026-12-10';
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
    const prioridadeOriginal = limparTexto(card.prioridadeCard) || (card.prioridade === 1 || card.criticidade === 1 ? 'Prioridade 1' : 'Prioridade 2');
    const statusOriginal = limparTexto(card.statusCard) || 'Planejado';
    const situacaoOriginal = limparTexto(card.situacao);
    const respBruto = nomePessoa(card.responsavelEtapaAtual ?? card.responsaveis[0]);
    const { responsavel } = normalizarResponsavel(respBruto);
    const inicio = card.inicio ?? card.abertura;
    const vencimento = card.vencimento ?? card.previsao;
    const horasNominais = card.horasEstimadas ?? card.horasAteConcluir;
    const bloqueioExterno = detectarBloqueioExterno(texto, statusOriginal, situacaoOriginal, (card.avisosLeitura ?? []).join(', '));
    const referenciaSst = extrairReferenciaSst(texto, '');
    const compromissoDezembro = /compromisso.*dez\/26|\bdez\/26\b|dezembro\s*2026/i.test(semAcento(texto));
    const vazamentoP2 = detectarVazamentoP2(prioridadeOriginal, statusOriginal, situacaoOriginal, vencimento, dataReferencia);

    const titulo = limparTexto(card.titulo) || limparTexto(card.assunto) || `Demanda ${chave.codigo}`;
    const modulo = limparTexto(card.sistema) || 'Kitu Sistema';

    const onda = classificarOndaInicial({
      codigo: chave.codigo,
      titulo,
      modulo,
      ...(vencimento ? { vencimento } : {}),
      ...(bloqueioExterno ? { bloqueioExterno } : {}),
      vazamentoP2,
      compromissoDezembro,
    });

    const itemBruto: ItemDossie = {
      codigo: chave.codigo,
      numeroUnico: chave.numeroUnico,
      titulo,
      modulo,
      onda,
      prioridadeOriginal,
      statusOriginal,
      responsavel,
      ...(inicio ? { inicio } : {}),
      ...(vencimento ? { vencimento } : {}),
      ...(horasNominais !== undefined ? { horasNominais } : {}),
      ...(bloqueioExterno ? { bloqueioExterno } : {}),
      ...(referenciaSst ? { referenciaSst } : {}),
      ...(situacaoOriginal ? { situacaoOriginal } : {}),
      ...(compromissoDezembro ? { compromissoDezembro: true } : {}),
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
  return { itens, mapaItens, ordemCodigos };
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
