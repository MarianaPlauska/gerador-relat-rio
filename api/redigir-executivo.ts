type Pedido =
{
  method?: string;
  body?: unknown;
};

type Resposta =
{
  status(codigo: number): Resposta;
  json(conteudo: unknown): void;
};

type TextoExecutivo =
{
  resumoDireto: string;
  confirmacoesGestao: string[];
  regrasOperacao: { protecao: string[]; suporteAlinhamento: string[] };
};

const semTracos = (texto: string) => texto.replace(/[—–]/g, '-').trim();

type ResumoSegunda =
{
  resumo: string;
  oQueAndou: string;
  bloqueios: string;
  chance: string;
};

function validarSegunda(saida: unknown): ResumoSegunda
{
  if (!saida || typeof saida !== 'object') throw new Error('Resposta inválida do modelo.');
  const valor = saida as Partial<ResumoSegunda>;
  if ([valor.resumo, valor.oQueAndou, valor.bloqueios, valor.chance].some((campo) => typeof campo !== 'string'))
  {
    throw new Error('Resumo de segunda incompleto.');
  }
  return {
    resumo: semTracos(valor.resumo!),
    oQueAndou: semTracos(valor.oQueAndou!),
    bloqueios: semTracos(valor.bloqueios!),
    chance: semTracos(valor.chance!),
  };
}

function validar(saida: unknown): TextoExecutivo
{
  if (!saida || typeof saida !== 'object') throw new Error('Resposta inválida do modelo.');
  const valor = saida as Partial<TextoExecutivo>;
  if (typeof valor.resumoDireto !== 'string' || !Array.isArray(valor.confirmacoesGestao)) throw new Error('Resposta incompleta do modelo.');
  if (!valor.regrasOperacao || !Array.isArray(valor.regrasOperacao.protecao) || !Array.isArray(valor.regrasOperacao.suporteAlinhamento)) throw new Error('Regras de operação ausentes.');
  return {
    resumoDireto: semTracos(valor.resumoDireto),
    confirmacoesGestao: valor.confirmacoesGestao.filter((x): x is string => typeof x === 'string').map(semTracos).slice(0, 8),
    regrasOperacao: {
      protecao: valor.regrasOperacao.protecao.filter((x): x is string => typeof x === 'string').map(semTracos).slice(0, 4),
      suporteAlinhamento: valor.regrasOperacao.suporteAlinhamento.filter((x): x is string => typeof x === 'string').map(semTracos).slice(0, 4),
    },
  };
}

export default async function handler(req: Pedido, res: Resposta): Promise<void>
{
  if (req.method !== 'POST')
  {
    res.status(405).json({ erro: 'Use POST.' });
    return;
  }
  const chave = process.env.GEMINI_API_KEY;
  if (!chave)
  {
    res.status(503).json({ erro: 'Redação assistida indisponível.' });
    return;
  }

  try
  {
    const entrada = typeof req.body === 'string' ? JSON.parse(req.body) as unknown : req.body;
    const dados = JSON.stringify(entrada ?? {});
    if (dados.length > 80_000) throw new Error('Plano muito extenso para revisão textual.');
    const modoSegunda = !!entrada && typeof entrada === 'object' && (entrada as { modo?: string }).modo === 'resumo_segunda';
    const prompt = modoSegunda
      ? [
        'Redija em português direto para a diretoria o resumo de segunda ou sexta.',
        'Não use travessão longo (—) nem meia-risca (–). Não invente fatos.',
        'Preserve literalmente todos os números, percentuais, nomes e códigos DEV-XXX fornecidos.',
        'Responda somente JSON válido, sem markdown, com as chaves resumo, oQueAndou, bloqueios e chance, todas strings curtas.',
        'resumo: duas frases com a chance de fechar e o que resta.',
        'oQueAndou: o que fechou no prazo.',
        'bloqueios: travados e estagnação com o motivo objetivo.',
        'chance: uma frase com a cobertura da amostra.',
        'Dados já medidos:',
        dados,
      ].join('\n')
      : [
        'Redija em português direto para a diretoria, sem jargões técnicos soltos.',
        'Não use travessão longo (—) nem meia-risca (–). Não invente fatos.',
        'Preserve literalmente todos os números, percentuais, nomes e códigos DEV-XXX fornecidos.',
        'Responda somente JSON válido, sem markdown, com as chaves resumoDireto (string), confirmacoesGestao (array de strings), regrasOperacao (objeto com protecao e suporteAlinhamento, arrays de strings).',
        'Enxugue o texto, mantenha causas, decisões e limites operacionais auditáveis.',
        'Dados numéricos do plano:',
        dados,
      ].join('\n');
    const resposta = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(chave)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
      }),
    });
    if (!resposta.ok) throw new Error(`Gemini respondeu ${resposta.status}.`);
    const corpo = await resposta.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
    const texto = corpo.candidates?.[0]?.content?.parts?.map((parte) => parte.text ?? '').join('').trim();
    if (!texto) throw new Error('Gemini não retornou texto.');
    const saida = JSON.parse(texto) as unknown;
    res.status(200).json(modoSegunda ? validarSegunda(saida) : validar(saida));
  }
  catch (erro)
  {
    res.status(502).json({ erro: erro instanceof Error ? erro.message : 'Não foi possível refinar o resumo.' });
  }
}
