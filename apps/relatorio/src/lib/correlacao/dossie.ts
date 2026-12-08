import type { CardSnapshot } from '@supervisao/core';
import { higienizarTextoPdf } from '../exportacao/pdfHigiene.ts';
import type { ResultadoCorrelacao } from './motorCorrelacao.ts';

// Remove PII (e-mails, CNPJs, CPFs, telefones e nomes após rótulos de paciente/colaborador) antes de copiar ou enviar
export function anonimizarTexto(texto?: string): string
{
  if (!texto) return '';
  let out = texto;
  out = out.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]');
  out = out.replace(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, '[cnpj]');
  out = out.replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '[cpf]');
  out = out.replace(/(?:\+55\s?)?(?:\(?\d{2}\)?\s?)?9?\d{4}-\d{4}\b/g, '[telefone]');
  out = out.replace(
    /\b(paciente|colaborador|funcionario|funcionaria|usuario|usuaria|solicitante|contato)\s*[:=-]\s*[A-ZÀ-Ú][a-zà-ú]+(?:\s+[A-ZÀ-Ú][a-zà-ú]+){0,3}/gi,
    (_m, rotulo: string) => `${rotulo}: [nome]`,
  );
  return higienizarTextoPdf(out);
}

export interface EntradaDossie
{
  card: CardSnapshot;
  responsavel: string;
  horas: number;
  ehExcedente: boolean;
  motivoEntrada?: string | undefined;
  impactados?: string[] | undefined;
  correlacao: ResultadoCorrelacao;
}

// Compila dossiê enxuto (< 8K tokens) usando apenas as top 5 evidências do BM25 + grafo local
export function gerarDossieExterno(entrada: EntradaDossie): string
{
  const { card, responsavel, horas, ehExcedente, motivoEntrada, impactados, correlacao } = entrada;
  const titulo = anonimizarTexto(card.titulo || card.assunto || 'Sem título');
  const modulos = correlacao.modulosAlvo.length ? correlacao.modulosAlvo.join(', ') : (card.sistema || 'Geral');

  const linhasAlvo = [
    `- Código: ${card.codigo}`,
    `- Assunto: ${titulo}`,
    `- Tipo na semana: ${ehExcedente ? 'Adicionada após o fechamento (excedente)' : 'Planejada na semana'}`,
    `- Responsável: ${responsavel.split(' ')[0] ?? responsavel}`,
    `- Horas estimadas: ${horas > 0 ? `${horas}h` : 'não estimadas'}`,
    `- Módulos detectados: ${modulos}`,
    ...(motivoEntrada?.trim() ? [`- Motivo de entrada: ${anonimizarTexto(motivoEntrada.trim())}`] : []),
    ...(impactados?.length ? [`- Tarefas marcadas como impactadas: ${impactados.join(', ')}`] : []),
    ...(correlacao.recorrencia ? [`- Alerta local de recorrência: ${anonimizarTexto(correlacao.recorrencia.resumo)}`] : []),
  ];

  const topEvidencias = correlacao.evidencias.slice(0, 5);
  const linhasEvidencias = topEvidencias.length
    ? topEvidencias.map((ev, idx) =>
    {
      const origem = ev.fonte === 'git' ? 'Git (.md)' : 'AVANT';
      const ref = ev.codigo ? `${ev.codigo} (${origem})` : origem;
      const data = ev.data ? ` | ${ev.data}` : '';
      const motivos = ev.motivos.length ? ` | sinais: ${ev.motivos.join(', ')}` : '';
      return `${idx + 1}. [${ref}${data}] ${anonimizarTexto(ev.titulo)}${motivos}`;
    })
    : ['Nenhuma evidência histórica relevante encontrada no projeto.'];

  return [
    'Analise o caso operacional abaixo usando exclusivamente os fatos fornecidos.',
    'Regras estritas: não invente códigos, datas ou causas; não use travessões; escreva em português direto e objetivo.',
    '',
    'TAREFA EM ANÁLISE',
    ...linhasAlvo,
    '',
    'EVIDÊNCIAS HISTÓRICAS MAIS PRÓXIMAS (TOP 5 LOCAL)',
    ...linhasEvidencias,
    '',
    'FORMATO DE RESPOSTA',
    '1. Causa raiz provável (máx. 2 frases)',
    '2. Tarefas ou módulos com maior risco de impacto (lista curta)',
    '3. Justificativa curta de repriorização para a gestão (até 3 linhas, pronta para envio)',
  ].join('\n');
}
