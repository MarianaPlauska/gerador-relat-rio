import { higienizarTextoPdf } from '../exportacao/pdfHigiene.ts';
import { anonimizarTexto } from './dossie.ts';

export type ProvedorIaGratuita = 'cloudflare' | 'groq';

export interface ConfigIaOpcional
{
  provedor: ProvedorIaGratuita;
  token: string;
  accountId: string;
  modelo: string;
}

const CHAVE_CFG = 'orbis-ia-correlacao-cfg';

export const DESCRICAO_MOTOR_LOCAL = 'O motor principal do OrbisOS roda 100% local (Monte Carlo, Lei de Little, Markov e busca local).';
export const AVISO_IA_OPCIONAL = 'Apoio opcional: chave salva só neste navegador, com dados sensíveis anonimizados antes do envio (ZDR).';

export const MODELO_PADRAO: Record<ProvedorIaGratuita, string> = {
  cloudflare: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  groq: 'openai/gpt-oss-120b',
};

export function carregarConfigIa(): ConfigIaOpcional
{
  const padrao: ConfigIaOpcional = {
    provedor: 'cloudflare',
    token: '',
    accountId: '',
    modelo: MODELO_PADRAO.cloudflare,
  };
  if (typeof localStorage === 'undefined') return padrao;
  try
  {
    const bruto = localStorage.getItem(CHAVE_CFG);
    if (!bruto) return padrao;
    const lido = JSON.parse(bruto) as Partial<ConfigIaOpcional>;
    const provedor: ProvedorIaGratuita = lido.provedor === 'groq' ? 'groq' : 'cloudflare';
    return {
      provedor,
      token: lido.token ?? '',
      accountId: lido.accountId ?? '',
      modelo: lido.modelo?.trim() || MODELO_PADRAO[provedor],
    };
  }
  catch
  {
    return padrao;
  }
}

export function salvarConfigIa(cfg: ConfigIaOpcional): void
{
  if (typeof localStorage === 'undefined') return;
  try
  {
    localStorage.setItem(CHAVE_CFG, JSON.stringify(cfg));
  }
  catch
  {
    // armazenamento indisponível
  }
}

export async function sintetizarComIaGratuita(dossie: string, cfg: ConfigIaOpcional): Promise<string>
{
  const token = cfg.token.trim();
  if (!token) throw new Error('Informe o token da API gratuita (salvo só neste navegador).');

  const dossieAnonimizado = anonimizarTexto(dossie);
  const modelo = cfg.modelo.trim() || MODELO_PADRAO[cfg.provedor];
  let url = '';
  if (cfg.provedor === 'cloudflare')
  {
    const accountId = cfg.accountId.trim();
    if (!accountId) throw new Error('Informe o Account ID da Cloudflare Workers AI.');
    url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/v1/chat/completions`;
  }
  else
  {
    url = 'https://api.groq.com/openai/v1/chat/completions';
  }

  const resposta = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      model: modelo,
      temperature: 0.2,
      max_tokens: 480,
      messages: [
        {
          role: 'system',
          content: 'Você resume correlações técnicas com base apenas nos fatos enviados. Use português simples e direto. Nunca invente dados e nunca use travessões.',
        },
        {
          role: 'user',
          content: dossieAnonimizado,
        },
      ],
    }),
  });

  if (!resposta.ok)
  {
    const detalhe = await resposta.text().catch(() => '');
    throw new Error(`API retornou ${resposta.status}. ${detalhe.slice(0, 120) || 'Use "Copiar dossiê" se o navegador bloquear CORS.'}`);
  }

  const json = (await resposta.json()) as {
    choices?: { message?: { content?: string } }[];
    result?: { response?: string };
  };
  const texto = json.choices?.[0]?.message?.content ?? json.result?.response ?? '';
  if (!texto.trim()) throw new Error('A API respondeu sem conteúdo.');
  return higienizarTextoPdf(texto.trim());
}
