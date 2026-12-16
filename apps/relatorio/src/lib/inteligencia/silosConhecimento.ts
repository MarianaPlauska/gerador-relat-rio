import { somarDias, type Pessoa, type Snapshot } from '@supervisao/core';
import { extrairModulos, type ItemGitMd } from '../correlacao/motorCorrelacao.ts';
import { horasDaDemanda, nomeDoDono } from '../visao.ts';

export const SILOS = { janelaDias: 60, concentracao: 0.75, minCards: 3 } as const;

export interface EntradaSilos
{
  fotos: Snapshot[];
  gitMd: ItemGitMd[];
  pessoas: Pessoa[];
  hoje: string;
}

export interface SiloConhecimento
{
  modulo: string;
  pessoa: string;
  demandas: number;
  totalDemandas: number;
  horas: number;
  totalHoras: number;
  // maior entre a fatia de demandas e a fatia de horas
  concentracao: number;
  codigos: string[];
  sugestao: string;
}

interface Registro { codigo: string; modulo: string; pessoa: string; horas: number }

const umaCasa = (n: number) => Math.round(n * 10) / 10;

export function detectarSilos(e: EntradaSilos): SiloConhecimento[]
{
  const inicio = somarDias(e.hoje, -SILOS.janelaDias);
  const naJanela = (data?: string) => !!data && data.slice(0, 10) >= inicio && data.slice(0, 10) <= e.hoje;

  // a leitura mais recente de cada card dentro da janela
  const ultimo = new Map<string, Snapshot['cards'][number]>();
  for (const foto of [...e.fotos].filter((f) => naJanela(f.data)).sort((a, b) => a.data.localeCompare(b.data)))
    for (const card of foto.cards ?? []) ultimo.set(card.codigo.toUpperCase(), card);

  const registros: Registro[] = [];
  for (const [codigo, card] of ultimo)
  {
    const pessoa = nomeDoDono(card, e.pessoas);
    if (!pessoa) continue;
    for (const modulo of extrairModulos(`${card.sistema ?? ''} ${card.titulo ?? ''} ${card.assunto ?? ''}`))
      registros.push({ codigo, modulo, pessoa, horas: horasDaDemanda(card) });
  }
  for (const item of e.gitMd)
  {
    if (!item.autor || !naJanela(item.data) || item.codigos.some((c) => ultimo.has(c.toUpperCase()))) continue;
    for (const modulo of item.modulos) registros.push({ codigo: item.codigos[0] ?? item.titulo, modulo, pessoa: item.autor, horas: 0 });
  }

  const porModulo = new Map<string, Registro[]>();
  for (const r of registros) porModulo.set(r.modulo, [...(porModulo.get(r.modulo) ?? []), r]);

  const silos: SiloConhecimento[] = [];
  for (const [modulo, lista] of porModulo)
  {
    if (lista.length < SILOS.minCards) continue;
    const totalHoras = lista.reduce((s, r) => s + r.horas, 0);
    const porPessoa = new Map<string, Registro[]>();
    for (const r of lista) porPessoa.set(r.pessoa, [...(porPessoa.get(r.pessoa) ?? []), r]);
    const ranking = [...porPessoa.entries()]
      .map(([pessoa, rs]) => ({ pessoa, rs, horas: rs.reduce((s, r) => s + r.horas, 0) }))
      .sort((a, b) => b.rs.length - a.rs.length || b.horas - a.horas);
    const topo = ranking[0]!;
    const fatiaDemandas = topo.rs.length / lista.length;
    const fatiaHoras = totalHoras > 0 ? topo.horas / totalHoras : 0;
    const concentracao = Math.max(fatiaDemandas, fatiaHoras);
    if (concentracao < SILOS.concentracao) continue;
    const parceiro = ranking[1]?.pessoa;
    silos.push({
      modulo,
      pessoa: topo.pessoa,
      demandas: topo.rs.length,
      totalDemandas: lista.length,
      horas: umaCasa(topo.horas),
      totalHoras: umaCasa(totalHoras),
      concentracao: Math.round(concentracao * 100) / 100,
      codigos: topo.rs.map((r) => r.codigo),
      sugestao: parceiro
        ? `Revisão cruzada com ${parceiro} no próximo card de ${modulo}`
        : `Pôr outra pessoa na revisão do próximo card de ${modulo}`,
    });
  }
  return silos.sort((a, b) => b.concentracao - a.concentracao || b.totalDemandas - a.totalDemandas);
}
