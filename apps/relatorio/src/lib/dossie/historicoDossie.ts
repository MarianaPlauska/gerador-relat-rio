import type { HistoricoDossie } from './typesDossie.ts';

export interface TarefaHistorico
{
  responsavel: string;
  concluida: boolean;
  horas?: number | undefined;
  tipo: string;
}

const MINIMO_PARA_PRAZO_SEGURO = 5;
const umaCasa = (n: number) => Math.round(n * 10) / 10;

// tempo que cobre a fatia pedida das entregas, com as tarefas em fila da mais rápida para a mais demorada
export function tempoQueCobre(horas: number[], pct: number): number | undefined
{
  if (!horas.length) return undefined;
  const fila = horas.toSorted((a, b) => a - b);
  return umaCasa(fila[Math.max(0, Math.ceil((pct / 100) * fila.length) - 1)]!);
}

function tempos(horas: number[], metaPct: number): { horasComum?: number; horasSeguras?: number }
{
  const comum = tempoQueCobre(horas, 50);
  const seguras = horas.length >= MINIMO_PARA_PRAZO_SEGURO ? tempoQueCobre(horas, metaPct) : undefined;
  return { ...(comum !== undefined ? { horasComum: comum } : {}), ...(seguras !== undefined ? { horasSeguras: seguras } : {}) };
}

export function montarHistorico(tarefas: TarefaHistorico[], metaPct = 85): HistoricoDossie | undefined
{
  const entregues = tarefas.filter((t) => t.concluida);
  if (!entregues.length) return undefined;
  const horasDe = (lista: TarefaHistorico[]) => lista.flatMap((t) => (t.horas && t.horas > 0 ? [t.horas] : []));
  const nomes = [...new Set(entregues.map((t) => t.responsavel).filter(Boolean))];
  return {
    total: tarefas.length,
    entregues: entregues.length,
    suporte: tarefas.filter((t) => /suporte/i.test(t.tipo)).length,
    ...tempos(horasDe(entregues), metaPct),
    pessoas: nomes.map((nome) =>
    {
      const dela = entregues.filter((t) => t.responsavel === nome);
      return { nome, entregues: dela.length, ...tempos(horasDe(dela), metaPct) };
    }),
  };
}
