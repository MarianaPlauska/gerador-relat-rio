import { extrairCodigos, normalizarPtBr, tokenizarPtBr } from '../correlacao/motorCorrelacao.ts';

export type AcaoComando = 'proxima_semana' | 'passar_para' | 'tirar_de' | 'marcar_critica' | 'nao_entendida';
export type IntencaoLeitura = 'concluir' | 'adiar_mes' | 'manter_janela' | 'fatiar_escopo' | 'recalcular_metrica';

export interface CardComando
{
  codigo: string;
  titulo?: string;
  assunto?: string;
  descricao?: string;
  responsavel?: string;
  prioridade?: string;
}

export interface PessoaComando
{
  id: string;
  nome: string;
}

export interface PropostaComando
{
  linha: string;
  acao: AcaoComando;
  codigo?: string;
  titulo?: string;
  confianca: number;
  via?: 'codigo' | 'descricao';
  intencao: IntencaoLeitura;
  impacto: string;
  pessoaId?: string;
  pessoa?: string;
  antes: string;
  depois: string;
}

const VERBOS = 'adiar|postergar|empurrar|mover|mova|passar|passa|transferir|repassar|atribuir|mandar|dar|tirar|retirar|marcar|marca|definir';

const PALAVRAS_COMANDO = new Set([
  ...VERBOS.split('|'),
  'semana', 'proxima', 'proximo', 'atual', 'meta',
  'pra', 'pro', 'para', 'como', 'critica', 'critico', 'prioridade', 'alta',
  'fila', 'do', 'da', 'de', 'ao', 'na', 'no', 'em', 'um', 'uma',
]);

function raiz(token: string): string
{
  const singular = token.length > 4 && token.endsWith('s') ? token.slice(0, -1) : token;
  return singular.slice(0, 6);
}

function termosLivres(texto: string): string[]
{
  return [...new Set(tokenizarPtBr(texto.replace(/\b[A-Z]{2,6}-\d+\b/gi, ' ')).map(raiz))]
    .filter((termo) => !PALAVRAS_COMANDO.has(termo) && termo.length >= 3);
}

function documento(card: CardComando): string
{
  return [card.codigo, card.titulo, card.assunto, card.descricao, card.responsavel].filter(Boolean).join(' ');
}

function pontuar(cards: CardComando[], termos: string[]): Map<string, number>
{
  const docs = cards.map((card) => ({ codigo: card.codigo, termos: tokenizarPtBr(documento(card)).map(raiz) }));
  const df = new Map<string, number>();
  for (const doc of docs) for (const termo of new Set(doc.termos)) df.set(termo, (df.get(termo) ?? 0) + 1);
  const idf = (termo: string) => Math.log((docs.length + 1) / ((df.get(termo) ?? 0) + 1)) + 1;
  const vetor = (lista: string[]) =>
  {
    const pesos = new Map<string, number>();
    for (const termo of lista) if (df.has(termo)) pesos.set(termo, (pesos.get(termo) ?? 0) + 1);
    for (const [termo, tf] of pesos) pesos.set(termo, tf * idf(termo));
    return pesos;
  };
  const norma = (pesos: Map<string, number>) => Math.sqrt([...pesos.values()].reduce((soma, peso) => soma + peso * peso, 0));
  const consulta = vetor(termos);
  const normaConsulta = norma(consulta);
  const scores = new Map<string, number>();
  if (!normaConsulta) return scores;
  for (const doc of docs)
  {
    const pesos = vetor(doc.termos);
    let produto = 0;
    for (const [termo, peso] of consulta) produto += peso * (pesos.get(termo) ?? 0);
    const score = produto / (normaConsulta * (norma(pesos) || 1));
    if (score > 0) scores.set(doc.codigo, score);
  }
  return scores;
}

function pessoaNoTexto(norm: string, pessoas: PessoaComando[], modo: 'destino' | 'origem'): PessoaComando | undefined
{
  const padrao = modo === 'destino'
    ? /\b(?:pra|pro|para|ao)\s+(?:o\s+|a\s+)?([a-z0-9]+)\b/g
    : /\b(?:do|da|de)\s+(?:o\s+|a\s+)?([a-z0-9]+)\b/g;
  for (const achado of norm.matchAll(padrao))
  {
    const token = achado[1] ?? '';
    if (token.length < 3 || PALAVRAS_COMANDO.has(token)) continue;
    const pessoa = pessoas.find((item) =>
    {
      const nome = normalizarPtBr(item.nome);
      const primeiro = nome.split(' ')[0] ?? '';
      return primeiro === token || nome.split(' ').includes(token);
    });
    if (pessoa) return pessoa;
  }
  return undefined;
}

export function decidirIntencao(
  norm: string,
  ctx: { mesmaJanela?: boolean; rho?: number; frentes?: number; limite?: number; taxaRetorno?: number } = {},
): IntencaoLeitura
{
  if (/\b(reserva|recesso|wip|p50|p85)\b|\bmeta\s+(50|85)\b|\bsuporte\b/.test(norm)) return 'recalcular_metrica';
  if (/\b(concluir|conclui|concluida|finalizar|finalizei|ja fiz|feito|encerrei)\b/.test(norm)) return 'concluir';
  if (/\b(fatiar|dividir|quebrar)\b/.test(norm) || ((ctx.taxaRetorno ?? 0) > 0.15 && /\bescopo\b/.test(norm))) return 'fatiar_escopo';
  if (ctx.mesmaJanela || /\b(manter|mesma janela|nesta janela)\b/.test(norm)) return 'manter_janela';
  if (/\b(janeiro|fevereiro|marco|virada|trimestre|tri)\b/.test(norm)) return 'adiar_mes';
  if (/\b(adiantar|agora|dezembro|imediato)\b/.test(norm)) return 'manter_janela';
  const rho = ctx.rho ?? 0;
  if ((ctx.frentes ?? 0) > (ctx.limite ?? 2) || rho > 1) return 'adiar_mes';
  if ((ctx.taxaRetorno ?? 0) > 0.2 && rho > 0.7) return 'fatiar_escopo';
  return 'manter_janela';
}

export function impactoDaIntencao(intencao: IntencaoLeitura, ctx: { frentes?: number; rho?: number } = {}): string
{
  const ocupacao = Math.round((ctx.rho ?? 0) * 100);
  if (intencao === 'concluir') return 'Sai da carga ativa na hora.';
  if (intencao === 'adiar_mes') return `Sai desta janela. Ocupação atual ${ocupacao}%.`;
  if (intencao === 'fatiar_escopo') return `Parte o escopo. A fila tem ${ctx.frentes ?? 0} frentes.`;
  if (intencao === 'recalcular_metrica') return 'Recalcula dias úteis e o teto da janela.';
  return `Fica na janela. Ocupação ${ocupacao}%.`;
}

function acaoDaLinha(norm: string, destino: PessoaComando | undefined, origem: PessoaComando | undefined): AcaoComando
{
  const proxima = /\bproxima\b|\badiar\b|\bpostergar\b|\bempurrar\b|\bda semana\b|\bfora da semana\b/.test(norm);
  if (proxima && !destino) return 'proxima_semana';
  if (destino && /\b(passar|passa|transferir|repassar|atribuir|mandar|mover|mova|dar)\b/.test(norm)) return 'passar_para';
  if (origem && /\b(tirar|retirar)\b/.test(norm)) return 'tirar_de';
  if (/\bcritic/.test(norm) && /\b(marcar|marca|como|prioridade)\b/.test(norm)) return 'marcar_critica';
  if (proxima) return 'proxima_semana';
  return 'nao_entendida';
}

function melhorCard(linha: string, cards: CardComando[]): { card?: CardComando; confianca: number; via?: 'codigo' | 'descricao' }
{
  const porCodigo = new Map(cards.map((card) => [card.codigo.trim().toUpperCase(), card]));
  const codigo = extrairCodigos(linha).find((item) => porCodigo.has(item));
  if (codigo)
  {
    return { card: porCodigo.get(codigo), confianca: 1, via: 'codigo' };
  }
  const termos = termosLivres(linha);
  if (!termos.length) return { confianca: 0 };
  const scores = pontuar(cards, termos);
  const ordenados = [...scores.entries()].sort((a, b) => b[1] - a[1]);
  const melhor = ordenados[0];
  if (!melhor || melhor[1] < 0.2) return { confianca: melhor?.[1] ?? 0 };
  return { card: porCodigo.get(melhor[0]), confianca: melhor[1], via: 'descricao' };
}

function textoDe(proposta: Omit<PropostaComando, 'antes' | 'depois'> & { card?: CardComando; destino?: PessoaComando; origem?: PessoaComando }): Pick<PropostaComando, 'antes' | 'depois'>
{
  const dono = proposta.card?.responsavel || 'sem responsável';
  const prioridade = proposta.card?.prioridade || 'sem prioridade';
  if (proposta.acao === 'proxima_semana') return { antes: 'na meta desta semana', depois: 'próxima semana' };
  if (proposta.acao === 'passar_para') return { antes: dono, depois: proposta.destino?.nome || 'outra pessoa' };
  if (proposta.acao === 'tirar_de') return { antes: proposta.origem?.nome || dono, depois: `fora da fila de ${proposta.origem?.nome || dono}` };
  if (proposta.acao === 'marcar_critica') return { antes: prioridade, depois: 'Crítica' };
  return { antes: '', depois: '' };
}

export function interpretarComandosSemana(texto: string, cards: CardComando[], pessoas: PessoaComando[] = []): PropostaComando[]
{
  const linhas = texto
    .split(/\n+|;+/)
    .map((linha) => linha.trim())
    .filter((linha) => linha.length > 2);
  return linhas.map((linha) =>
  {
    const norm = normalizarPtBr(linha);
    const destino = pessoaNoTexto(norm, pessoas, 'destino');
    const origem = pessoaNoTexto(norm, pessoas, 'origem');
    const acao = acaoDaLinha(norm, destino, origem);
    const intencao = decidirIntencao(norm, { mesmaJanela: /\b(manter|mesma janela|nesta janela)\b/.test(norm) });
    const achado = melhorCard(linha, cards);
    const base = {
      linha,
      acao,
      intencao,
      impacto: impactoDaIntencao(intencao),
      confianca: achado.card ? achado.confianca : 0,
      ...(achado.card ? { codigo: achado.card.codigo, titulo: achado.card.titulo || achado.card.assunto || achado.card.codigo, via: achado.via } : {}),
      ...(destino ? { pessoaId: destino.id, pessoa: destino.nome } : {}),
      ...(acao === 'tirar_de' && origem ? { pessoaId: origem.id, pessoa: origem.nome } : {}),
    };
    return { ...base, ...textoDe({ ...base, card: achado.card, destino, origem }) };
  });
}
