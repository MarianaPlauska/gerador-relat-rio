import
{
  definicoesPadrao, diasUteisEntre, estaConcluido, percentil, resumirSerie, semAcento, somarDias, vencendoEm48h,
  type CardSnapshot, type Pessoa, type Snapshot,
} from '@supervisao/core';
import type { AjustesFluxo, ExtratoSemana, GovernancaSemana, MotivoDesvio } from '../armazenamento.ts';
import { somarDiasUteis } from '../impacto.ts';
import { horasDaDemanda } from '../visao.ts';

// Motor de previsibilidade: SLE por tipo (P50/P85), buffer de capacidade 70/30, WIP por pessoa,
// fatiamento, radar de 48h, fechamento estimado x realizado e desvio que se repete. Só contas, sem IA.

export type CategoriaTipo = 'suporte' | 'sistema' | 'outros';

export interface ConfigFluxo
{
  bufferPct: number;
  bufferPorPessoa: Record<string, number>;
  wipMax: number;
  tetoDias: number;
  tetoEtapaHoras: number;
  horasPorDia: number;
  amostraMinima: number;
  // dias úteis [P50, P85] enquanto o histórico do tipo é pequeno
  padraoDias: Record<CategoriaTipo, [number, number]>;
}

export const CONFIG_PADRAO: ConfigFluxo = {
  bufferPct: 30,
  bufferPorPessoa: {},
  wipMax: 2,
  tetoDias: 5,
  tetoEtapaHoras: 8,
  horasPorDia: 8,
  amostraMinima: 5,
  padraoDias: { suporte: [1, 2], sistema: [4, 5], outros: [4, 5] },
};

export const configDe = (ajustes?: AjustesFluxo): ConfigFluxo => ({
  ...CONFIG_PADRAO,
  ...(ajustes?.bufferPct !== undefined ? { bufferPct: ajustes.bufferPct } : {}),
  ...(ajustes?.wipMax !== undefined ? { wipMax: ajustes.wipMax } : {}),
  bufferPorPessoa: { ...ajustes?.bufferPorPessoa },
});

export const NOMES_CATEGORIA: Record<CategoriaTipo, string> = { suporte: 'Suporte Kitu', sistema: 'Kitu Sistema', outros: 'Outros' };

export const NOMES_MOTIVO: Record<MotivoDesvio, string> = {
  suporte_critico: 'Suporte crítico',
  escopo_subestimado: 'Escopo subestimado',
  bloqueio_externo: 'Bloqueio externo',
  wip_alto: 'WIP alto',
};

export function categoriaDoTipo(tipo?: string): CategoriaTipo
{
  const t = semAcento(tipo ?? '');
  if (/suporte/.test(t)) return 'suporte';
  if (/sistema/.test(t)) return 'sistema';
  return 'outros';
}

const dono = (c: CardSnapshot) => c.responsavelEtapaAtual ?? c.responsaveis[0];
const prazoDe = (c: CardSnapshot) => c.vencimento ?? c.previsao;
const critico = (c: CardSnapshot) => c.criticidade === 3 || /cr[ií]t|urgent|alta/i.test(c.prioridadeCard ?? '');
const umaCasa = (n: number) => Math.round(n * 10) / 10;

// ---------- 1. SLE por tipo ----------

export interface Estatisticas
{
  n: number;
  p50: number;
  p75: number;
  p85: number;
  media: number;
  desvio: number;
}

export function estatisticas(valores: number[]): Estatisticas | undefined
{
  const r = resumirSerie(valores);
  if (!r) return undefined;
  return {
    n: r.n,
    p50: umaCasa(percentil(valores, 0.5)),
    p75: umaCasa(percentil(valores, 0.75)),
    p85: umaCasa(percentil(valores, 0.85)),
    media: r.media,
    desvio: r.desvio,
  };
}

export interface SleTipo
{
  categoria: CategoriaTipo;
  n: number;
  // coluna Horas do CSV (horas corridas até concluir, como o painel calcula)
  horas?: Estatisticas | undefined;
  // dias úteis da abertura à conclusão; é o que vira prazo
  dias?: Estatisticas | undefined;
  p50Dias: number;
  p85Dias: number;
  fonte: 'historico' | 'padrao';
}

export type MapaSle = Record<CategoriaTipo, SleTipo>;

// cada card resolvido uma vez só, na leitura mais recente em que aparece
export function resolvidasDoHistorico(fotos: Pick<Snapshot, 'data' | 'cards'>[]): CardSnapshot[]
{
  const porCodigo = new Map<string, CardSnapshot>();
  for (const foto of [...fotos].sort((a, b) => a.data.localeCompare(b.data)))
  {
    for (const card of foto.cards)
    {
      if (/resolvido/.test(semAcento(card.statusCard ?? ''))) porCodigo.set(card.codigo, card);
    }
  }
  return [...porCodigo.values()];
}

export function slePorTipo(fotos: Pick<Snapshot, 'data' | 'cards'>[], config: ConfigFluxo = CONFIG_PADRAO, feriados: string[] = definicoesPadrao.feriados): MapaSle
{
  const resolvidas = resolvidasDoHistorico(fotos);
  const montar = (categoria: CategoriaTipo): SleTipo =>
  {
    const doTipo = resolvidas.filter((c) => categoriaDoTipo(c.sistema) === categoria);
    const horas = estatisticas(doTipo.map((c) => c.horasAteConcluir ?? 0).filter((h) => h > 0));
    const dias = estatisticas(doTipo
      .filter((c) => c.abertura && c.concluidoEm && c.concluidoEm >= c.abertura)
      .map((c) => Math.max(1, diasUteisEntre(c.abertura!, c.concluidoEm!, feriados))));
    const [p50Padrao, p85Padrao] = config.padraoDias[categoria];
    const historico = !!dias && dias.n >= config.amostraMinima;
    return {
      categoria,
      n: doTipo.length,
      horas,
      dias,
      p50Dias: historico ? Math.ceil(dias.p50) : p50Padrao,
      p85Dias: historico ? Math.ceil(dias.p85) : p85Padrao,
      fonte: historico ? 'historico' : 'padrao',
    };
  };
  return { suporte: montar('suporte'), sistema: montar('sistema'), outros: montar('outros') };
}

// data de entrega no P85 do tipo: 85% das entregas parecidas couberam nesse prazo
export function sugerirPrazoSLE(tipo: string | undefined, dataInicio: string, sle: MapaSle): string
{
  return somarDiasUteis(dataInicio, sle[categoriaDoTipo(tipo)].p85Dias);
}

// ---------- 2. Buffer de capacidade ----------

export interface CapacidadePessoa
{
  pessoaId: string;
  nome: string;
  capacidade: number;
  bufferPct: number;
  planejavel: number;
  buffer: number;
  // horas de Sistema e outros comprometidas; suporte entra no buffer
  planejado: number;
  suporte: number;
  risco: boolean;
}

export function capacidadeComBuffer(pessoa: Pessoa, abertas: CardSnapshot[], config: ConfigFluxo): CapacidadePessoa
{
  const capacidade = pessoa.capacidadeHorasSemana || 40;
  const bufferPct = config.bufferPorPessoa[pessoa.id] ?? config.bufferPct;
  const planejavel = umaCasa(capacidade * (1 - bufferPct / 100));
  const daPessoa = abertas.filter((c) => dono(c) === pessoa.id);
  const soma = (lista: CardSnapshot[]) => umaCasa(lista.reduce((s, c) => s + horasDaDemanda(c), 0));
  const planejado = soma(daPessoa.filter((c) => categoriaDoTipo(c.sistema) !== 'suporte'));
  return {
    pessoaId: pessoa.id,
    nome: pessoa.nome,
    capacidade,
    bufferPct,
    planejavel,
    buffer: umaCasa(capacidade - planejavel),
    planejado,
    suporte: soma(daPessoa.filter((c) => categoriaDoTipo(c.sistema) === 'suporte')),
    risco: planejado > planejavel,
  };
}

// buffer pelo histórico: chamados de suporte por semana x esforço típico de um chamado, sobre a capacidade
export function bufferPeloHistorico(cards: CardSnapshot[], pessoa: Pessoa, hoje: string, semanas = 8): number | undefined
{
  const desde = somarDias(hoje, -7 * semanas);
  const suporte = cards.filter((c) => dono(c) === pessoa.id && categoriaDoTipo(c.sistema) === 'suporte' && c.abertura && c.abertura >= desde && c.abertura <= hoje);
  if (!suporte.length) return undefined;
  const estimadas = suporte.map(horasDaDemanda).filter((h) => h > 0);
  const esforco = estimadas.length ? percentil(estimadas, 0.5) : 4;
  const pct = ((suporte.length / semanas) * esforco / (pessoa.capacidadeHorasSemana || 40)) * 100;
  return Math.min(50, Math.max(10, Math.round(pct / 5) * 5));
}

// ---------- 3. WIP ----------

export interface WipPessoa
{
  pessoaId: string;
  nome: string;
  codigos: string[];
  wip: number;
  limite: number;
  alerta?: string | undefined;
}

export const emAndamento = (c: CardSnapshot) => !estaConcluido(c) && /andamento/.test(semAcento(c.statusCard ?? ''));

export function wipPorPessoa(cards: CardSnapshot[], pessoas: Pessoa[], limite: number): WipPessoa[]
{
  return pessoas.map((p) =>
  {
    const codigos = cards.filter((c) => emAndamento(c) && dono(c) === p.id).map((c) => c.codigo);
    return {
      pessoaId: p.id,
      nome: p.nome,
      codigos,
      wip: codigos.length,
      limite,
      ...(codigos.length > limite ? { alerta: `WIP ${codigos.length}/${limite}: risco de troca de contexto` } : {}),
    };
  });
}

// ---------- 4. Fatiamento ----------

export const RECOMENDACAO_FATIAR = 'Fatiar em cards entregáveis menores antes de comprometer o prazo';

export interface RightSizing
{
  fatiar: boolean;
  motivos: string[];
}

export function rightSizing(card: CardSnapshot, sle: MapaSle, config: ConfigFluxo): RightSizing
{
  const motivos: string[] = [];
  const dias = horasDaDemanda(card) / config.horasPorDia;
  const ref = sle[categoriaDoTipo(card.sistema)];
  if (dias > config.tetoDias) motivos.push(`Estimativa de ${umaCasa(dias)} dias úteis, acima de ${config.tetoDias}`);
  else if (ref.fonte === 'historico' && dias > ref.p85Dias) motivos.push(`Estimativa de ${umaCasa(dias)} dias úteis, acima do P85 de ${NOMES_CATEGORIA[ref.categoria]} (${ref.p85Dias})`);
  const etapaGrande = card.etapas?.find((e) => (e.horasEstimadas ?? 0) > config.tetoEtapaHoras);
  if (etapaGrande) motivos.push(`Etapa "${etapaGrande.nome}" com ${etapaGrande.horasEstimadas}h, acima de ${config.tetoEtapaHoras}h`);
  return { fatiar: motivos.length > 0, motivos };
}

// ---------- 5. Radar das 48h ----------

export interface ItemRadar
{
  card: CardSnapshot;
  prazo: string;
  diasUteis: number;
  progresso?: number | undefined;
  motivos: string[];
  chamadosCriticos: number;
  horasSuporte: number;
}

// suporte crítico que entrou na semana para a mesma pessoa
export function suporteCriticoDaSemana(cards: CardSnapshot[], pessoaId: string | undefined, semana: string, hoje: string): CardSnapshot[]
{
  return cards.filter((c) => categoriaDoTipo(c.sistema) === 'suporte' && critico(c) && dono(c) === pessoaId && !!c.abertura && c.abertura >= semana && c.abertura <= hoje);
}

export function progressoDe(card: CardSnapshot): number | undefined
{
  const total = card.etapas?.length || card.etapasTotal;
  if (!total) return undefined;
  const feitas = card.etapas?.length ? card.etapas.filter((e) => e.situacao === 'concluida').length : card.etapasConcluidas ?? 0;
  return Math.round((feitas / total) * 100);
}

export function radar48h(cards: CardSnapshot[], semana: string, hoje: string, prazoAssumido: Record<string, string> = {}, feriados: string[] = definicoesPadrao.feriados): ItemRadar[]
{
  const comPrazo = cards.map((c) => (prazoAssumido[c.codigo] ? { ...c, vencimento: prazoAssumido[c.codigo] } : c));
  const lista: ItemRadar[] = [];
  for (const v of vencendoEm48h(comPrazo, hoje, feriados))
  {
    const card = cards.find((c) => c.codigo === v.card.codigo)!;
    if (categoriaDoTipo(card.sistema) === 'suporte') continue;
    const progresso = progressoDe(card);
    const suporte = suporteCriticoDaSemana(cards, dono(card), semana, hoje);
    const motivos: string[] = [];
    if (progresso === undefined) motivos.push('Sem etapas para medir o progresso');
    else if (progresso < 50) motivos.push(`${progresso}% das etapas concluídas`);
    if (suporte.length) motivos.push(`${suporte.length} ${suporte.length === 1 ? 'chamado crítico' : 'chamados críticos'} de Suporte Kitu na semana`);
    if (!motivos.length) continue;
    lista.push({
      card,
      prazo: v.data,
      diasUteis: v.diasUteis,
      progresso,
      motivos,
      chamadosCriticos: suporte.length,
      horasSuporte: umaCasa(suporte.reduce((s, c) => s + horasDaDemanda(c), 0)),
    });
  }
  return lista;
}

// as horas de suporte empurram o prazo pelo ritmo diário da pessoa
export function novoPrazoSugerido(prazo: string, horasSuporte: number, capacidadeSemana: number): string
{
  const porDia = (capacidadeSemana || 40) / 5;
  return somarDiasUteis(prazo, Math.max(1, Math.ceil(horasSuporte / porDia)));
}

// o card menos urgente da mesma pessoa, para a opção de pausar
export function cardParaPausar(cards: CardSnapshot[], card: CardSnapshot): CardSnapshot | undefined
{
  return cards
    .filter((c) => c.codigo !== card.codigo && !estaConcluido(c) && dono(c) === dono(card) && categoriaDoTipo(c.sistema) !== 'suporte')
    .sort((a, b) => (prazoDe(b) ?? '9999').localeCompare(prazoDe(a) ?? '9999'))[0];
}

export interface DadosScript
{
  gestor: string;
  codigo: string;
  prazo: string;
  chamados: number;
  horas: number;
  novaData: string;
  pausar?: string | undefined;
}

const dataBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const horasBr = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

export function scriptRenegociacao(d: DadosScript): string
{
  const opcao2 = d.pausar
    ? `(2) Mantenho para ${dataBr(d.prazo)} e pauso o ${d.pausar} até lá`
    : `(2) Mantenho para ${dataBr(d.prazo)} e reorganizo o restante da semana`;
  return `Oi ${d.gestor}, passando para sinalizar com antecedência um risco de prazo no card ${d.codigo} (previsto para ${dataBr(d.prazo)}). `
    + `Entre ontem e hoje entraram ${d.chamados} ${d.chamados === 1 ? 'chamado crítico' : 'chamados críticos'} de Suporte Kitu que consumiram ${horasBr(d.horas)}h do meu planejamento. `
    + `Para manter a qualidade da entrega sem correria, tenho duas opções: (1) Seguro o ${d.codigo} para entregar em ${dataBr(d.novaData)}; ou ${opcao2}. Qual prefere priorizar?`;
}

// ---------- 6. Fechamento estimado x realizado ----------

export type NoPrazo = 'sim' | 'renegociado' | 'nao' | 'aberto';

export const NOMES_NO_PRAZO: Record<NoPrazo, string> = { sim: 'Sim', renegociado: 'Sim, renegociado 48h', nao: 'Não', aberto: 'Em aberto' };

export interface LinhaFechamento
{
  codigo: string;
  titulo: string;
  responsavel: string;
  estimado: string;
  realizado: string;
  noPrazo: NoPrazo;
  renegociado: boolean;
  concluido: boolean;
  voltouPr?: boolean | undefined;
  motivo?: MotivoDesvio | undefined;
}

export interface KpisFechamento
{
  prazoPct?: number | undefined;
  meta: number;
  qualidadeAparente?: number | undefined;
  qualidadeReal?: number | undefined;
  renegociacoes: number;
  // renegociadas entregues dentro do prazo novo
  protecaoPct?: number | undefined;
}

export interface Fechamento
{
  linhas: LinhaFechamento[];
  kpis: KpisFechamento;
}

export function fechamentoDaSemana(extrato: ExtratoSemana | undefined, cardsSexta: CardSnapshot[], gov: GovernancaSemana, sexta: string, meta: number, qualidadePainel?: number): Fechamento
{
  const linhas: LinhaFechamento[] = (extrato?.linhas ?? []).map((l) =>
  {
    const card = cardsSexta.find((c) => c.codigo === l.codigo);
    const reneg = gov.renegociacoes?.[l.codigo];
    const anotado = gov.fechamento?.[l.codigo];
    const concluido = !!card && estaConcluido(card);
    const entrega = card?.concluidoEm;
    let noPrazo: NoPrazo = 'aberto';
    if (concluido && entrega)
    {
      if (reneg && entrega <= reneg.prazoNovo) noPrazo = 'renegociado';
      else if (l.prazo && entrega <= l.prazo) noPrazo = 'sim';
      else if (l.prazo) noPrazo = 'nao';
    }
    else if (!concluido && (reneg?.prazoNovo ?? l.prazo) && (reneg?.prazoNovo ?? l.prazo)! <= sexta) noPrazo = 'nao';
    return {
      codigo: l.codigo,
      titulo: l.titulo,
      responsavel: l.responsavel,
      estimado: `${l.horas ? `${horasBr(l.horas)}h` : 'sem hora'}${l.prazo ? `, até ${dataBr(l.prazo)}` : ''}`,
      realizado: !card ? 'Saiu da fila' : concluido ? `Concluído${entrega ? ` em ${dataBr(entrega)}` : ''}` : 'Em andamento',
      noPrazo,
      renegociado: !!reneg,
      concluido,
      voltouPr: anotado?.voltouPr,
      motivo: anotado?.motivo,
    };
  });
  const medidas = linhas.filter((l) => l.noPrazo !== 'aberto');
  const noPrazo = medidas.filter((l) => l.noPrazo !== 'nao').length;
  const concluidas = linhas.filter((l) => l.concluido);
  const semRetrabalho = concluidas.filter((l) => !cardsSexta.find((c) => c.codigo === l.codigo)?.reaberto);
  const renegociadas = linhas.filter((l) => l.renegociado);
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : undefined);
  return {
    linhas,
    kpis: {
      prazoPct: pct(noPrazo, medidas.length),
      meta,
      qualidadeAparente: qualidadePainel ?? pct(semRetrabalho.length, concluidas.length),
      qualidadeReal: pct(semRetrabalho.filter((l) => !l.voltouPr).length, concluidas.length),
      renegociacoes: renegociadas.length,
      protecaoPct: pct(renegociadas.filter((l) => l.noPrazo === 'renegociado').length, renegociadas.filter((l) => l.noPrazo !== 'aberto').length),
    },
  };
}

// ---------- 7. Desvio que se repete ----------

export interface Calibracao
{
  motivo: MotivoDesvio;
  semanas: [string, string];
  recomendacao: string;
}

export function calibracao(governanca: Record<string, GovernancaSemana> | undefined, semana: string, config: ConfigFluxo): Calibracao[]
{
  const anterior = somarDias(semana, -7);
  const motivosDe = (s: string) => new Set(Object.values(governanca?.[s]?.fechamento ?? {}).map((f) => f.motivo).filter((m): m is MotivoDesvio => !!m));
  const agora = motivosDe(semana);
  const antes = motivosDe(anterior);
  const textos: Record<MotivoDesvio, string> = {
    suporte_critico: `Suporte crítico desviou o prazo 2 semanas seguidas. Aumentar o buffer para ${Math.min(50, config.bufferPct + 5)}%.`,
    escopo_subestimado: `Escopo subestimado 2 semanas seguidas. Usar o prazo do P85 e fatiar cards acima de ${config.tetoDias} dias antes de comprometer.`,
    bloqueio_externo: 'Bloqueio externo 2 semanas seguidas. Confirmar as dependências externas na segunda e só comprometer o que não depende delas.',
    wip_alto: `WIP alto 2 semanas seguidas. Segurar entradas novas até cada pessoa voltar a ${config.wipMax} em andamento.`,
  };
  return [...agora].filter((m) => antes.has(m)).map((motivo) => ({ motivo, semanas: [anterior, semana], recomendacao: textos[motivo] }));
}
