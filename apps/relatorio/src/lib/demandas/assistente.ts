import { estaConcluido, type CardSnapshot } from '@supervisao/core';
import type { Dados } from '../armazenamento.ts';
import { anonimizarTexto } from '../correlacao/dossie.ts';
import { fotoDoProjeto, projetoAtivo } from '../minhasDemandas.ts';
import { camposDe, type CamposDemanda, type Complexidade, type DadosOrbis } from './crudDemandas.ts';

export interface DemandaSugerida
{
  codigo: string | null;
  titulo: string;
  modulo: string | null;
  prioridade: 'Alta' | 'Média' | 'Baixa' | null;
  complexidade: Complexidade | null;
  prazoSugerido: string | null;
  dependeDe: string[];
  bloqueioExterno: string | null;
}

export interface Mudanca
{
  campo: string;
  antes: string;
  depois: string;
}

// só números que o motor e o painel já calcularam; pessoas viram P1, P2... antes de sair do navegador
export function snapshotCopiloto(dados: Dados, projeto = projetoAtivo(dados))
{
  const foto = fotoDoProjeto(dados, projeto);
  const apelido = new Map(dados.pessoas.map((p, i) => [p.id, `P${i + 1}`]));
  const quem = (id?: string) => (id ? apelido.get(id) ?? 'externo' : undefined);
  const abertas = (foto?.cards ?? []).filter((c) => !estaConcluido(c));
  const horasPorPessoa = new Map<string, number>();
  for (const c of abertas)
  {
    const p = c.responsavelEtapaAtual ?? c.responsaveis[0];
    if (p && c.horasEstimadas) horasPorPessoa.set(p, (horasPorPessoa.get(p) ?? 0) + c.horasEstimadas);
  }
  return {
    projeto,
    dataDaFoto: foto?.data ?? null,
    totaisDoPainel: foto?.totais ?? {},
    pessoas: dados.pessoas
      .filter((p) => !p.removidaDaOrganizacao)
      .map((p) => ({ pessoa: quem(p.id), capacidadeHorasSemana: p.capacidadeHorasSemana, horasEstimadasAbertas: horasPorPessoa.get(p.id) ?? 0 })),
    demandas: abertas.slice(0, 120).map((c: CardSnapshot) => ({
      codigo: c.codigo,
      titulo: anonimizarTexto(c.titulo ?? c.assunto ?? ''),
      modulo: c.sistema,
      prioridade: c.prioridadeCard,
      complexidade: c.criticidade,
      ritmo: c.ritmoPainel,
      situacao: c.situacao,
      status: c.statusCard,
      etapaAtual: c.etapaAtual,
      etapas: c.etapasTotal ? `${c.etapasConcluidas ?? 0}/${c.etapasTotal}` : undefined,
      vencimento: c.vencimento,
      previsao: c.previsao,
      atrasoDias: c.atrasoDias,
      horasEstimadas: c.horasEstimadas,
      responsavel: quem(c.responsavelEtapaAtual ?? c.responsaveis[0]),
      dependeDe: c.cardsRelacionados,
    })),
  };
}

export function camposDaSugestao(s: DemandaSugerida, base?: CamposDemanda): CamposDemanda
{
  return {
    ...(base ?? { titulo: '' }),
    titulo: s.titulo,
    modulo: s.modulo ?? base?.modulo,
    prioridade: s.prioridade ?? base?.prioridade,
    complexidade: s.complexidade ?? base?.complexidade,
    prazo: s.prazoSugerido ?? base?.prazo,
    dependeDe: s.dependeDe.length ? s.dependeDe : base?.dependeDe,
    descricao: s.bloqueioExterno ? [base?.descricao, `Bloqueio externo: ${s.bloqueioExterno}`].filter(Boolean).join('\n') : base?.descricao,
  };
}

const rotulos: [keyof CamposDemanda, string][] = [
  ['titulo', 'Título'], ['modulo', 'Módulo'], ['prioridade', 'Prioridade'], ['complexidade', 'Complexidade'],
  ['prazo', 'Prazo'], ['dependeDe', 'Depende de'], ['descricao', 'Descrição'],
  ['responsavel', 'Responsável'], ['etapaAtual', 'Etapa'], ['status', 'Status'],
];

const mostrar = (v: unknown) => (Array.isArray(v) ? v.join(', ') : v === undefined || v === null ? '' : String(v));

export function mudancas(antes: CamposDemanda | undefined, depois: CamposDemanda): Mudanca[]
{
  return rotulos
    .map(([campo, nome]) => ({ campo: nome, antes: mostrar(antes?.[campo]), depois: mostrar(depois[campo]) }))
    .filter((m) => m.antes !== m.depois);
}

export function camposAtuais(dados: DadosOrbis, codigo: string | null, projeto?: string): CamposDemanda | undefined
{
  if (!codigo) return undefined;
  const card = fotoDoProjeto(dados, (projeto || projetoAtivo(dados)).toUpperCase())?.cards.find((c) => c.codigo === codigo);
  return card ? camposDe(card, dados.demandasExtras?.[codigo]) : undefined;
}
