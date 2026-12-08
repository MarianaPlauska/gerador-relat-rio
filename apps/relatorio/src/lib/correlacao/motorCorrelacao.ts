import { estaConcluido, type CardSnapshot, type Pessoa, type Snapshot } from '@supervisao/core';
import { nomeDoDono } from '../visao.ts';

export interface ItemGitMd
{
  id: string;
  titulo: string;
  texto: string;
  data?: string | undefined;
  autor?: string | undefined;
  codigos: string[];
  modulos: string[];
  arquivos: string[];
  ehCorrecao: boolean;
  origem: string;
}

export interface EvidenciaCorrelacao
{
  id: string;
  fonte: 'avant' | 'git';
  codigo?: string | undefined;
  titulo: string;
  responsavel: string;
  data?: string | undefined;
  modulos: string[];
  arquivos: string[];
  ehCorrecao: boolean;
  score: number;
  motivos: string[];
}

export interface AlertaRecorrencia
{
  modulo: string;
  totalRecentes: number;
  codigosRelacionados: string[];
  resumo: string;
}

export interface ResultadoCorrelacao
{
  modulosAlvo: string[];
  evidencias: EvidenciaCorrelacao[];
  recorrencia?: AlertaRecorrencia | undefined;
  scoresPorCodigo: Map<string, number>;
}

const STOPWORDS = new Set([
  'para', 'com', 'sem', 'que', 'dos', 'das', 'uma', 'uns', 'umas', 'nao', 'por', 'como', 'mais',
  'sobre', 'entre', 'apos', 'pelo', 'pela', 'pelos', 'pelas', 'esse', 'essa', 'isso', 'este', 'esta',
  'aqui', 'onde', 'quando', 'muito', 'pode', 'deve', 'ter', 'ser', 'estao', 'foi', 'sao', 'nos', 'nas',
  'tela', 'telas', 'card', 'cards', 'item', 'itens', 'demanda', 'demandas', 'tarefa', 'tarefas',
  'fazer', 'ajustar', 'ajuste', 'ajustes', 'sistema', 'suporte', 'kitu', 'dev', 'atualizar',
  'atualizacao', 'alterar', 'alteracao', 'criar', 'criacao', 'verificar', 'validar', 'validacao',
  'adicionar', 'remover', 'exibir', 'mostrar', 'campo', 'campos', 'dados', 'valor', 'valores',
  'usuario', 'usuarios', 'cliente', 'clientes', 'pagina', 'modulo', 'funcionalidade', 'chamado',
  'atendimento', 'solicitacao', 'envio', 'enviar', 'gerar', 'lista', 'listagem', 'filtro', 'filtros',
  'botao', 'fluxo', 'processo', 'etapa', 'etapas', 'prazo', 'data', 'datas', 'hora', 'horas', 'tempo',
  'semana', 'mes', 'ano', 'novo', 'nova', 'novos', 'novas', 'parte', 'via', 'pelo', 'pela',
]);

const MODULOS_CANONICOS: [RegExp, string][] = [
  [/agendamento[s]?/, 'Agendamento'],
  [/portal\s+do\s+cliente|\bportal\b/, 'Portal do Cliente'],
  [/hub\s+do\s+cliente|\bhub\b/, 'Hub do Cliente'],
  [/\bcipa\b/, 'CIPA'],
  [/\bcat\b/, 'CAT'],
  [/\bpcmso\b/, 'PCMSO'],
  [/\bpgr\b/, 'PGR'],
  [/esocial|e\s+social|s-?2210|s-?2220|s-?2240/, 'eSocial'],
  [/\baso\b/, 'ASO'],
  [/vacina[s]?/, 'Vacina'],
  [/octadesk/, 'Octadesk'],
  [/supabase/, 'Supabase'],
  [/login|autenticac|permiss[ao]|acesso|senha/, 'Login'],
  [/markup|margem|precificac/, 'Markup'],
  [/staging|homologac|deploy/, 'Staging'],
  [/contrato[s]?|faturamento|financeiro|boleto|nfse/, 'Contratos'],
  [/exame[s]?|prontuario|ficha\s+clinica|acidente\s+biologico/, 'Exames'],
  [/treinamento[s]?/, 'Treinamentos'],
  [/whatsapp|notificac|e-?mail/, 'Notificações'],
  [/relatorio[s]?|dashboard|painel|\bpdf\b|\bcsv\b|\bxlsx\b/, 'Relatórios'],
];

const RE_RETRABALHO = /\b(erro|erros|bug|fix|hotfix|corrigir|correcao|correcoes|continuacao|ainda\s+falta|nao\s+corresponde|travado|travada|retrabalho|reaberto|reaberta|quebrou|falha|falhando|regressao|ajuste\s+critico|urgencia)\b/;
const RE_CODIGO = /\b([A-Z]{2,6}-\d+)\b/g;
const RE_ARQUIVO = /\b(?:[\w.-]+\/)+[\w.-]+\.(?:ts|tsx|js|jsx|svelte|css|sql|py|json|md)\b/gi;

export function normalizarPtBr(texto?: string): string
{
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9/._-]+/g, ' ')
    .trim();
}

export function tokenizarPtBr(texto?: string): string[]
{
  return normalizarPtBr(texto)
    .split(/[\s/._-]+/)
    .filter((tok) => tok.length >= 3 && !STOPWORDS.has(tok) && !/^\d+$/.test(tok));
}

export function extrairCodigos(texto?: string): string[]
{
  if (!texto) return [];
  const encontrados = new Set<string>();
  const upper = texto.toUpperCase();
  for (const m of upper.matchAll(RE_CODIGO))
  {
    if (m[1]) encontrados.add(m[1]);
  }
  return [...encontrados];
}

export function extrairModulos(texto?: string): string[]
{
  const norm = normalizarPtBr(texto);
  if (!norm) return [];
  const encontrados: string[] = [];
  for (const [regex, nome] of MODULOS_CANONICOS)
  {
    if (regex.test(norm) && !encontrados.includes(nome)) encontrados.push(nome);
  }
  return encontrados;
}

export function extrairArquivos(texto?: string): string[]
{
  if (!texto) return [];
  const set = new Set<string>();
  for (const m of texto.matchAll(RE_ARQUIVO))
  {
    if (m[0]) set.add(m[0].toLowerCase());
  }
  return [...set];
}

export function temMarcadorRetrabalho(texto?: string): boolean
{
  return RE_RETRABALHO.test(normalizarPtBr(texto));
}

function extrairDataIso(texto: string): string | undefined
{
  const iso = texto.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (iso?.[1]) return iso[1];
  const br = texto.match(/\b(\d{2})\/(\d{2})\/(20\d{2})\b/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return undefined;
}

function extrairAutorMd(texto: string): string | undefined
{
  const m = texto.match(/(?:autor|author|por|by|dev)\s*[:=]\s*([^\n|,;]{2,40})/i);
  return m?.[1]?.trim();
}

export function parseMarkdownGit(conteudo: string, nomeArquivo = 'git.md'): ItemGitMd[]
{
  const limpo = conteudo.replace(/\r\n/g, '\n').trim();
  if (!limpo) return [];

  const blocos: { titulo: string; corpo: string }[] = [];
  const linhas = limpo.split('\n');
  let tituloAtual = '';
  let corpoAtual: string[] = [];

  const salvarBloco = () =>
  {
    const texto = corpoAtual.join('\n').trim();
    if (!tituloAtual && !texto) return;
    blocos.push({
      titulo: tituloAtual || texto.split('\n')[0]?.replace(/^[-*•]\s*/, '').slice(0, 110) || nomeArquivo,
      corpo: texto,
    });
  };

  for (const linha of linhas)
  {
    const heading = linha.match(/^#{1,4}\s+(.+)/);
    if (heading)
    {
      salvarBloco();
      tituloAtual = heading[1]!.trim();
      corpoAtual = [];
      continue;
    }
    if (!tituloAtual && /^[-*]\s+/.test(linha) && (RE_CODIGO.test(linha.toUpperCase()) || /PR\s*#\d+|merge|commit/i.test(linha)))
    {
      salvarBloco();
      tituloAtual = linha.replace(/^[-*]\s+/, '').trim();
      corpoAtual = [];
      continue;
    }
    corpoAtual.push(linha);
  }
  salvarBloco();

  return blocos
    .map((bloco, idx) =>
    {
      const combinado = `${bloco.titulo}\n${bloco.corpo}`;
      return {
        id: `${nomeArquivo}#${idx + 1}`,
        titulo: bloco.titulo.slice(0, 140),
        texto: combinado.slice(0, 1600),
        data: extrairDataIso(combinado),
        autor: extrairAutorMd(combinado),
        codigos: extrairCodigos(combinado),
        modulos: extrairModulos(combinado),
        arquivos: extrairArquivos(combinado),
        ehCorrecao: temMarcadorRetrabalho(combinado),
        origem: nomeArquivo,
      };
    })
    .filter((item) => item.titulo.length >= 4);
}

const chaveStorageGit = (projeto: string) => `orbis-git-md:${(projeto || 'DEV').toUpperCase()}`;

export function carregarGitMd(projeto: string): ItemGitMd[]
{
  if (typeof localStorage === 'undefined') return [];
  try
  {
    const bruto = localStorage.getItem(chaveStorageGit(projeto));
    const lido = bruto ? JSON.parse(bruto) : [];
    return Array.isArray(lido) ? (lido as ItemGitMd[]) : [];
  }
  catch
  {
    return [];
  }
}

export function salvarGitMd(projeto: string, itens: ItemGitMd[]): void
{
  if (typeof localStorage === 'undefined') return;
  try
  {
    localStorage.setItem(chaveStorageGit(projeto), JSON.stringify(itens.slice(0, 400)));
  }
  catch
  {
    // armazenamento cheio ou indisponível
  }
}

interface DocIndexado
{
  id: string;
  fonte: 'avant' | 'git';
  codigo?: string | undefined;
  titulo: string;
  responsavel: string;
  data?: string | undefined;
  modulos: string[];
  arquivos: string[];
  codigosCitados: string[];
  ehCorrecao: boolean;
  concluido: boolean;
  tokens: string[];
  tf: Map<string, number>;
}

function diasEntre(a?: string, b?: string): number | undefined
{
  if (!a || !b || !/^\d{4}-\d{2}-\d{2}/.test(a) || !/^\d{4}-\d{2}-\d{2}/.test(b)) return undefined;
  const t1 = Date.parse(`${a.slice(0, 10)}T12:00:00Z`);
  const t2 = Date.parse(`${b.slice(0, 10)}T12:00:00Z`);
  if (!Number.isFinite(t1) || !Number.isFinite(t2)) return undefined;
  return Math.abs(Math.round((t1 - t2) / 86_400_000));
}

function criarTf(tokens: string[]): Map<string, number>
{
  const tf = new Map<string, number>();
  for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
  return tf;
}

const normCodigo = (codigo?: string) => (codigo ?? '').trim().toUpperCase().replace(/\s+/g, '');

export function correlacionarDemanda(
  alvo: CardSnapshot,
  opcoes: {
    cardsSemana: CardSnapshot[];
    fotosProjeto: Snapshot[];
    gitMd: ItemGitMd[];
    pessoas: Pessoa[];
    hoje: string;
    motivoExcedente?: string | undefined;
  },
): ResultadoCorrelacao
{
  const { cardsSemana, fotosProjeto, gitMd, pessoas, hoje, motivoExcedente } = opcoes;
  const codigoAlvoNorm = normCodigo(alvo.codigo);
  const textoAlvo = [alvo.codigo, alvo.titulo, alvo.assunto, alvo.sistema, alvo.descricaoCompleta, alvo.porque, motivoExcedente]
    .filter(Boolean)
    .join(' ');
  const tokensAlvo = tokenizarPtBr(textoAlvo);
  const modulosAlvo = extrairModulos(textoAlvo);
  const arquivosAlvo = extrairArquivos(textoAlvo);
  const codigosCitadosAlvo = new Set(extrairCodigos(textoAlvo).map(normCodigo));
  const respAlvo = normalizarPtBr(nomeDoDono(alvo, pessoas));
  const dataAlvo = (alvo.abertura || hoje).slice(0, 10);
  const alvoEhCorrecao = temMarcadorRetrabalho(textoAlvo);

  // Deduplica cards de todo o histórico do projeto (mais recente prevalece)
  const porCodigo = new Map<string, { card: CardSnapshot; data?: string | undefined }>();
  for (const snap of [...fotosProjeto].sort((a, b) => a.data.localeCompare(b.data)))
  {
    for (const c of snap.cards ?? [])
    {
      const k = normCodigo(c.codigo);
      if (k) porCodigo.set(k, { card: c, data: c.concluidoEm || c.abertura || snap.data });
    }
  }
  for (const c of cardsSemana)
  {
    const k = normCodigo(c.codigo);
    if (k) porCodigo.set(k, { card: c, data: c.concluidoEm || c.abertura || hoje });
  }

  const docs: DocIndexado[] = [];
  for (const [k, { card, data }] of porCodigo.entries())
  {
    if (k === codigoAlvoNorm) continue;
    const texto = [card.codigo, card.titulo, card.assunto, card.sistema, card.descricaoCompleta, card.porque].filter(Boolean).join(' ');
    const tokens = tokenizarPtBr(texto);
    docs.push({
      id: `avant:${k}`,
      fonte: 'avant',
      codigo: card.codigo,
      titulo: (card.titulo || card.assunto || card.codigo).trim(),
      responsavel: nomeDoDono(card, pessoas) || 'Sem responsável',
      data,
      modulos: extrairModulos(texto),
      arquivos: extrairArquivos(texto),
      codigosCitados: extrairCodigos(texto).map(normCodigo),
      ehCorrecao: temMarcadorRetrabalho(texto),
      concluido: estaConcluido(card),
      tokens,
      tf: criarTf(tokens),
    });
  }

  for (const item of gitMd)
  {
    const tokens = tokenizarPtBr(item.texto);
    docs.push({
      id: `git:${item.id}`,
      fonte: 'git',
      codigo: item.codigos[0],
      titulo: item.titulo,
      responsavel: item.autor || 'Git',
      data: item.data,
      modulos: item.modulos,
      arquivos: item.arquivos,
      codigosCitados: item.codigos.map(normCodigo),
      ehCorrecao: item.ehCorrecao,
      concluido: true,
      tokens,
      tf: criarTf(tokens),
    });
  }

  if (!docs.length)
  {
    return { modulosAlvo, evidencias: [], scoresPorCodigo: new Map() };
  }

  // BM25 (k1 = 1.5, b = 0.75)
  const N = docs.length;
  const avgdl = docs.reduce((s, d) => s + d.tokens.length, 0) / N || 1;
  const df = new Map<string, number>();
  const termosConsulta = [...new Set(tokensAlvo)];
  for (const termo of termosConsulta)
  {
    let count = 0;
    for (const d of docs) if (d.tf.has(termo)) count += 1;
    df.set(termo, count);
  }

  const k1 = 1.5;
  const b = 0.75;
  const bm25Bruto = docs.map((d) =>
  {
    let soma = 0;
    for (const termo of termosConsulta)
    {
      const freq = d.tf.get(termo) ?? 0;
      if (!freq) continue;
      const nq = df.get(termo) ?? 0;
      const idf = Math.log(1 + (N - nq + 0.5) / (nq + 0.5));
      soma += idf * ((freq * (k1 + 1)) / (freq + k1 * (1 - b + (b * d.tokens.length) / avgdl)));
    }
    return soma;
  });
  const maxBm25 = Math.max(0.001, ...bm25Bruto);

  const evidencias: EvidenciaCorrelacao[] = [];
  const scoresPorCodigo = new Map<string, number>();
  const recentesPorModulo = new Map<string, { total: number; codigos: Set<string> }>();

  docs.forEach((doc, idx) =>
  {
    const motivos: string[] = [];

    // 1. Similaridade lexical BM25 normalizada (40%)
    const sBm25 = bm25Bruto[idx]! / maxBm25;
    if (sBm25 >= 0.35) motivos.push('termos semelhantes');

    // 2. Coocorrência de módulo ou arquivo ou citação direta do código (30%)
    const modulosComuns = modulosAlvo.filter((m) => doc.modulos.includes(m));
    const arquivosComuns = arquivosAlvo.filter((a) => doc.arquivos.includes(a));
    const citaDireto = (doc.codigo && codigosCitadosAlvo.has(normCodigo(doc.codigo)))
      || doc.codigosCitados.includes(codigoAlvoNorm);
    let sCooc = 0;
    if (citaDireto)
    {
      sCooc = 1;
      motivos.push('citação direta');
    }
    else if (arquivosComuns.length)
    {
      sCooc = 1;
      motivos.push(`mesmo arquivo (${arquivosComuns[0]})`);
    }
    else if (modulosComuns.length)
    {
      sCooc = Math.min(1, 0.7 + 0.15 * (modulosComuns.length - 1));
      motivos.push(`módulo ${modulosComuns[0]}`);
    }

    // 3. Proximidade temporal e reincidência (20%)
    const dist = diasEntre(dataAlvo, doc.data);
    let sTemp = 0;
    if (dist !== undefined && dist <= 14) sTemp = 1;
    else if (dist !== undefined && dist <= 30) sTemp = 0.65;
    if (sTemp > 0 && (doc.ehCorrecao || alvoEhCorrecao) && (modulosComuns.length || arquivosComuns.length))
    {
      sTemp = Math.min(1, sTemp + 0.25);
      motivos.push(doc.concluido ? 'reincidência recente' : 'janela de 14–30 dias');
    }

    // 4. Identidade do responsável ou autor de PR (10%)
    const respDoc = normalizarPtBr(doc.responsavel);
    const mesmoResp = !!respAlvo && !!respDoc && (respAlvo === respDoc || respAlvo.split(' ')[0] === respDoc.split(' ')[0]);
    const sResp = mesmoResp ? 1 : 0;
    if (mesmoResp && (sBm25 > 0.2 || sCooc > 0)) motivos.push('mesmo responsável');

    const score = Math.round((0.4 * sBm25 + 0.3 * sCooc + 0.2 * sTemp + 0.1 * sResp) * 100) / 100;

    if (doc.codigo)
    {
      const prev = scoresPorCodigo.get(normCodigo(doc.codigo)) ?? 0;
      if (score > prev) scoresPorCodigo.set(normCodigo(doc.codigo), score);
    }

    if (modulosComuns.length && (dist === undefined || dist <= 30) && (doc.ehCorrecao || doc.fonte === 'git'))
    {
      for (const mod of modulosComuns)
      {
        const rec = recentesPorModulo.get(mod) ?? { total: 0, codigos: new Set<string>() };
        rec.total += 1;
        if (doc.codigo) rec.codigos.add(doc.codigo);
        recentesPorModulo.set(mod, rec);
      }
    }

    if (score >= 0.24 && (sBm25 >= 0.2 || sCooc > 0))
    {
      evidencias.push({
        id: doc.id,
        fonte: doc.fonte,
        codigo: doc.codigo,
        titulo: doc.titulo,
        responsavel: doc.responsavel,
        data: doc.data,
        modulos: doc.modulos,
        arquivos: doc.arquivos,
        ehCorrecao: doc.ehCorrecao,
        score,
        motivos: motivos.slice(0, 3),
      });
    }
  });

  evidencias.sort((a, b) => b.score - a.score);

  let recorrencia: AlertaRecorrencia | undefined;
  const melhorModulo = [...recentesPorModulo.entries()].sort((a, b) => b[1].total - a[1].total)[0];
  if (melhorModulo && melhorModulo[1].total >= 2)
  {
    const [modulo, info] = melhorModulo;
    const codigos = [...info.codigos].slice(0, 3);
    const refCodigo = codigos.length ? `com ${codigos.join(', ')} e ` : '';
    recorrencia = {
      modulo,
      totalRecentes: info.total,
      codigosRelacionados: codigos,
      resumo: `Possível recorrência ${refCodigo}${info.total} registros recentes no módulo ${modulo}.`,
    };
  }

  return {
    modulosAlvo,
    evidencias: evidencias.slice(0, 5),
    recorrencia,
    scoresPorCodigo,
  };
}
