import type { Calibragem, CausaRaiz, DiagnosticoConsultor, EntregaveisConsultor } from './tipos.ts';

const n = (valor: number, casas = 1) => valor.toLocaleString('pt-BR', { maximumFractionDigits: casas, minimumFractionDigits: casas });
const pct = (valor: number) => `${n(valor, 1)}%`;

const ROTULO: Record<keyof CausaRaiz, string> = {
  escopo: 'Escopo e cauda longa',
  retrabalho: 'Retrabalho invisível no Git',
  sobrecarga: 'Sobrecarga e paralelismo',
};

function causasOrdenadas(causas?: CausaRaiz): { chave: keyof CausaRaiz; peso: number }[]
{
  if (!causas) return [];
  return (Object.entries(causas) as [keyof CausaRaiz, number | undefined][])
    .flatMap(([chave, peso]) => (peso ? [{ chave, peso }] : []))
    .sort((a, b) => b.peso - a.peso);
}

function fraseCausa(chave: keyof CausaRaiz, diagnostico: DiagnosticoConsultor): string
{
  if (chave === 'escopo')
  {
    const horas = diagnostico.avant.horas;
    return horas.p85 !== undefined
      ? `${ROTULO.escopo}: ${horas.acima48h} de ${horas.n} entregas com hora passaram de 48h. A mediana é ${n(horas.mediana ?? 0)}h e o P85 é ${n(horas.p85)}h.`
      : `${ROTULO.escopo}: ${horas.acima48h} de ${horas.n} entregas com hora passaram de 48h.`;
  }
  if (chave === 'retrabalho')
  {
    const git = diagnostico.git;
    return `${ROTULO.retrabalho}: ${git.retrabalhoProprio} retrabalhos próprios e ${git.retrabalhoCruzado} cruzados, em ${git.prsMergeados + git.mergesDiretos} entregas de Git.`;
  }
  return `${ROTULO.sobrecarga}: ${diagnostico.avant.criticas} entregas críticas e ${diagnostico.avant.altas} altas no mês.`;
}

function regra(diagnostico: DiagnosticoConsultor): string
{
  const [lider] = causasOrdenadas(diagnostico.causas);
  if (!lider) return '';
  const git = diagnostico.git;
  const furoGit = git.semDescricao + git.semRevisaoHumana + git.branchGenerica + git.assuntoMisturado;
  if (lider.chave === 'retrabalho' && furoGit > 0)
    return 'Regra: um assunto por PR, com descrição e ao menos uma revisão humana.';
  if (lider.chave === 'escopo' && diagnostico.avant.horas.p85 !== undefined)
    return `Regra: quebrar o card que passar de ${n(diagnostico.avant.horas.p85)}h, o P85 deste mês.`;
  if (lider.chave === 'sobrecarga')
    return 'Regra: limitar o que está crítico e alto ao que cabe na capacidade semanal já configurada.';
  return '';
}

export function gerarEntregaveis(pessoaNome: string, mes: string, diagnostico: DiagnosticoConsultor, calibragem: Calibragem): EntregaveisConsultor
{
  const horas = diagnostico.avant.horas;
  const eficiencia = diagnostico.qualidadeReal !== undefined
    ? `Qualidade aparente ${pct(diagnostico.qualidadeAparente ?? 0)}. Qualidade real descontada ${pct(diagnostico.qualidadeReal)}.`
    : diagnostico.qualidadeAparente !== undefined
      ? `Qualidade aparente ${pct(diagnostico.qualidadeAparente)}. Sem retrabalho de Git para descontar.`
      : 'Sem o percentual sem reabrir, a eficiência não fecha.';
  const entregas = horas.n
    ? `${diagnostico.avant.fechados} fechadas no mês. Mediana ${n(horas.mediana ?? 0)}h, média ${n(horas.media ?? 0)}h, P85 ${horas.p85 !== undefined ? `${n(horas.p85)}h` : 'sem base'}. ${horas.ate4h} até 4h e ${horas.acima48h} acima de 48h.`
    : `${diagnostico.avant.fechados} fechadas no mês. Sem horas para a cauda.`;
  const fluxo = diagnostico.git.prsMergeados + diagnostico.git.mergesDiretos
    ? `Git: ${diagnostico.git.prsMergeados} PRs mergeados e ${diagnostico.git.mergesDiretos} merges diretos.`
    : 'Sem resumo de Git neste mês.';
  const gestor = [calibragem.contexto.trim(), calibragem.tempoDeCasa.trim()].filter(Boolean).join(' ');
  const feedback = [
    `Feedback de ${pessoaNome}, ${mes}.`,
    `Eficiência: ${eficiencia}`,
    `Entregas: ${entregas}`,
    `Entradas × saídas: ${fluxo}`,
    `Avaliação do gestor: ${gestor || 'Sem contexto informado pela liderança.'}`,
  ].join('\n');

  const pontos = causasOrdenadas(diagnostico.causas).slice(0, 3);
  const sbi = pontos.length
    ? pontos.map((ponto, indice) =>
    {
      const peso = pct(ponto.peso * 100);
      return [
        `${indice + 1}. ${ROTULO[ponto.chave]} (${peso} da causa raiz).`,
        `Situação: mês ${mes}.`,
        `Comportamento: ${fraseCausa(ponto.chave, diagnostico)}`,
        'Impacto: o prazo do mês seguinte carrega este peso, não uma meta inventada.',
      ].join('\n');
    }).join('\n\n')
    : 'Sem causa raiz com base para um roteiro SBI.';
  const reconhecimento = calibragem.pontosFortes.trim()
    ? `Reconhecimento: ${calibragem.pontosFortes.trim()}`
    : 'Reconhecimento: a liderança não registrou um ponto forte.';
  const roteiro = `Roteiro 1:1 de ${pessoaNome}.\n\n${sbi}\n\n${reconhecimento}`;

  const trava = pontos[0] ? fraseCausa(pontos[0].chave, diagnostico) : 'Não há base para apontar o que trava.';
  const dono = calibragem.pontosFortes.trim() || calibragem.contexto.trim() || 'A liderança não registrou a visão de dono.';
  const meta = diagnostico.probabilidadeMeta !== undefined
    ? `A probabilidade de passar de ${pct(diagnostico.metaAlvo * 100)} no prazo, pelo histórico e por este mês, é ${pct(diagnostico.probabilidadeMeta * 100)}.`
    : 'Sem entregas com data e sem auditoria anterior, a meta de 90 dias não ganha probabilidade.';
  const perguntas = [
    `O que trava: ${trava}`,
    `Visão de dono: ${dono}`,
    `Meta de 90 dias: ${meta}`,
  ].join('\n');

  const governanca = regra(diagnostico);
  const plano = governanca
    ? `Plano de governança de ${pessoaNome}.\n${governanca}`
    : `Plano de governança de ${pessoaNome}.\nSem evidência para sugerir uma regra.`;

  return { feedback, roteiro, perguntas, plano };
}
