import { definicoesPadrao, ehDiaUtil, estaConcluido, percentil, somarDias, type CardSnapshot, type EtapaCard, type Pessoa } from '@supervisao/core';
import { categoriaDoTipo, type CategoriaTipo } from '../fluxo/motorFluxo.ts';
import { fotoDoProjeto } from '../minhasDemandas.ts';
import type { DadosOrbis } from './crudDemandas.ts';

// Etapas com começo e fim marcados no Orbis. A hora real sai daqui, só com conta:
// conta dia útil das 8h às 18h, nunca passa da capacidade diária da pessoa e divide o tempo
// quando ela tem mais de uma etapa rodando.

export interface TrechoEtapa
{
  de: string;
  ate?: string;
  por: string;
  fechadoPor?: string;
}

export interface EtapaOrbis
{
  id: string;
  nome: string;
  pessoa?: string | undefined;
  trechos: TrechoEtapa[];
  feitaEm?: string | undefined;
  feitaPor?: string | undefined;
  // hora digitada por quem conferiu; vale no lugar da medida
  horasCorrigidas?: number | undefined;
}

export type SituacaoEtapa = 'a_fazer' | 'rodando' | 'pausada' | 'feita';

export const ETAPAS_PADRAO = ['Entender o pedido', 'Fazer', 'Conferir e entregar'];
// etapa que o painel já mostrava feita, sem dizer quando
export const SEM_DATA = 'antes';
const INICIO_DO_DIA = 8 * 60;
const FIM_DO_DIA = 18 * 60;
const MINIMO_DE_MEDIDAS = 3;

export const situacaoDaEtapa = (e: EtapaOrbis): SituacaoEtapa =>
  e.feitaEm ? 'feita' : e.trechos.some((t) => !t.ate) ? 'rodando' : e.trechos.length ? 'pausada' : 'a_fazer';

const donoDe = (card: CardSnapshot) => card.responsavelEtapaAtual ?? card.responsaveis[0];

// sem nada marcado no Orbis, valem as etapas lidas do painel; sem elas, as três de sempre
export function etapasDe(dados: DadosOrbis, card: CardSnapshot): EtapaOrbis[]
{
  const guardadas = dados.etapasOrbis?.[card.codigo];
  if (guardadas?.length) return guardadas;
  const doPainel = (card.etapas ?? []).filter((e) => e.origemEtapa === 'print' && e.nome.trim());
  if (doPainel.length)
  {
    return doPainel.map((e, i) => ({
      id: `e${i + 1}`,
      nome: e.nome.trim(),
      ...(e.pessoa ? { pessoa: e.pessoa } : {}),
      trechos: [],
      ...(e.situacao === 'concluida' ? { feitaEm: e.fim ?? SEM_DATA, feitaPor: 'AVANT' } : {}),
    }));
  }
  return ETAPAS_PADRAO.map((nome, i) => ({ id: `e${i + 1}`, nome, trechos: [] }));
}

export const etapaAtualDe = (etapas: EtapaOrbis[]): EtapaOrbis | undefined =>
  etapas.find((e) => situacaoDaEtapa(e) === 'rodando') ?? etapas.find((e) => situacaoDaEtapa(e) !== 'feita');

const diasCorridos = (de: string, ate: string) => Math.max(0, Math.round((Date.parse(ate.slice(0, 16)) - Date.parse(de.slice(0, 16))) / 8_640_000) / 10);

function paraCardEtapa(e: EtapaOrbis, ordem: number, dono?: string): EtapaCard
{
  const situacao = situacaoDaEtapa(e);
  const inicio = e.trechos[0]?.de;
  const fim = situacao === 'feita' && e.feitaEm && e.feitaEm !== SEM_DATA ? e.feitaEm : undefined;
  return {
    ordem,
    nome: e.nome,
    pessoa: e.pessoa ?? dono,
    situacao: situacao === 'feita' ? 'concluida' : situacao === 'rodando' ? 'rodando' : 'nao_iniciada',
    origemEtapa: 'manual',
    ...(inicio ? { inicio: inicio.slice(0, 10) } : {}),
    ...(fim ? { fim: fim.slice(0, 10) } : {}),
    ...(inicio && fim ? { duracaoDias: diasCorridos(inicio, fim) } : {}),
  };
}

// grava as etapas e reflete no card, para as outras telas verem o mesmo andamento
function gravar(dados: DadosOrbis, projeto: string, codigo: string, mudar: (etapas: EtapaOrbis[], card: CardSnapshot) => EtapaOrbis[], por: string, em: string): void
{
  const foto = fotoDoProjeto(dados, projeto.toUpperCase());
  const card = foto?.cards.find((c) => c.codigo === codigo);
  if (!foto || !card) throw new Error(`${codigo} não está na leitura mais recente de ${projeto}.`);
  const etapas = mudar(etapasDe(dados, card).map((e) => ({ ...e, trechos: e.trechos.map((t) => ({ ...t })) })), card);
  dados.etapasOrbis = { ...dados.etapasOrbis, [codigo]: etapas };

  const atual = etapaAtualDe(etapas);
  const andou = etapas.some((e) => e.trechos.length || e.feitaEm);
  const novo: CardSnapshot = {
    ...card,
    etapas: etapas.map((e, i) => paraCardEtapa(e, i + 1, donoDe(card))),
    etapasTotal: etapas.length,
    etapasConcluidas: etapas.filter((e) => e.feitaEm).length,
  };
  if (atual && andou)
  {
    novo.etapaAtual = atual.nome;
    novo.etapaAtualStatus = situacaoDaEtapa(atual) === 'rodando' ? 'rodando' : situacaoDaEtapa(atual) === 'pausada' ? 'parada_na_fila' : 'aguardando_start';
  }
  if (atual && situacaoDaEtapa(atual) === 'rodando' && !/andamento/i.test(card.statusCard ?? ''))
  {
    dados.transicoes = [...(dados.transicoes ?? []), { codigo, campo: 'status', de: card.statusCard ?? '', para: 'Em andamento', em, por }];
    novo.statusCard = 'Em andamento';
    novo.situacao = 'em_execucao';
    delete novo.concluidoEm;
  }
  dados.fotos = dados.fotos.map((f) => (f === foto ? { ...f, cards: f.cards.map((c) => (c.codigo === codigo ? novo : c)) } : f));
}

const parar = (e: EtapaOrbis, em: string, por: string): EtapaOrbis => ({ ...e, trechos: e.trechos.map((t) => (t.ate ? t : { ...t, ate: em, fechadoPor: por })) });

// uma etapa rodando por demanda: começar outra pausa a que estava aberta
export function comecarEtapa(dados: DadosOrbis, projeto: string, codigo: string, id: string, por: string, em: string): void
{
  gravar(dados, projeto, codigo, (etapas, card) => etapas.map((e) =>
  {
    if (e.id !== id) return parar(e, em, por);
    if (situacaoDaEtapa(e) === 'rodando') return e;
    const { feitaEm: _feita, feitaPor: _quem, ...resto } = e;
    const dono = e.pessoa ?? donoDe(card);
    return { ...resto, ...(dono ? { pessoa: dono } : {}), trechos: [...e.trechos, { de: em, por }] };
  }), por, em);
}

export function pausarEtapa(dados: DadosOrbis, projeto: string, codigo: string, id: string, por: string, em: string): void
{
  gravar(dados, projeto, codigo, (etapas) => etapas.map((e) => (e.id === id ? parar(e, em, por) : e)), por, em);
}

export function concluirEtapa(dados: DadosOrbis, projeto: string, codigo: string, id: string, por: string, em: string): void
{
  gravar(dados, projeto, codigo, (etapas) => etapas.map((e) => (e.id === id ? { ...parar(e, em, por), feitaEm: em, feitaPor: por } : e)), por, em);
}

export function reabrirEtapa(dados: DadosOrbis, projeto: string, codigo: string, id: string, por: string, em: string): void
{
  gravar(dados, projeto, codigo, (etapas) => etapas.map((e) => (e.id === id ? { ...e, feitaEm: undefined, feitaPor: undefined } : e)), por, em);
}

export function editarEtapas(dados: DadosOrbis, projeto: string, codigo: string, mudar: (etapas: EtapaOrbis[]) => EtapaOrbis[], por: string, em: string): void
{
  gravar(dados, projeto, codigo, mudar, por, em);
}

export function novaEtapa(etapas: EtapaOrbis[], nome: string): EtapaOrbis
{
  const maior = Math.max(0, ...etapas.map((e) => Number(e.id.slice(1)) || 0));
  return { id: `e${maior + 1}`, nome: nome.trim(), trechos: [] };
}

// demanda concluída em outra tela não pode deixar relógio aberto. Devolve true só se fechou alguma.
export function fecharEtapasConcluidas(dados: DadosOrbis): boolean
{
  let mudou = false;
  for (const [codigo, etapas] of Object.entries(dados.etapasOrbis ?? {}))
  {
    if (!etapas.some((e) => situacaoDaEtapa(e) === 'rodando')) continue;
    const card = dados.fotos.filter((f) => f.cards?.some((c) => c.codigo === codigo)).sort((a, b) => a.data.localeCompare(b.data)).at(-1)?.cards.find((c) => c.codigo === codigo);
    if (!card || !estaConcluido(card)) continue;
    const marca = (dados.transicoes ?? []).filter((t) => t.codigo === codigo && t.campo === 'status' && /conclu|resolvid|cancelad/i.test(t.para)).at(-1);
    const fim = marca?.em ?? `${card.concluidoEm ?? ''}T18:00:00`;
    dados.etapasOrbis = {
      ...dados.etapasOrbis,
      [codigo]: etapas.map((e) =>
      {
        if (situacaoDaEtapa(e) !== 'rodando') return e;
        const de = e.trechos.at(-1)!.de;
        const ate = fim > de ? fim : de;
        return { ...parar(e, ate, marca?.por ?? ''), feitaEm: ate, feitaPor: marca?.por ?? '' };
      }),
    };
    mudou = true;
  }
  return mudou;
}

const minutos = (iso: string) => Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));
const chaveDa = (codigo: string, id: string) => `${codigo}|${id}`;

// horas de trabalho de cada etapa até agora, por `codigo|etapa`
export function medirHoras(dados: DadosOrbis, agora: string): Map<string, number>
{
  const pessoas = new Map(dados.pessoas.map((p) => [p.id, p]));
  const ausente = (p: Pessoa | undefined, dia: string) => (p?.ausencias ?? []).some((a) => a.de <= dia && dia <= a.ate);
  const agenda = new Map<string, { chave: string; de: number; ate: number }[]>();
  for (const [codigo, etapas] of Object.entries(dados.etapasOrbis ?? {}))
  {
    for (const e of etapas)
    {
      // sem responsável, a demanda conta sozinha
      const quem = e.pessoa ?? `sem:${codigo}`;
      for (const t of e.trechos)
      {
        const fim = t.ate ?? agora;
        if (fim <= t.de) continue;
        const [primeiro, ultimo] = [t.de.slice(0, 10), fim.slice(0, 10)];
        for (let dia = primeiro; dia <= ultimo; dia = somarDias(dia, 1))
        {
          const mesmoDia = primeiro === ultimo;
          if (!mesmoDia && (!ehDiaUtil(dia, definicoesPadrao.feriados) || ausente(pessoas.get(quem), dia))) continue;
          const de = dia === primeiro ? minutos(t.de) : INICIO_DO_DIA;
          const ate = dia === ultimo ? minutos(fim) : FIM_DO_DIA;
          const faixa = mesmoDia ? { de, ate } : { de: Math.max(de, INICIO_DO_DIA), ate: Math.min(ate, FIM_DO_DIA) };
          if (faixa.ate <= faixa.de) continue;
          const chaveDia = `${quem}|${dia}`;
          agenda.set(chaveDia, [...(agenda.get(chaveDia) ?? []), { chave: chaveDa(codigo, e.id), ...faixa }]);
        }
      }
    }
  }

  const total = new Map<string, number>();
  for (const [chaveDia, faixas] of agenda)
  {
    const pessoa = pessoas.get(chaveDia.slice(0, chaveDia.lastIndexOf('|')));
    const teto = ((pessoa?.capacidadeHorasSemana || 40) / 5) * 60;
    const cortes = [...new Set(faixas.flatMap((f) => [f.de, f.ate]))].sort((a, b) => a - b);
    const doDia = new Map<string, number>();
    for (let i = 1; i < cortes.length; i++)
    {
      const ativas = faixas.filter((f) => f.de < cortes[i]! && f.ate > cortes[i - 1]!);
      for (const f of ativas) doDia.set(f.chave, (doDia.get(f.chave) ?? 0) + (cortes[i]! - cortes[i - 1]!) / ativas.length);
    }
    const soma = [...doDia.values()].reduce((s, m) => s + m, 0);
    const fator = soma > teto ? teto / soma : 1;
    for (const [chave, m] of doDia) total.set(chave, (total.get(chave) ?? 0) + (m * fator) / 60);
  }
  return total;
}

const umaCasa = (n: number) => Math.round(n * 10) / 10;

export function horasDaEtapa(codigo: string, e: EtapaOrbis, medidas: Map<string, number>): number | undefined
{
  if (e.horasCorrigidas !== undefined) return e.horasCorrigidas;
  return e.trechos.length ? umaCasa(medidas.get(chaveDa(codigo, e.id)) ?? 0) : undefined;
}

// soma da demanda; sem nenhuma etapa medida, não existe hora real
export function horasReais(dados: DadosOrbis, codigo: string, medidas: Map<string, number>): number | undefined
{
  const horas = (dados.etapasOrbis?.[codigo] ?? []).map((e) => horasDaEtapa(codigo, e, medidas)).filter((h): h is number => h !== undefined);
  return horas.length ? umaCasa(horas.reduce((s, h) => s + h, 0)) : undefined;
}

// dias úteis desde que a etapa aberta começou, para lembrar de quem esqueceu de concluir
export function diasRodando(e: EtapaOrbis, hoje: string): number
{
  const aberto = e.trechos.find((t) => !t.ate);
  if (!aberto) return 0;
  let dias = 0;
  for (let dia = somarDias(aberto.de.slice(0, 10), 1); dia <= hoje; dia = somarDias(dia, 1)) if (ehDiaUtil(dia, definicoesPadrao.feriados)) dias += 1;
  return dias;
}

// mediana da hora real das demandas concluídas do mesmo tipo, quando já existem três medidas
export function medianaMedida(dados: DadosOrbis, categoria: CategoriaTipo, agora: string): { horas: number; n: number } | undefined
{
  const codigos = Object.keys(dados.etapasOrbis ?? {});
  if (codigos.length < MINIMO_DE_MEDIDAS) return undefined;
  const cards = new Map<string, CardSnapshot>();
  for (const f of [...dados.fotos].sort((a, b) => a.data.localeCompare(b.data))) for (const c of f.cards ?? []) if (dados.etapasOrbis![c.codigo]) cards.set(c.codigo, c);
  const medidas = medirHoras(dados, agora);
  const valores = [...cards.values()]
    .filter((c) => estaConcluido(c) && !/cancelad/i.test(c.statusCard ?? '') && categoriaDoTipo(c.sistema) === categoria)
    .map((c) => horasReais(dados, c.codigo, medidas) ?? 0)
    .filter((h) => h > 0);
  return valores.length >= MINIMO_DE_MEDIDAS ? { horas: Math.max(0.5, Math.round(percentil(valores, 0.5) * 2) / 2), n: valores.length } : undefined;
}
