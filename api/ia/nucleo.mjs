// @ts-nocheck
const GEMINI_MODELO = process.env.GEMINI_MODELO || 'gemini-2.5-flash';
const GROQ_MODELO = process.env.GROQ_MODELO || 'llama-3.3-70b-versatile';

const SISTEMA = [
  'Você organiza texto de um relatório de supervisão de desenvolvimento para a diretoria.',
  'Responda só com JSON válido, sem markdown.',
  'Nunca invente prazo, nome, causa de atraso, número ou etapa que não esteja no material.',
  'Se a pessoa não escreveu o motivo do atraso, justificativaAtraso deve ser null.',
  'porQueExecutivo é uma frase completa, no máximo 140 caracteres, cortada só no fim de uma palavra.',
  'etapasEspecificas são 2 ou 3 passos concretos desta tarefa, tirados da descrição. Proibido repetir "Validação dos requisitos", "Implementação" ou "Validação final e conclusão".',
  'resumoGestao, sustenta e encaminhamentos usam só o que as demandas e as notas confirmam.',
].join(' ');

export function cortarEmPalavra(texto, maximo)
{
  const limpo = String(texto ?? '').replace(/\s+/g, ' ').trim();
  if (limpo.length <= maximo) return limpo;
  const pedaco = limpo.slice(0, maximo);
  const espaco = pedaco.lastIndexOf(' ');
  return (espaco > 40 ? pedaco.slice(0, espaco) : pedaco).trim();
}

function exigir(condicao, status, mensagem)
{
  if (!condicao) {
    const erro = new Error(mensagem);
    erro.status = status;
    throw erro;
  }
}

function provedor()
{
  if (process.env.GEMINI_API_KEY) return 'gemini';
  if (process.env.GROQ_API_KEY) return 'groq';
  return '';
}

async function pedirGemini(prompt, sistema = SISTEMA)
{
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODELO}:generateContent?key=${process.env.GEMINI_API_KEY}`;
  const resposta = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: `${sistema}\n\n${prompt}` }] }],
      generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
    }),
  });
  const corpo = await resposta.json();
  if (!resposta.ok) throw Object.assign(new Error(corpo.error?.message || 'Gemini recusou o pedido.'), { status: 502 });
  return corpo.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') ?? '';
}

async function pedirGroq(prompt, sistema = SISTEMA)
{
  const resposta = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: JSON.stringify({
      model: GROQ_MODELO,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: sistema },
        { role: 'user', content: prompt },
      ],
    }),
  });
  const corpo = await resposta.json();
  if (!resposta.ok) throw Object.assign(new Error(corpo.error?.message || 'Groq recusou o pedido.'), { status: 502 });
  return corpo.choices?.[0]?.message?.content ?? '';
}

function validar(bruto, entrada)
{
  const json = JSON.parse(bruto.replace(/^```json\s*|```$/g, '').trim());
  const porCodigo = new Map((entrada.demandas ?? []).map((d) => [d.codigo, d]));
  const demandas = (Array.isArray(json.demandas) ? json.demandas : [])
    .filter((d) => porCodigo.has(d.codigo))
    .map((d) =>
    {
      const origem = porCodigo.get(d.codigo);
      const etapas = (Array.isArray(d.etapasEspecificas) ? d.etapasEspecificas : [])
        .map((e) => String(e).replace(/\s+/g, ' ').trim())
        .filter((e) => e && !/valida[cç][aã]o dos requisitos|valida[cç][aã]o final/i.test(e))
        .slice(0, 3);
      return {
        codigo: d.codigo,
        porQueExecutivo: cortarEmPalavra(d.porQueExecutivo, 140),
        etapasEspecificas: etapas,
        justificativaAtraso: origem.notaInformal?.trim() ? cortarEmPalavra(d.justificativaAtraso, 180) : null,
      };
    });
  const sustenta = (Array.isArray(json.sustenta) ? json.sustenta : []).map((l) => String(l).trim()).filter(Boolean).slice(0, 3);
  return {
    demandas,
    resumoGestao: cortarEmPalavra(json.resumoGestao, 500),
    sustenta,
    encaminhamentos: cortarEmPalavra(json.encaminhamentos, 500),
  };
}

export async function organizar(entrada)
{
  exigir(provedor(), 503, 'Sem chave. Defina GEMINI_API_KEY ou GROQ_API_KEY no ambiente.');
  exigir(Array.isArray(entrada?.demandas) && entrada.demandas.length > 0, 400, 'Envie ao menos uma demanda.');
  const prompt = JSON.stringify({
    semana: entrada.semana ?? '',
    demandas: entrada.demandas.slice(0, 40).map((d) => ({
      codigo: d.codigo,
      titulo: d.titulo ?? '',
      descricao: d.descricao ?? '',
      prioridade: d.prioridade ?? '',
      prazo: d.prazo ?? '',
      notaInformal: d.notaInformal ?? '',
      vencida: !!d.vencida,
      bloqueio: !!d.bloqueio,
    })),
  });
  const texto = provedor() === 'gemini' ? await pedirGemini(prompt) : await pedirGroq(prompt);
  return validar(texto, entrada);
}

const SISTEMA_META = [
  'Você propõe a frase de uma fórmula de meta para supervisão de desenvolvimento.',
  'Responda só com JSON válido, sem markdown: {"formula":"..."}',
  'A fórmula é uma frase só, em português: horas das demandas que se repetiram, divididas pela capacidade das mesmas pessoas.',
  'Use apenas os números recebidos. Não escolha 100. Não escreva percentual. Não invente prazo, data ou causa.',
].join(' ');

const FRASE_META = 'Horas das demandas que se repetiram, divididas pela capacidade das mesmas pessoas.';

export async function proporMeta(entrada)
{
  exigir(provedor(), 503, 'Sem chave. Defina GEMINI_API_KEY ou GROQ_API_KEY no ambiente.');
  const horasRepetidas = Number(entrada?.horasRepetidas);
  const capacidade = Number(entrada?.capacidade);
  const repetidas = Number(entrada?.repetidas);
  exigir(Number.isFinite(horasRepetidas) && horasRepetidas >= 0, 400, 'Envie as horas das demandas que se repetiram.');
  exigir(Number.isFinite(capacidade) && capacidade >= 0, 400, 'Envie a capacidade das mesmas pessoas.');
  exigir(Number.isFinite(repetidas) && repetidas >= 1, 400, 'A fórmula só existe quando uma tarefa se repete.');
  exigir(Array.isArray(entrada?.horasPorPessoa) && entrada.horasPorPessoa.length > 0, 400, 'Envie as horas por pessoa das duas semanas.');
  const prompt = JSON.stringify({
    horasPorPessoa: entrada.horasPorPessoa.map((p) => ({
      nome: String(p.nome ?? ''),
      anterior: Number(p.anterior) || 0,
      atual: Number(p.atual) || 0,
    })),
    demandasRepetidas: repetidas,
    comDataAnteriorAHoje: Number(entrada?.vencidas) || 0,
    horasDasRepetidas: horasRepetidas,
    capacidadeDasMesmasPessoas: capacidade,
  });
  const texto = provedor() === 'gemini' ? await pedirGemini(prompt, SISTEMA_META) : await pedirGroq(prompt, SISTEMA_META);
  let formula = FRASE_META;
  try
  {
    const json = JSON.parse(String(texto).replace(/^```json\s*|```$/g, '').trim());
    const frase = cortarEmPalavra(json.formula, 220);
    if (frase && !/100|%|prazo|venc/i.test(frase)) formula = frase;
  }
  catch
  {
    formula = FRASE_META;
  }
  const saida = { formula };
  if (capacidade > 0) saida.valor = Math.round((horasRepetidas / capacidade) * 100) / 100;
  return saida;
}
