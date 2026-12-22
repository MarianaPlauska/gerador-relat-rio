// @ts-nocheck
import { cortarEmPalavra, limparBloco, numerosDe } from './nucleo.mjs';

const MODELO = () => process.env.GEMINI_MODELO || 'gemini-2.5-flash';
const SEM_CHAVE = 'Assistente desligado: falta GEMINI_API_KEY no servidor.';
const PRIORIDADES = ['Alta', 'Média', 'Baixa'];
const CODIGO = /^[A-Z][A-Z0-9]*-\d+$/;

const SISTEMA_ESTRUTURAR = [
  'Você transforma texto solto (mensagem, e-mail ou ata) em demandas de desenvolvimento de software.',
  'Responda só com JSON válido, sem markdown, no formato {"demandasSugeridas":[...],"resumo":"..."}.',
  'Cada demanda tem: codigo (só se o texto citar um código existente como DEV-123, senão null), titulo (até 90 caracteres), modulo, prioridade ("Alta", "Média" ou "Baixa"), complexidade (1, 2 ou 3), prazoSugerido (AAAA-MM-DD ou null), dependeDe (lista de códigos citados), bloqueioExterno (texto curto ou null).',
  'Não invente prazo, código, nome ou dependência que não esteja no texto. Na dúvida, use null.',
  'resumo é uma frase curta. Não use travessão.',
].join(' ');

const SISTEMA_COPILOTO = [
  'Você responde perguntas de gestão sobre a semana de um time de desenvolvimento.',
  'Os números do JSON já foram calculados por um motor determinístico. Nunca recalcule, some, estime ou invente número, prazo, probabilidade ou hora.',
  'Use só o que está no JSON. Se a resposta não estiver nele, diga que o dado não está no painel.',
  'Cite os códigos das demandas (ex.: DEV-123) quando falar delas.',
  'Responda só com JSON válido, sem markdown: {"resposta":"..."}. Português do Brasil, frases curtas, no máximo 6 frases, sem travessão.',
].join(' ');

export async function criarCliente()
{
  const { GoogleGenAI } = await import('@google/genai');
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
}

function exigir(condicao, status, mensagem)
{
  if (!condicao) throw Object.assign(new Error(mensagem), { status });
}

async function gerar(cliente, sistema, prompt)
{
  try
  {
    const resposta = await cliente.models.generateContent({
      model: MODELO(),
      contents: prompt,
      config: { systemInstruction: sistema, temperature: 0.2, responseMimeType: 'application/json' },
    });
    return JSON.parse(String(resposta.text ?? '').replace(/^```json\s*|```$/g, '').trim());
  }
  catch (erro)
  {
    throw Object.assign(new Error(erro instanceof SyntaxError ? 'A IA devolveu um formato inválido.' : 'O Gemini não respondeu.'), { status: 502 });
  }
}

const semTravessao = (texto) => String(texto ?? '').replace(/\s*[—–]\s*/g, ', ').replace(/\s+/g, ' ').trim();
const textoOuNulo = (valor, maximo) => (typeof valor === 'string' && valor.trim() ? cortarEmPalavra(semTravessao(valor), maximo) : null);

export function validarEstruturacao(json)
{
  const lista = Array.isArray(json?.demandasSugeridas) ? json.demandasSugeridas : [];
  const demandasSugeridas = lista
    .map((d) => ({
      codigo: typeof d?.codigo === 'string' && CODIGO.test(d.codigo.trim().toUpperCase()) ? d.codigo.trim().toUpperCase() : null,
      titulo: textoOuNulo(d?.titulo, 90),
      modulo: textoOuNulo(d?.modulo, 40),
      prioridade: PRIORIDADES.includes(d?.prioridade) ? d.prioridade : null,
      complexidade: [1, 2, 3].includes(Number(d?.complexidade)) ? Number(d.complexidade) : null,
      prazoSugerido: typeof d?.prazoSugerido === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.prazoSugerido) ? d.prazoSugerido : null,
      dependeDe: (Array.isArray(d?.dependeDe) ? d.dependeDe : []).map((c) => String(c).trim().toUpperCase()).filter((c) => CODIGO.test(c)),
      bloqueioExterno: textoOuNulo(d?.bloqueioExterno, 140),
    }))
    .filter((d) => d.titulo)
    .slice(0, 10);
  return { disponivel: true, demandasSugeridas, resumo: textoOuNulo(json?.resumo, 240) ?? '' };
}

export async function estruturarDemanda(entrada, cliente)
{
  const texto = String(entrada?.texto ?? '').trim();
  exigir(texto.length >= 10, 400, 'Cole um texto com pelo menos 10 caracteres.');
  exigir(texto.length <= 12000, 400, 'Texto longo demais: cole até 12 mil caracteres.');
  if (!process.env.GEMINI_API_KEY) return { disponivel: false, mensagem: SEM_CHAVE, demandasSugeridas: [], resumo: '' };
  const json = await gerar(cliente ?? (await criarCliente()), SISTEMA_ESTRUTURAR, `Hoje: ${entrada?.hoje ?? ''}\n\n${texto}`);
  return validarEstruturacao(json);
}

export function validarCopiloto(json, snapshot)
{
  const permitidos = new Set();
  numerosDe(snapshot, permitidos);
  const resposta = limparBloco(semTravessao(json?.resposta), permitidos);
  const codigos = new Set((Array.isArray(snapshot?.demandas) ? snapshot.demandas : []).map((d) => d?.codigo));
  const citados = [...new Set(resposta.match(/\b[A-Z][A-Z0-9]*-\d+\b/g) ?? [])].filter((c) => codigos.has(c));
  return { disponivel: true, resposta: resposta || 'O dado pedido não está no painel desta semana.', citados };
}

export async function perguntarCopiloto(entrada, cliente)
{
  const pergunta = String(entrada?.pergunta ?? '').trim();
  exigir(pergunta.length >= 3 && pergunta.length <= 500, 400, 'Escreva uma pergunta de até 500 caracteres.');
  exigir(entrada?.snapshot && typeof entrada.snapshot === 'object', 400, 'Envie o resumo calculado da semana.');
  const json = JSON.stringify(entrada.snapshot);
  exigir(json.length <= 60000, 400, 'Resumo da semana grande demais.');
  if (!process.env.GEMINI_API_KEY) return { disponivel: false, mensagem: SEM_CHAVE, resposta: '', citados: [] };
  const bruto = await gerar(cliente ?? (await criarCliente()), SISTEMA_COPILOTO, `# Números calculados\n${json}\n\n# Pergunta\n${pergunta}`);
  return validarCopiloto(bruto, entrada.snapshot);
}

const SISTEMA_COMANDO = [
  'Você é o assistente de gestão de uma supervisora de desenvolvimento de software. Ela escreve um pedido curto e você devolve as ações que ela deve aprovar.',
  'Responda só com JSON válido, sem markdown: {"resumo":"...","acoes":[...]}. No máximo 12 ações.',
  'Tipos de ação e campos:',
  '{"tipo":"atualizarCard","codigo","etapa","status","prazo","responsavel"} (só os campos que mudam);',
  '{"tipo":"criarCard","titulo","modulo","prioridade","prazo","responsavel"};',
  '{"tipo":"comentar","codigo","texto"};',
  '{"tipo":"rascunhoTeams","para","texto"};',
  '{"tipo":"rascunhoEmail","para","assunto","corpo"};',
  '{"tipo":"cobranca","para","codigos","texto"}.',
  'codigo e codigos só podem ser códigos que existem em demandas do JSON. responsavel e para são os apelidos P1, P2... do JSON, ou "gestor" ou "diretoria".',
  'prazo é AAAA-MM-DD, calculado a partir de "hoje". prioridade é "Alta", "Média" ou "Baixa".',
  'Os números do JSON já foram calculados. Nunca invente número, hora, percentual ou probabilidade. Use só os números do JSON ou do pedido.',
  'Textos em português do Brasil, diretos, sem travessão, sem adjetivo vazio. E-mail termina com a assinatura "Mariana Coutinho". Mensagem de Teams tem no máximo 6 linhas.',
  'Se o pedido não pede nada que você consiga fazer, devolva acoes vazia e explique no resumo.',
].join(' ');

const DESTINOS_FIXOS = ['gestor', 'diretoria'];

// corta frase com número que não veio do snapshot nem do pedido, sem desmanchar as linhas do e-mail
export function filtrarNumeros(texto, permitidos, maximo)
{
  const linhas = semTravessaoLinhas(texto).split('\n').map((linha) => linha
    .split(/(?<=[.!?])\s+/)
    .filter((frase) => (frase.match(/\d+(?:[.,]\d+)?/g) ?? []).every((n) => permitidos.has(n)))
    .join(' ')
    .trimEnd());
  return linhas.join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, maximo);
}

const semTravessaoLinhas = (texto) => String(texto ?? '').replace(/[ \t]*[—–][ \t]*/g, ', ').replace(/\r/g, '');

export function validarComando(json, snapshot, pedido)
{
  const permitidos = new Set();
  numerosDe(snapshot, permitidos);
  numerosDe(pedido, permitidos);
  const codigos = new Set((Array.isArray(snapshot?.demandas) ? snapshot.demandas : []).map((d) => d?.codigo));
  const apelidos = new Set((Array.isArray(snapshot?.pessoas) ? snapshot.pessoas : []).map((p) => p?.pessoa));
  const pessoa = (v) => (typeof v === 'string' && apelidos.has(v.trim()) ? v.trim() : null);
  const destino = (v) => pessoa(v) ?? (DESTINOS_FIXOS.includes(String(v ?? '').trim().toLowerCase()) ? String(v).trim().toLowerCase() : null);
  const data = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const curto = (v, max) => (typeof v === 'string' && v.trim() ? cortarEmPalavra(semTravessao(v), max) : null);
  const texto = (v, max) => filtrarNumeros(v, permitidos, max);

  const acoes = [];
  for (const a of Array.isArray(json?.acoes) ? json.acoes.slice(0, 12) : [])
  {
    const codigo = typeof a?.codigo === 'string' ? a.codigo.trim().toUpperCase() : '';
    if (a?.tipo === 'atualizarCard' && codigos.has(codigo))
    {
      const campos = { etapa: curto(a.etapa, 60), status: curto(a.status, 40), prazo: data(a.prazo), responsavel: pessoa(a.responsavel) };
      if (Object.values(campos).some((v) => v)) acoes.push({ tipo: 'atualizarCard', codigo, ...campos });
    }
    else if (a?.tipo === 'criarCard' && curto(a.titulo, 90))
      acoes.push({ tipo: 'criarCard', titulo: curto(a.titulo, 90), modulo: curto(a.modulo, 40), prioridade: PRIORIDADES.includes(a.prioridade) ? a.prioridade : null, prazo: data(a.prazo), responsavel: pessoa(a.responsavel) });
    else if (a?.tipo === 'comentar' && codigos.has(codigo) && texto(a.texto, 600))
      acoes.push({ tipo: 'comentar', codigo, texto: texto(a.texto, 600) });
    else if (a?.tipo === 'rascunhoTeams' && destino(a.para) && texto(a.texto, 1200))
      acoes.push({ tipo: 'rascunhoTeams', para: destino(a.para), texto: texto(a.texto, 1200) });
    else if (a?.tipo === 'rascunhoEmail' && destino(a.para) && texto(a.corpo, 4000))
      acoes.push({ tipo: 'rascunhoEmail', para: destino(a.para), assunto: curto(a.assunto, 120) ?? 'Atualização', corpo: texto(a.corpo, 4000) });
    else if (a?.tipo === 'cobranca' && pessoa(a.para) && texto(a.texto, 1200))
    {
      const lista = (Array.isArray(a.codigos) ? a.codigos : []).map((c) => String(c).trim().toUpperCase()).filter((c) => codigos.has(c));
      acoes.push({ tipo: 'cobranca', para: pessoa(a.para), codigos: lista, texto: texto(a.texto, 1200) });
    }
  }
  return { disponivel: true, resumo: curto(json?.resumo, 240) ?? '', acoes };
}

export async function executarComando(entrada, cliente)
{
  const pedido = String(entrada?.pedido ?? '').trim();
  exigir(pedido.length >= 3 && pedido.length <= 2000, 400, 'Escreva um pedido de até 2 mil caracteres.');
  exigir(entrada?.snapshot && typeof entrada.snapshot === 'object', 400, 'Envie o resumo calculado da semana.');
  const json = JSON.stringify(entrada.snapshot);
  exigir(json.length <= 60000, 400, 'Resumo da semana grande demais.');
  if (!process.env.GEMINI_API_KEY) return { disponivel: false, mensagem: SEM_CHAVE, resumo: '', acoes: [] };
  const bruto = await gerar(cliente ?? (await criarCliente()), SISTEMA_COMANDO, `Hoje: ${entrada?.hoje ?? ''}\n\n# Dados calculados\n${json}\n\n# Pedido\n${pedido}`);
  return validarComando(bruto, entrada.snapshot, pedido);
}

export function handlerDe(tratar, falha)
{
  return async function handler(req, res)
  {
    res.setHeader('content-type', 'application/json');
    if (req.method !== 'POST')
    {
      res.statusCode = 405;
      res.end(JSON.stringify({ erro: 'Use POST.' }));
      return;
    }
    try
    {
      const entrada = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body ?? {});
      res.statusCode = 200;
      res.end(JSON.stringify(await tratar(entrada)));
    }
    catch (erro)
    {
      res.statusCode = erro.status || 500;
      res.end(JSON.stringify({ erro: erro.message || falha }));
    }
  };
}
