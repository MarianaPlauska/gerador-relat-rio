import { agoraLocal, estaConcluido, somarDias, type CardSnapshot } from '@supervisao/core';
import type { Dados, GovernancaSemana } from '../armazenamento.ts';
import { carregarGitMd, type ItemGitMd } from '../correlacao/motorCorrelacao.ts';
import { emAndamento } from '../fluxo/motorFluxo.ts';
import { resolverMotivoAtraso } from '../governanca/impactoSemana.ts';
import { fotosDoProjeto, horasDaDemanda, nomeDoDono } from '../visao.ts';

export interface ContagemAtraso
{
  total: number;
  atrasados: number;
}

export interface RegistroMemoriaSemana
{
  semana: string;
  projeto: string;
  evento: 'congelamento' | 'fechamento';
  registradoEm: string;
  vazaoReal: number;
  wipMedio: number;
  qtdExcedentes: number;
  horasExcedentes: number;
  motivosAtraso: Record<string, number>;
  estimadoHoras: number;
  realizadoHoras: number;
  taxaCumprimentoPrazoPct?: number | undefined;
  modulosEnvolvidos: string[];
  arquivosEnvolvidos: string[];
  atrasosPorModulo: Record<string, ContagemAtraso>;
  atrasosPorResponsavel: Record<string, ContagemAtraso>;
}

export interface ResumoMemoriaAcumulada
{
  semanasRegistradas: number;
  vazaoSemanalHistorica: number[];
  wipMedioHistorico: number;
  mediaExcedentesPorSemana: number;
  taxaDesvioHoras: number;
  modulosRecorrentes: Record<string, { total: number; atrasados: number; taxaAtraso: number }>;
  responsaveisHistorico: Record<string, { total: number; atrasados: number; taxaAtraso: number }>;
  principaisMotivosAtraso: { motivo: string; quantidade: number }[];
}

const CHAVE_MEMORIA = 'orbis-memoria-historica-semanas';
const arred1 = (n: number) => Math.round(n * 10) / 10;

const normChave = (texto?: string): string =>
  (texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9/._-]+/g, ' ')
    .trim();

function chaveMemoria(projeto: string, semana: string): string
{
  return `${(projeto || 'DEV').trim().toUpperCase()}::${semana.slice(0, 10)}`;
}

function moduloDoCard(card: CardSnapshot): string
{
  const sistema = (card.sistema ?? '').trim();
  if (sistema) return sistema;
  const texto = `${card.titulo ?? ''} ${card.assunto ?? ''}`.trim();
  const match = texto.match(/\b(eSocial|CAT|ASO|PGR|PCMSO|PDI|Portal|Financeiro|Agendamento|Supabase|API|PDF)\b/i);
  return match ? match[1]! : 'Geral';
}

function cardAtrasado(card: CardSnapshot, gov: GovernancaSemana, sexta: string): boolean
{
  if (card.situacao === 'atrasado' || card.ritmoPainel === 'atrasado') return true;
  if (gov.fechamento?.[card.codigo]?.motivo) return true;
  const prazo = (gov.prazoAssumido?.[card.codigo] ?? card.vencimento ?? card.previsao ?? '').slice(0, 10);
  if (prazo && !estaConcluido(card) && prazo < sexta) return true;
  return false;
}

export function montarRegistroMemoriaSemana(opcoes: {
  dados: Dados;
  semana: string;
  projeto: string;
  cards: CardSnapshot[];
  gov: GovernancaSemana;
  evento: 'congelamento' | 'fechamento';
  gitMd?: ItemGitMd[];
}): RegistroMemoriaSemana
{
  const { dados, semana, projeto, cards, gov, evento } = opcoes;
  const gitMd = opcoes.gitMd ?? carregarGitMd(projeto);
  const sexta = somarDias(semana, 4);
  const codigosExtrato = new Set((gov.extrato?.linhas ?? []).map((l) => l.codigo.trim().toUpperCase()));
  const temExtrato = codigosExtrato.size > 0;

  let vazaoReal = 0;
  let emAndamentoQtd = 0;
  let abertasQtd = 0;
  let qtdExcedentes = 0;
  let horasExcedentes = 0;
  let estimadoHoras = 0;
  let realizadoHoras = 0;
  let totalAvaliadoPrazo = 0;
  let noPrazoQtd = 0;

  const motivosAtraso: Record<string, number> = {};
  const modulosSet = new Set<string>();
  const arquivosSet = new Set<string>();
  const atrasosPorModulo: Record<string, ContagemAtraso> = {};
  const atrasosPorResponsavel: Record<string, ContagemAtraso> = {};

  for (const linha of gov.extrato?.linhas ?? [])
  {
    if (typeof linha.horas === 'number' && Number.isFinite(linha.horas))
    {
      estimadoHoras = arred1(estimadoHoras + linha.horas);
    }
  }

  for (const card of cards)
  {
    const concluido = estaConcluido(card);
    const horas = horasDaDemanda(card);
    const codigoUp = card.codigo.trim().toUpperCase();
    const ehExcedente = temExtrato && !codigosExtrato.has(codigoUp);
    const atrasado = cardAtrasado(card, gov, sexta);
    const modulo = moduloDoCard(card);
    const resp = nomeDoDono(card, dados.pessoas) || 'Sem responsável';

    modulosSet.add(modulo);

    if (concluido)
    {
      vazaoReal += 1;
      realizadoHoras = arred1(realizadoHoras + horas);
    }
    else
    {
      abertasQtd += 1;
      if (emAndamento(card)) emAndamentoQtd += 1;
    }

    if (!temExtrato) estimadoHoras = arred1(estimadoHoras + horas);

    if (ehExcedente)
    {
      qtdExcedentes += 1;
      horasExcedentes = arred1(horasExcedentes + horas);
    }

    if (concluido || atrasado)
    {
      totalAvaliadoPrazo += 1;
      if (!atrasado) noPrazoQtd += 1;
    }

    const modAtual = atrasosPorModulo[modulo] ?? { total: 0, atrasados: 0 };
    modAtual.total += 1;
    if (atrasado) modAtual.atrasados += 1;
    atrasosPorModulo[modulo] = modAtual;

    const respChave = normChave(resp) || 'sem responsavel';
    const respAtual = atrasosPorResponsavel[respChave] ?? { total: 0, atrasados: 0 };
    respAtual.total += 1;
    if (atrasado) respAtual.atrasados += 1;
    atrasosPorResponsavel[respChave] = respAtual;

    if (atrasado)
    {
      const motivo = resolverMotivoAtraso(card.codigo, { cards, gov, pessoas: dados.pessoas }) || gov.fechamento?.[card.codigo]?.motivo || 'Não informado';
      motivosAtraso[motivo] = (motivosAtraso[motivo] ?? 0) + 1;
    }
  }

  for (const item of gitMd)
  {
    for (const mod of item.modulos ?? [])
    {
      if (mod.trim()) modulosSet.add(mod.trim());
    }
    for (const arq of item.arquivos ?? [])
    {
      if (arq.trim()) arquivosSet.add(arq.trim());
    }
  }

  const wipMedio = arred1(emAndamentoQtd > 0 ? (emAndamentoQtd + abertasQtd) / 2 : abertasQtd);
  const taxaCumprimentoPrazoPct = totalAvaliadoPrazo > 0 ? Math.round((noPrazoQtd / totalAvaliadoPrazo) * 100) : undefined;

  return {
    semana: semana.slice(0, 10),
    projeto: (projeto || dados.prefixo || 'DEV').trim().toUpperCase(),
    evento,
    registradoEm: agoraLocal(),
    vazaoReal,
    wipMedio,
    qtdExcedentes,
    horasExcedentes,
    motivosAtraso,
    estimadoHoras,
    realizadoHoras: realizadoHoras > 0 ? realizadoHoras : estimadoHoras,
    taxaCumprimentoPrazoPct,
    modulosEnvolvidos: [...modulosSet].slice(0, 24),
    arquivosEnvolvidos: [...arquivosSet].slice(0, 32),
    atrasosPorModulo,
    atrasosPorResponsavel,
  };
}

function mapaEfetivo(dados?: Dados): Record<string, RegistroMemoriaSemana>
{
  return { ...lerMapaLocal(), ...(dados?.memoriaHistoricaSemanas ?? {}) };
}

export function migrarMemoriaLocal(dados: Dados): void
{
  const local = lerMapaLocal();
  const nuvem = dados.memoriaHistoricaSemanas ?? {};
  const faltam = Object.keys(local).filter((chave) => !(chave in nuvem));
  if (!faltam.length) return;
  const mapa = { ...nuvem };
  for (const chave of faltam)
  {
    const registro = local[chave];
    if (registro) mapa[chave] = registro;
  }
  dados.memoriaHistoricaSemanas = mapa;
}

function lerMapaLocal(): Record<string, RegistroMemoriaSemana>
{
  if (typeof localStorage === 'undefined') return {};
  try
  {
    const bruto = localStorage.getItem(CHAVE_MEMORIA);
    if (!bruto) return {};
    const lido = JSON.parse(bruto) as Record<string, RegistroMemoriaSemana>;
    return lido && typeof lido === 'object' ? lido : {};
  }
  catch
  {
    return {};
  }
}

function gravarMapaLocal(mapa: Record<string, RegistroMemoriaSemana>): void
{
  if (typeof localStorage === 'undefined') return;
  try
  {
    localStorage.setItem(CHAVE_MEMORIA, JSON.stringify(mapa));
  }
  catch
  {
    // armazenamento indisponível
  }
}

export function registrarMemoriaSemana(opcoes: {
  dados: Dados;
  semana: string;
  projeto: string;
  cards: CardSnapshot[];
  gov: GovernancaSemana;
  evento: 'congelamento' | 'fechamento';
  gitMd?: ItemGitMd[];
}): RegistroMemoriaSemana
{
  const registro = montarRegistroMemoriaSemana(opcoes);
  const mapa = mapaEfetivo(opcoes.dados);
  const chave = chaveMemoria(registro.projeto, registro.semana);
  const anterior = mapa[chave];
  if (!(anterior && anterior.evento === 'fechamento' && registro.evento === 'congelamento')) mapa[chave] = registro;
  opcoes.dados.memoriaHistoricaSemanas = mapa;
  gravarMapaLocal(mapa);
  return mapa[chave] ?? registro;
}

export function carregarMemoriaSemanas(projeto?: string, dados?: Dados): RegistroMemoriaSemana[]
{
  const alvo = projeto?.trim().toUpperCase();
  return Object.values(mapaEfetivo(dados))
    .filter((item) => !alvo || item.projeto.toUpperCase() === alvo)
    .sort((a, b) => a.semana.localeCompare(b.semana));
}

export function consolidarMemoriaProjeto(dados: Dados, projeto: string): RegistroMemoriaSemana[]
{
  const projUp = (projeto || dados.prefixo || 'DEV').trim().toUpperCase();
  const mapa = new Map<string, RegistroMemoriaSemana>();

  for (const salvo of carregarMemoriaSemanas(projUp, dados))
  {
    mapa.set(salvo.semana, salvo);
  }

  const fotos = fotosDoProjeto(dados, projUp, true);
  for (const [semana, gov] of Object.entries(dados.governancaSemanal ?? {}))
  {
    if (mapa.has(semana)) continue;
    if (!gov.extrato && !gov.revisaoSextaFeita) continue;
    const sexta = somarDias(semana, 4);
    const fotoSemana = fotos
      .filter((f) => f.data >= semana && f.data <= sexta)
      .sort((a, b) => a.data.localeCompare(b.data))
      .at(-1);
    const cards = fotoSemana?.cards ?? [];
    if (!cards.length && !gov.extrato?.linhas?.length) continue;
    mapa.set(
      semana,
      montarRegistroMemoriaSemana({
        dados,
        semana,
        projeto: projUp,
        cards,
        gov,
        evento: gov.revisaoSextaFeita ? 'fechamento' : 'congelamento',
      }),
    );
  }

  return [...mapa.values()].sort((a, b) => a.semana.localeCompare(b.semana));
}

export function resumirMemoriaAcumulada(registros: RegistroMemoriaSemana[]): ResumoMemoriaAcumulada
{
  if (!registros.length)
  {
    return {
      semanasRegistradas: 0,
      vazaoSemanalHistorica: [],
      wipMedioHistorico: 0,
      mediaExcedentesPorSemana: 0,
      taxaDesvioHoras: 1,
      modulosRecorrentes: {},
      responsaveisHistorico: {},
      principaisMotivosAtraso: [],
    };
  }

  const vazaoSemanalHistorica = registros.map((r) => r.vazaoReal).filter((v) => v > 0);
  const wipMedioHistorico = arred1(registros.reduce((s, r) => s + r.wipMedio, 0) / registros.length);
  const mediaExcedentesPorSemana = arred1(registros.reduce((s, r) => s + r.qtdExcedentes, 0) / registros.length);

  const somaEst = registros.reduce((s, r) => s + r.estimadoHoras, 0);
  const somaReal = registros.reduce((s, r) => s + r.realizadoHoras, 0);
  const taxaDesvioHoras = somaEst > 0 ? Math.round((somaReal / somaEst) * 100) / 100 : 1;

  const mods: Record<string, ContagemAtraso> = {};
  const resps: Record<string, ContagemAtraso> = {};
  const motivos: Record<string, number> = {};

  for (const reg of registros)
  {
    for (const [mod, c] of Object.entries(reg.atrasosPorModulo ?? {}))
    {
      const atual = mods[mod] ?? { total: 0, atrasados: 0 };
      atual.total += c.total;
      atual.atrasados += c.atrasados;
      mods[mod] = atual;
    }
    for (const [resp, c] of Object.entries(reg.atrasosPorResponsavel ?? {}))
    {
      const atual = resps[resp] ?? { total: 0, atrasados: 0 };
      atual.total += c.total;
      atual.atrasados += c.atrasados;
      resps[resp] = atual;
    }
    for (const [motivo, qtd] of Object.entries(reg.motivosAtraso ?? {}))
    {
      motivos[motivo] = (motivos[motivo] ?? 0) + qtd;
    }
  }

  const modulosRecorrentes: ResumoMemoriaAcumulada['modulosRecorrentes'] = {};
  for (const [mod, c] of Object.entries(mods))
  {
    modulosRecorrentes[mod] = {
      ...c,
      taxaAtraso: c.total > 0 ? Math.round((c.atrasados / c.total) * 100) / 100 : 0,
    };
  }

  const responsaveisHistorico: ResumoMemoriaAcumulada['responsaveisHistorico'] = {};
  for (const [resp, c] of Object.entries(resps))
  {
    responsaveisHistorico[resp] = {
      ...c,
      taxaAtraso: c.total > 0 ? Math.round((c.atrasados / c.total) * 100) / 100 : 0,
    };
  }

  const principaisMotivosAtraso = Object.entries(motivos)
    .map(([motivo, quantidade]) => ({ motivo, quantidade }))
    .sort((a, b) => b.quantidade - a.quantidade)
    .slice(0, 5);

  return {
    semanasRegistradas: registros.length,
    vazaoSemanalHistorica,
    wipMedioHistorico,
    mediaExcedentesPorSemana,
    taxaDesvioHoras,
    modulosRecorrentes,
    responsaveisHistorico,
    principaisMotivosAtraso,
  };
}
