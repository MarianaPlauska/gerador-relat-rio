import type { CardSnapshot } from '@supervisao/core';
import { nomeDoDono } from '../visao.ts';
import type { CampoHistorico, DadosOrbis } from './crudDemandas.ts';
import { limpar, type PedidoEntrada } from './entrada.ts';
import { horasDaEtapa, medirHoras, SEM_DATA } from './etapas.ts';

// Linha do tempo de uma demanda: o que foi feito no Orbis e o que mudou entre as leituras do AVANT.

export interface EventoHistorico
{
  // com hora quando foi no Orbis; só o dia quando veio de uma leitura
  em: string;
  origem: 'orbis' | 'avant';
  por: string;
  texto: string;
  de?: string | undefined;
  para?: string | undefined;
  detalhe?: string | undefined;
}

const NOMES: Record<CampoHistorico, string> = {
  etapa: 'Etapa', status: 'Status', titulo: 'Título', descricao: 'Descrição', modulo: 'Módulo', tipo: 'Tipo', responsavel: 'Responsável',
  prioridade: 'Prioridade', complexidade: 'Complexidade', horas: 'Horas previstas', prazo: 'Prazo', dependencias: 'Dependências',
  criterios: 'Critérios de aceite', pr: 'Link do PR',
};

const dataBr = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).split('-').reverse().join('/') : iso);
const horasBr = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}h`;

const COMPARADOS: [CampoHistorico, (c: CardSnapshot) => string][] = [
  ['status', (c) => c.statusCard ?? ''],
  ['prazo', (c) => (c.vencimento ?? c.previsao ?? '').slice(0, 10)],
  ['responsavel', (c) => c.responsavelEtapaAtual ?? c.responsaveis[0] ?? ''],
  ['etapa', (c) => c.etapaAtual ?? ''],
  ['prioridade', (c) => c.prioridadeCard ?? ''],
];

function daEntrada(p: PedidoEntrada, codigo: string): EventoHistorico[]
{
  const eventos: EventoHistorico[] = [];
  const quem = p.de ? `, de ${p.de}` : '';
  const chegada = { em: p.chegouEm, por: p.registradoPor, origem: 'orbis' as const };
  if (p.estado === 'duplicada' && p.codigo === codigo)
  {
    if (p.cardAvant) eventos.push({ em: p.decididaEm!, por: p.decididaPor ?? '', origem: 'orbis', texto: `${p.cardAvant} marcada como repetida desta`, detalhe: p.titulo });
    else eventos.push({ ...chegada, texto: `Pedido repetido por ${p.origem}${quem}`, detalhe: [p.titulo, p.descricao].filter(Boolean).join('\n') });
    return eventos;
  }
  if (!p.cardAvant) eventos.push({ ...chegada, texto: `Pedido chegou por ${p.origem}${quem}` });
  if (!p.decididaEm) return eventos;
  const decisao = p.estado === 'aceita' ? 'Aceita na entrada'
    : p.estado === 'recusada' ? 'Recusada na entrada, fora do plano da semana'
      : p.estado === 'duplicada' ? `Marcada como repetida de ${p.codigo}`
        : p.estado === 'adiada' ? `Adiada na entrada até ${dataBr(p.adiadaAte ?? '')}` : '';
  if (decisao) eventos.push({ em: p.decididaEm, por: p.decididaPor ?? '', origem: 'orbis', texto: decisao, detalhe: p.motivo });
  return eventos;
}

function dasLeituras(dados: DadosOrbis, codigo: string, mostrar: (campo: CampoHistorico, valor: string) => string): EventoHistorico[]
{
  const leituras = dados.fotos
    .flatMap((f) => f.cards?.filter((c) => c.codigo === codigo).map((card) => ({ data: f.data, card })) ?? [])
    .sort((a, b) => a.data.localeCompare(b.data));
  const primeira = leituras[0];
  if (!primeira) return [];
  const eventos: EventoHistorico[] = [];
  const nativa = !!dados.nativas?.[codigo];
  if (!nativa)
  {
    const abertura = leituras.at(-1)!.card.abertura ?? primeira.card.abertura;
    eventos.push({ em: (abertura ?? primeira.data).slice(0, 10), por: 'AVANT', origem: 'avant', texto: abertura ? 'Aberta no AVANT' : 'Apareceu na leitura do AVANT' });
  }
  const doOrbis = (dados.transicoes ?? []).filter((t) => t.codigo === codigo);
  for (let i = 1; i < leituras.length; i++)
  {
    const [antes, depois] = [leituras[i - 1]!, leituras[i]!];
    for (const [campo, ler] of COMPARADOS)
    {
      const [de, para] = [ler(antes.card), ler(depois.card)];
      // print parcial não traz todos os campos: valor que sumiu não é mudança
      if (!para || de === para) continue;
      // o nome da etapa marcada no Orbis também vai para o card
      if (campo === 'etapa' && dados.etapasOrbis?.[codigo]?.some((e) => e.nome === para)) continue;
      if (doOrbis.some((t) => t.campo === campo && (t.para === para || t.para === mostrar(campo, para)) && t.em.slice(0, 10) >= antes.data)) continue;
      eventos.push({ em: depois.data, por: 'AVANT', origem: 'avant', texto: NOMES[campo], de: mostrar(campo, de), para: mostrar(campo, para) });
    }
  }
  return eventos;
}

export function historicoDe(dados: DadosOrbis, codigo: string, agora: string): EventoHistorico[]
{
  const pessoa = (id: string) => (id ? nomeDoDono({ codigo, responsaveis: [id], origens: [] } as CardSnapshot, dados.pessoas) : '');
  const mostrar = (campo: CampoHistorico, valor: string) =>
    campo === 'responsavel' ? pessoa(valor) : campo === 'prazo' ? dataBr(valor) : campo === 'horas' && valor ? horasBr(Number(valor)) : campo === 'titulo' ? limpar(valor) : valor;
  const extras = dados.demandasExtras?.[codigo];
  const eventos: EventoHistorico[] = dasLeituras(dados, codigo, mostrar);

  if (dados.nativas?.[codigo] && extras?.criadaEm) eventos.push({ em: extras.criadaEm, por: extras.criadaPor ?? '', origem: 'orbis', texto: 'Demanda criada no Orbis' });
  for (const p of dados.entrada ?? []) if (p.codigo === codigo || p.cardAvant === codigo) eventos.push(...daEntrada(p, codigo));

  for (const t of dados.transicoes ?? [])
  {
    // o nascimento já aparece como "criada"
    if (t.codigo !== codigo || (!t.de && t.em === extras?.criadaEm)) continue;
    const semValores = t.campo === 'descricao' || t.campo === 'criterios';
    eventos.push({ em: t.em, por: t.por, origem: 'orbis', texto: semValores ? `${NOMES[t.campo]} alterad${t.campo === 'descricao' ? 'a' : 'os'}` : NOMES[t.campo], ...(semValores ? {} : { de: mostrar(t.campo, t.de), para: mostrar(t.campo, t.para) }) });
  }

  for (const n of extras?.notas ?? []) eventos.push({ em: n.em, por: n.por, origem: 'orbis', texto: n.retrabalho ? 'Voltou para ajuste' : 'Nota', detalhe: n.texto });

  const etapas = dados.etapasOrbis?.[codigo] ?? [];
  const medidas = etapas.length ? medirHoras(dados, agora) : new Map<string, number>();
  for (const e of etapas)
  {
    e.trechos.forEach((t, i) =>
    {
      eventos.push({ em: t.de, por: t.por, origem: 'orbis', texto: `${i ? 'Retomou' : 'Começou'} a etapa ${e.nome}` });
      if (t.ate && t.ate !== e.feitaEm) eventos.push({ em: t.ate, por: t.fechadoPor ?? '', origem: 'orbis', texto: `Pausou a etapa ${e.nome}` });
    });
    if (!e.feitaEm || e.feitaEm === SEM_DATA) continue;
    const horas = horasDaEtapa(codigo, e, medidas);
    eventos.push({ em: e.feitaEm, por: e.feitaPor ?? '', origem: e.feitaPor === 'AVANT' ? 'avant' : 'orbis', texto: `Concluiu a etapa ${e.nome}`, ...(horas ? { detalhe: `${horasBr(horas)} de trabalho` } : {}) });
  }

  for (const [semana, gov] of Object.entries(dados.governancaSemanal ?? {}))
  {
    const saida = gov.saiuDaMeta?.[codigo];
    if (saida) eventos.push({ em: saida.em, por: '', origem: 'orbis', texto: `Saiu da semana de ${dataBr(semana).slice(0, 5)}`, detalhe: saida.motivo });
    const nova = gov.renegociacoes?.[codigo];
    if (nova) eventos.push({ em: nova.em, por: '', origem: 'orbis', texto: 'Prazo renegociado', de: dataBr(nova.prazoOriginal ?? ''), para: dataBr(nova.prazoNovo ?? '') });
  }
  return eventos.filter((e) => e.em).sort((a, b) => b.em.localeCompare(a.em));
}

export function porDia(eventos: EventoHistorico[]): { dia: string; eventos: EventoHistorico[] }[]
{
  const dias: { dia: string; eventos: EventoHistorico[] }[] = [];
  for (const e of eventos)
  {
    const dia = e.em.slice(0, 10);
    if (dias.at(-1)?.dia !== dia) dias.push({ dia, eventos: [] });
    dias.at(-1)!.eventos.push(e);
  }
  return dias;
}
