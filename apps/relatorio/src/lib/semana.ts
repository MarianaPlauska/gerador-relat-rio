import
{
  agoraLocal, alertasDoPlano, analisarSemana, compararSemanas, definicoesPadrao, estaConcluido, fotoDaSemana, planoDoPeriodo, segundaDaSemana, semaforoPrazo, somarDias, vencendoEm48h,
  type CardSnapshot, type CorSemaforo, type DadosSemana,
} from '@supervisao/core';
import type { Dados, NotasRelatorio } from './armazenamento.ts';
import { leituraParaPlanejar } from './visao.ts';

// data local: em UTC, depois das 21h o app já achava que era o dia seguinte
export const hoje = () => agoraLocal().slice(0, 10);

export function semanasDisponiveis(dados: Dados): string[]
{
  const atual = segundaDaSemana(hoje());
  return [...new Set([atual, ...dados.fotos.map((f) => segundaDaSemana(f.data)), ...dados.planos.map((p) => p.inicio)])].sort().reverse();
}

export interface Periodo
{
  inicio: string;
  fim: string;
  livre: boolean;
  // só na semana: segunda da semana usada na comparação
  comparar?: string | undefined;
}

export const periodoDaSemana = (inicio: string, comparar = somarDias(inicio, -7)): Periodo => ({ inicio, fim: somarDias(inicio, 4), livre: false, comparar });

export function contextoDoRelatorio(dados: Dados, periodo: Periodo, projeto = dados.prefixo || 'DEV')
{
  const { inicio, fim, livre } = periodo;
  let atual: DadosSemana;
  let anterior: DadosSemana | undefined;
  let promessasAnteriores;
  let promessas;
  if (livre)
  {
    // início x fim: a foto de antes do período (ou a primeira dele) contra a última do período
    const ordenadas = [...dados.fotos].sort((a, b) => a.data.localeCompare(b.data));
    const final = ordenadas.filter((f) => f.data >= inicio && f.data <= fim).at(-1);
    const base = ordenadas.filter((f) => f.data < inicio).at(-1) ?? ordenadas.find((f) => f.data >= inicio && f.data <= fim && f !== final);
    atual = { inicio, foto: final, plano: planoDoPeriodo(dados.planos, segundaDaSemana(inicio), fim) };
    anterior = base ? { inicio: segundaDaSemana(base.data), foto: base } : undefined;
    promessas = dados.promessas.filter((p) => p.semana >= segundaDaSemana(inicio) && p.semana <= fim);
    promessasAnteriores = promessas.filter((p) => p.cumprida !== undefined);
  }
  else
  {
    const inicioAnterior = periodo.comparar ?? somarDias(inicio, -7);
    const leitura = leituraParaPlanejar(dados, inicio, fim, projeto);
    atual = { inicio, foto: leitura.foto ?? fotoDaSemana(dados.fotos, inicio), plano: dados.planos.find((p) => p.inicio === inicio) };
    const candidato: DadosSemana = { inicio: inicioAnterior, foto: fotoDaSemana(dados.fotos, inicioAnterior), plano: dados.planos.find((p) => p.inicio === inicioAnterior) };
    anterior = candidato.foto || candidato.plano ? candidato : undefined;
    promessasAnteriores = dados.promessas.filter((p) => p.semana === inicioAnterior);
    promessas = [...promessasAnteriores, ...dados.promessas.filter((p) => p.semana === inicio)];
  }
  const comp = compararSemanas(atual, anterior, dados.pessoas);
  const meta = atual.foto?.totais.metaPct ?? definicoesPadrao.metas.dentroDoPrazoPorMes[fim.slice(0, 7)];
  const frasesDaSemana = analisarSemana(comp, atual, anterior, promessasAnteriores, meta);
  // as frases do core falam de semana; no período o mesmo texto vale para o intervalo
  const frases = livre
    ? frasesDaSemana.map((f) => ({ ...f, texto: f.texto.replace('na semana)', 'no período)').replace('Plano da semana:', 'Planos do período:').replace('compromissos da semana anterior', 'compromissos do período') }))
    : frasesDaSemana;
  const alertas = atual.plano ? alertasDoPlano(atual.plano, atual.foto?.cards ?? [], dados.pessoas) : [];
  return { atual, anterior, comp, frases, meta, alertas, promessasAnteriores, promessas, fim, livre };
}

export type Contexto = ReturnType<typeof contextoDoRelatorio>;

export const contextoDaSemana = (dados: Dados, inicio: string, inicioAnterior?: string) => contextoDoRelatorio(dados, periodoDaSemana(inicio, inicioAnterior));

export const dataCurta = (iso?: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '-');
export const dataMedia = (iso?: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}` : '-');

const pesoSemaforo: Record<CorSemaforo, number> = { verde: 0, amarelo: 1, vermelho: 2 };

function piorSemaforo(a: CorSemaforo | undefined, b: CorSemaforo | undefined): CorSemaforo | undefined
{
  if (!a) return b;
  if (!b) return a;
  return pesoSemaforo[a] >= pesoSemaforo[b] ? a : b;
}

const eCritica = (c: CardSnapshot) =>
  c.ritmoPainel === 'atrasado' || c.situacao === 'atrasado' || /cr[ií]tica/i.test(c.prioridadeCard ?? '') || !!c.motivosRisco?.some((m) => /bloqueio|cr[ií]tica/i.test(m));

const marca48h = (c: CardSnapshot) => !!c.motivosRisco?.some((m) => /48\s*h/i.test(m));

export interface SinaisSituacao
{
  abertas: CardSnapshot[];
  noRitmo: CardSnapshot[];
  acompanhamento: CardSnapshot[];
  criticas: CardSnapshot[];
  em48: CardSnapshot[];
  cor?: CorSemaforo;
}

// uma leitura só: capa, título da seção e síntese usam estes mesmos cards
export function sinaisDaSituacao(ctx: Contexto, notas: NotasRelatorio = {}): SinaisSituacao
{
  const fora = notas.revisoes ?? {};
  const abertas = (ctx.atual.foto?.cards ?? []).filter((c) => !fora[c.codigo]?.fora && !estaConcluido(c));
  const ids48 = new Set(vencendoEm48h(abertas, ctx.fim, definicoesPadrao.feriados).map((v) => v.card.codigo));
  const criticas = abertas.filter(eCritica);
  const em48 = abertas.filter((c) => ids48.has(c.codigo) || marca48h(c));
  const acompanhamento = abertas.filter((c) => eCritica(c) || c.ritmoPainel === 'em_risco' || (c.motivosRisco?.length ?? 0) > 0 || ids48.has(c.codigo));
  const noRitmo = abertas.filter((c) => !acompanhamento.some((a) => a.codigo === c.codigo));
  const peloPrazo = semaforoPrazo(ctx.atual.foto?.totais.dentroDoPrazoPct, ctx.meta, definicoesPadrao.semaforo.amareloAte);
  const pelosCards: CorSemaforo | undefined = criticas.length ? 'vermelho' : acompanhamento.length ? 'amarelo' : undefined;
  const cor = piorSemaforo(pelosCards, peloPrazo) ?? (abertas.length ? 'verde' : undefined);
  return { abertas, noRitmo, acompanhamento, criticas, em48, ...(cor ? { cor } : {}) };
}

export function semaforoDoRelatorio(ctx: Contexto, notas: NotasRelatorio): CorSemaforo | undefined
{
  if (notas.semaforo) return notas.semaforo;
  return sinaisDaSituacao(ctx, notas).cor;
}
