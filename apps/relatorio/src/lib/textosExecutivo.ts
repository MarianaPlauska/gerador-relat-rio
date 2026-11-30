import
{
  analisarTimeNoProjeto, definicoesPadrao, estaConcluido, vencendoEm48h,
  type CardSnapshot,
} from '@supervisao/core';
import type { Dados } from './armazenamento.ts';
import { prazoPelasDatas } from './triagem.ts';
import { historicoDasSemanas, metaDoMes } from './governanca.ts';
import type { Contexto } from './semana.ts';

export const MODELOS_EXECUTIVOS = ['extrato-segunda', 'fechamento-sexta', 'diretoria'] as const;

export interface LinhaPlano
{
  id: string;
  titulo: string;
  prioridade: string;
  etapas: string;
  horas: string;
  prazo: string;
  responsavel: string;
  porque: string;
}

export interface LinhaRisco
{
  codigo: string;
  motivo: string;
  acao: string;
}

export interface LinhaComparativo
{
  id: string;
  titulo: string;
  responsavel: string;
  estimado: string;
  realizado: string;
  desvio: string;
}

export interface PainelExecutivo
{
  demandas: number;
  horas: number;
  capacidade: number;
  riscos: LinhaRisco[];
  entradas?: number;
  saidas?: number;
  cresceu2: boolean;
  prazo?: number;
  vencidas: number;
  meta: number;
  qualidade?: number;
  grupos: { nome: string; linhas: LinhaPlano[] }[];
  comparativo: LinhaComparativo[];
  resumoExtrato: string;
  resumoFechamento: string;
  decisoes: string;
  proximos: string;
}

const dataCurta = (iso?: string) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '-');
const tituloDe = (c: CardSnapshot) => c.assunto || c.titulo || 'Sem título';
const normalizar = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');

export function limparGlifo(texto: string): string
{
  return texto.replaceAll('≤', 'ate ').replaceAll('≥', 'de ').replace(/[ \t]{2,}/g, ' ').trim();
}

function porqueDaLinha(titulo: string, porque?: string): string
{
  const texto = limparGlifo(porque ?? '');
  if (!texto) return '-';
  const tituloLimpo = normalizar(titulo);
  const motivo = normalizar(texto);
  const depoisDosDoisPontos = normalizar(texto.split(':').pop() ?? texto);
  if (!motivo || motivo === tituloLimpo || motivo.endsWith(tituloLimpo) || tituloLimpo.endsWith(motivo) || depoisDosDoisPontos === tituloLimpo) return '-';
  return texto;
}
const dono = (c: CardSnapshot) => c.responsavelEtapaAtual ?? c.responsaveis[0];
const prioridadeAlta = (c: CardSnapshot) => /cr[ií]t|alta|urgent/i.test(c.prioridadeCard ?? '');

const etapaGenerica = (nome: string) => /^(valida[cç][aã]o dos requisitos|implementa[cç][aã]o|valida[cç][aã]o final e conclus[aã]o|concluir)$/i.test(nome.trim());

function etapasTexto(c: CardSnapshot, confirmadas?: string[]): string
{
  if (confirmadas?.length) return confirmadas.join(', ');
  const proprias = (c.etapas ?? []).filter((e) => e.origemEtapa !== 'automatica' && !etapaGenerica(e.nome));
  if (proprias.length) return proprias.map((e) => e.nome).join(', ');
  return '-';
}

function realizado(c: CardSnapshot): string
{
  if (estaConcluido(c)) return 'Concluído';
  if (c.etapaAtualStatus === 'parada_na_fila' || c.situacao === 'atrasado') return 'Parado';
  return 'Em andamento';
}

export function painelExecutivo(dados: Dados, ctx: Contexto, qualidadeInformada?: number, revisoes?: Record<string, { titulo?: string; porque?: string; fora?: boolean }>): PainelExecutivo
{
  const cards = (ctx.atual.foto?.cards ?? [])
    .filter((c) => !revisoes?.[c.codigo]?.fora)
    .map((c) =>
    {
      const revisao = revisoes?.[c.codigo];
      if (!revisao) return c;
      return { ...c, ...(revisao.titulo !== undefined ? { titulo: revisao.titulo } : {}), ...(revisao.porque !== undefined ? { porque: revisao.porque } : {}) };
    });
  const abertos = cards.filter((c) => !estaConcluido(c));
  const nome = (id?: string) => dados.pessoas.find((p) => p.id === id)?.nome ?? id ?? 'Sem responsável';
  const gov = dados.governancaSemanal?.[ctx.atual.inicio];
  const fila = historicoDasSemanas(dados, ctx.atual.inicio);
  const ultima = fila.at(-1);
  const analise = analisarTimeNoProjeto({
    pessoas: dados.pessoas,
    fotos: dados.fotos,
    planos: dados.planos,
    pasta: dados.prefixo,
    semanaInicio: ctx.atual.inicio,
    semanaFim: ctx.fim,
    hoje: ctx.fim,
  });
  const sobrecarga = new Map(analise.filter((p) => p.estagioCritico).map((p) => [p.pessoa.id, p]));
  const em48 = new Map(vencendoEm48h(cards, ctx.fim, definicoesPadrao.feriados).map((v) => [v.card.codigo, v]));

  const riscos: LinhaRisco[] = [];
  for (const card of abertos)
  {
    const pessoa = dono(card);
    const carga = pessoa ? sobrecarga.get(pessoa) : undefined;
    const prazo = em48.get(card.codigo);
    const motivos: string[] = [];
    if (prazo) motivos.push('Prazo ate 48h');
    for (const flag of [...(card.motivosRisco ?? []), ...(card.avisosLeitura ?? [])])
    {
      const limpo = limparGlifo(flag);
      if (limpo && !motivos.includes(limpo)) motivos.push(limpo);
    }
    if (prioridadeAlta(card) && !motivos.some((m) => /cr[ií]tica/i.test(m))) motivos.push(`Prioridade ${card.prioridadeCard}`);
    if (carga) motivos.push(`Sobrecarga de ${nome(pessoa)} (${carga.horasEstipuladasSemana}h de ${carga.capacidadeHorasSemana}h)`);
    if (!motivos.length) continue;
    const acao = carga
      ? `Repartir a carga de ${nome(pessoa)} antes de manter ${card.codigo} nesta semana.`
      : prazo
        ? `Antecipar a decisão de ${card.codigo}: o prazo cabe em ${prazo.diasUteis * 24}h.`
        : `Destravar ${card.codigo} com ${nome(pessoa)} ainda nesta semana.`;
    riscos.push({ codigo: card.codigo, motivo: motivos.join('; '), acao });
  }

  const porNome = new Map<string, LinhaPlano[]>();
  for (const card of abertos)
  {
    const responsavel = nome(dono(card));
    const titulo = tituloDe(card);
    const nota = dados.anotacoesDemandas?.[card.codigo];
    const linha: LinhaPlano = {
      id: card.codigo,
      titulo,
      prioridade: card.prioridadeCard || '-',
      etapas: etapasTexto(card, nota?.etapas),
      horas: card.horasEstimadas ? `${card.horasEstimadas}h` : '-',
      prazo: dataCurta(card.vencimento ?? card.previsao),
      responsavel,
      porque: porqueDaLinha(titulo, nota?.porque || nota?.justificativaAtraso || card.porque),
    };
    porNome.set(responsavel, [...(porNome.get(responsavel) ?? []), linha]);
  }

  const horas = abertos.reduce((soma, c) => soma + (c.horasEstimadas ?? 0), 0);
  const donos = new Set(abertos.map(dono).filter((id): id is string => !!id));
  const capacidade = [...donos].reduce((soma, id) => soma + (dados.pessoas.find((p) => p.id === id)?.capacidadeHorasSemana ?? 40), 0);
  const concluidos = cards.filter(estaConcluido);
  const semRetrabalho = concluidos.filter((c) => !c.reaberto).length;
  const qualidadeCalculada = concluidos.length ? Math.round((semRetrabalho / concluidos.length) * 100) : undefined;
  const totais = ctx.atual.foto?.totais;
  const qualidade = qualidadeInformada ?? gov?.qualidadeManualPct ?? totais?.qualidadePct ?? totais?.eficienciaQualidade ?? qualidadeCalculada;
  const pelasDatas = prazoPelasDatas(cards, ctx.fim);
  const prazo = pelasDatas.vencidas > 0 ? pelasDatas.pct : (pelasDatas.pct ?? totais?.dentroDoPrazoPct);
  const meta = metaDoMes(ctx.fim);
  const extrato = gov?.extrato?.linhas ?? [];
  const comparativo: LinhaComparativo[] = (extrato.length ? extrato.map((linha) =>
  {
    const card = cards.find((c) => c.codigo === linha.codigo);
    return {
      id: linha.codigo,
      titulo: linha.titulo,
      responsavel: linha.responsavel,
      estimado: `${linha.porque !== '-' ? `${linha.porque}. ` : ''}${linha.horas ? `${linha.horas}h` : 'sem hora'}; ${linha.etapas || 'sem etapas'}`,
      realizado: card ? `${realizado(card)}${card.etapas?.length ? `; ${card.etapas.filter((e) => e.situacao === 'concluida').length}/${card.etapas.length} etapas feitas` : ''}` : 'Saiu da fila',
      desvio: card?.atrasoDias ? `${card.atrasoDias}d de atraso` : linha.prazo && card?.previsao && card.previsao !== linha.prazo ? `prazo de ${linha.prazo} para ${dataCurta(card.previsao)}` : card ? 'Sem desvio de prazo' : 'Não aparece na leitura de sexta',
    };
  }) : cards.map((card) =>
  {
    const etapasFeitas = card.etapas?.filter((e) => e.situacao === 'concluida').length ?? card.etapasConcluidas ?? 0;
    const etapasTotal = card.etapas?.length ?? card.etapasTotal ?? 0;
    const desvio = card.atrasoDias ? `${card.atrasoDias}d de atraso` : etapasTotal ? `${etapasFeitas}/${etapasTotal} etapas` : '-';
    return {
      id: card.codigo,
      titulo: tituloDe(card),
      responsavel: nome(dono(card)),
      estimado: `${card.porque?.trim() || 'Sem porquê'}. ${card.horasEstimadas ? `${card.horasEstimadas}h` : 'sem hora'}; ${etapasTotal || '-'} etapas`,
      realizado: `${realizado(card)}; ${etapasFeitas}/${etapasTotal || 0} etapas feitas`,
      desvio,
    };
  }));

  const emRisco = riscos.length;
  const carga = capacidade ? `${horas}h de ${capacidade}h` : `${horas}h`;
  const backlog = ultima?.cresceu2Seguidas
    ? 'O backlog cresceu por 2 semanas seguidas.'
    : ultima?.saidasOk === false
      ? 'Nesta semana entrou mais do que saiu.'
      : 'As saídas cobrem as entradas, ou ainda não há fila medida.';
  const ids = riscos.slice(0, 4).map((r) => r.codigo).join(', ');
  const pessoasCheias = [...sobrecarga.values()].map((p) => p.pessoa.nome).join(', ');
  const resumoExtrato = `${abertos.length} demandas abertas nesta semana, com ${carga} de carga estimada. ${emRisco} ${emRisco === 1 ? 'pede' : 'pedem'} ação com pelo menos 48h de antecedência${ids ? ` (${ids})` : ''}. ${backlog}`;
  const prazoTexto = prazo !== undefined ? `${prazo}% dentro do prazo, meta do mês ${meta}%` : `meta do mês ${meta}%, ainda sem leitura de prazo`;
  const qualidadeTexto = qualidade !== undefined ? `qualidade em ${qualidade}% (meta 95%)` : 'qualidade ainda sem leitura';
  const resumoFechamento = `Fechamento da semana: ${prazoTexto} e ${qualidadeTexto}. ${comparativo.filter((l) => l.realizado === 'Concluído').length} concluídas, ${comparativo.filter((l) => l.realizado === 'Em andamento').length} em andamento. ${backlog}`;
  const decisoes = riscos.length
    ? riscos.slice(0, 6).map((r) => `- ${r.codigo}: ${r.acao}`).join('\n')
    : '- Nenhuma decisão pendente com os dados lidos nesta semana.';
  const andamento = abertos.slice(0, 6);
  const proximos = [
    ...(pessoasCheias ? [`- Rever a carga de ${pessoasCheias} antes de aceitar demanda nova.`] : []),
    ...andamento.map((c) => `- ${c.codigo} com ${nome(dono(c))}: ${realizado(c) === 'Parado' ? 'destravar' : 'seguir'} até ${dataCurta(c.vencimento ?? c.previsao)}.`),
  ].join('\n') || '- Sem demanda aberta nesta leitura.';

  return {
    demandas: abertos.length,
    horas,
    capacidade,
    riscos,
    entradas: ultima?.entradas ?? gov?.entradasSemana,
    saidas: ultima?.saidas ?? gov?.saidasSemana,
    cresceu2: !!ultima?.cresceu2Seguidas,
    prazo,
    vencidas: pelasDatas.vencidas,
    meta,
    qualidade,
    grupos: [...porNome.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([nomeGrupo, linhas]) => ({ nome: nomeGrupo, linhas })),
    comparativo,
    resumoExtrato,
    resumoFechamento,
    decisoes,
    proximos,
  };
}
