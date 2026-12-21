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
