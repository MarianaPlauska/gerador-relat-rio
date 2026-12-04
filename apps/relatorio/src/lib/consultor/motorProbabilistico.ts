import { probabilidadeAcima } from './beta.ts';
import type { AuditoriaSalva, CausaRaiz, DiagnosticoConsultor, LeituraAvant, LeituraGit, PainelConsultor } from './tipos.ts';

const casa = (n: number) => Math.round(n * 10) / 10;
const META = 0.85 as const;

export function semanasDoMes(mes: string): number
{
  if (!/^\d{4}-\d{2}$/.test(mes)) return 0;
  const [ano, mesNumero] = mes.split('-').map(Number);
  const fim = new Date(Date.UTC(ano!, mesNumero!, 0));
  const vistas = new Set<string>();
  for (let dia = 1; dia <= fim.getUTCDate(); dia++)
  {
    const data = new Date(Date.UTC(ano!, mesNumero! - 1, dia));
    const distancia = (data.getUTCDay() + 6) % 7;
    data.setUTCDate(data.getUTCDate() - distancia);
    vistas.add(data.toISOString().slice(0, 10));
  }
  return vistas.size;
}

export function mesAnterior(mes: string): string | undefined
{
  if (!/^\d{4}-\d{2}$/.test(mes)) return undefined;
  const [ano, mesNumero] = mes.split('-').map(Number);
  const data = new Date(Date.UTC(ano!, mesNumero! - 2, 1));
  return data.toISOString().slice(0, 7);
}

function taxaGit(git: LeituraGit): number | undefined
{
  const total = git.prsMergeados + git.mergesDiretos;
  if (!total) return undefined;
  return Math.min(1, (git.retrabalhoProprio + git.retrabalhoCruzado) / total);
}

export function diagnosticar(opcoes: {
  mes: string;
  avant: LeituraAvant;
  git: LeituraGit;
  capacidadeHorasSemana: number;
  painel?: PainelConsultor;
  anterior?: AuditoriaSalva;
  cardsDecisaoGestao: string[];
}): DiagnosticoConsultor
{
  const decisao = new Set(opcoes.cardsDecisaoGestao.map((codigo) => codigo.trim().toUpperCase()));
  const abertosPenalizados = opcoes.avant.abertos.filter((card) => !decisao.has(card.codigo)).length;
  const taxa = taxaGit(opcoes.git);
  const qualidadeAparente = opcoes.painel?.semReabrirPct !== undefined && Number.isFinite(opcoes.painel.semReabrirPct)
    ? Math.min(100, Math.max(0, opcoes.painel.semReabrirPct))
    : undefined;
  const diagnostico: DiagnosticoConsultor = {
    metaAlvo: META,
    entregasNoPrazo: opcoes.avant.entregasNoPrazo,
    entregasComData: opcoes.avant.entregasComData,
    abertosPenalizados,
    avant: opcoes.avant,
    git: opcoes.git,
  };
  if (qualidadeAparente !== undefined) diagnostico.qualidadeAparente = casa(qualidadeAparente);
  if (taxa !== undefined)
  {
    diagnostico.taxaRetrabalhoGit = Math.round(taxa * 10000) / 10000;
    if (qualidadeAparente !== undefined) diagnostico.qualidadeReal = casa(qualidadeAparente * (1 - taxa));
  }

  const partes: { chave: keyof CausaRaiz; valor: number }[] = [];
  if (opcoes.avant.horas.n > 0) partes.push({ chave: 'escopo', valor: opcoes.avant.horas.acima48h / opcoes.avant.horas.n });
  if (taxa !== undefined) partes.push({ chave: 'retrabalho', valor: taxa });
  const entregasClassificadas = opcoes.avant.criticas + opcoes.avant.altas + opcoes.avant.normaisOuBaixas;
  if (opcoes.capacidadeHorasSemana > 0 && entregasClassificadas > 0)
  {
    const semanas = semanasDoMes(opcoes.mes);
    const capacidade = opcoes.capacidadeHorasSemana * semanas;
    const horasFechadas = opcoes.avant.horas.n > 0 && opcoes.avant.horas.media !== undefined
      ? opcoes.avant.horas.media * opcoes.avant.horas.n
      : 0;
    const carga = capacidade > 0 ? Math.min(horasFechadas / capacidade, 2) / 2 : 0;
    const urgencia = (opcoes.avant.criticas + opcoes.avant.altas) / entregasClassificadas;
    partes.push({ chave: 'sobrecarga', valor: 0.5 * carga + 0.5 * urgencia });
  }
  const soma = partes.reduce((total, parte) => total + parte.valor, 0);
  if (soma > 0)
  {
    const causas: CausaRaiz = {};
    for (const parte of partes) causas[parte.chave] = Math.round((parte.valor / soma) * 1000) / 1000;
    diagnostico.causas = causas;
  }

  const anterior = opcoes.anterior;
  const priorValido = anterior && anterior.entregasComData > 0 ? anterior : undefined;
  if (opcoes.avant.entregasComData > 0 || priorValido)
  {
    const s0 = priorValido?.entregasNoPrazo ?? 0;
    const f0 = priorValido ? Math.max(0, priorValido.entregasComData - priorValido.entregasNoPrazo) : 0;
    const s = opcoes.avant.entregasNoPrazo;
    const f = Math.max(0, opcoes.avant.entregasComData - opcoes.avant.entregasNoPrazo);
    const probabilidade = probabilidadeAcima(META, 1 + s0 + s, 1 + f0 + f);
    if (probabilidade !== undefined) diagnostico.probabilidadeMeta = probabilidade;
  }

  if (anterior)
  {
    const tendencia: DiagnosticoConsultor['tendencia'] = {};
    if (anterior.entregasComData > 0 && opcoes.avant.entregasComData > 0)
      tendencia.prazoPontos = casa((opcoes.avant.entregasNoPrazo / opcoes.avant.entregasComData) * 100 - (anterior.entregasNoPrazo / anterior.entregasComData) * 100);
    if (anterior.medianaHoras !== undefined && opcoes.avant.horas.mediana !== undefined)
      tendencia.medianaHoras = casa(opcoes.avant.horas.mediana - anterior.medianaHoras);
    tendencia.backlog = abertosPenalizados - anterior.abertos;
    diagnostico.tendencia = tendencia;
  }
  return diagnostico;
}
