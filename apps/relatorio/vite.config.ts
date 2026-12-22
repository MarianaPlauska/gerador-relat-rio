import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { organizar, proporMeta, redigirDiretoria } from '../../api/ia/nucleo.mjs';
import { estruturarDemanda, executarComando, perguntarCopiloto } from '../../api/ia/genai.mjs';
import { tratarPedidoSunfy, tratarSinalSunfy } from '../../api/_lib/sunfySync.ts';

const raizRepositorio = fileURLToPath(new URL('../..', import.meta.url));
// as rotas /api/ia do dev leem a chave do .env.local da raiz; o que já está no terminal vale mais
Object.assign(process.env, { ...loadEnv('development', raizRepositorio, ['GEMINI_', 'GROQ_']), ...process.env });

async function enviarSunfyDev(entrada: unknown): Promise<unknown>
{
  const { status, corpo } = await tratarPedidoSunfy(entrada, { ...process.env, ...loadEnv('development', raizRepositorio, 'SUNFY_') });
  if (status !== 200) throw Object.assign(new Error(String(corpo.erro)), { status });
  return corpo;
}

async function sinalSunfyDev(entrada: unknown): Promise<unknown>
{
  const { status, corpo } = await tratarSinalSunfy(entrada, { ...process.env, ...loadEnv('development', raizRepositorio, 'SUNFY_') });
  if (status !== 200) throw Object.assign(new Error(String(corpo.erro)), { status });
  return corpo;
}

function ouvirIa(caminho: string, tratar: (entrada: unknown) => Promise<unknown>, falha: string): Plugin
{
  return {
    name: `ia-${caminho}`,
    configureServer(server)
    {
      server.middlewares.use(caminho, (req, res) =>
      {
        if (req.method !== 'POST')
        {
          res.statusCode = 405;
          res.end(JSON.stringify({ erro: 'Use POST.' }));
          return;
        }
        const pedacos: Buffer[] = [];
        req.on('data', (pedaco) => pedacos.push(Buffer.from(pedaco)));
        req.on('end', async () =>
        {
          try
          {
            const entrada = JSON.parse(Buffer.concat(pedacos).toString() || '{}');
            const saida = await tratar(entrada);
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify(saida));
          }
          catch (erro)
          {
            res.statusCode = (erro as { status?: number }).status || 500;
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify({ erro: erro instanceof Error ? erro.message : falha }));
          }
        });
      });
    },
  };
}

export default defineConfig({
  server: {
    host: true,
    allowedHosts: true,
  },
  // pasta fixa: sem opções, na Vercel o adapter grava em .vercel/output e o vercel.json não acha o site
  plugins: [
    ouvirIa('/api/ia/organizar', organizar, 'Não consegui organizar o texto.'),
    ouvirIa('/api/ia/meta', proporMeta, 'Não consegui propor a meta.'),
    ouvirIa('/api/ia/diretoria', redigirDiretoria, 'Não consegui redigir a diretoria.'),
    ouvirIa('/api/ia/estruturar-demanda', (e) => estruturarDemanda(e), 'Não consegui estruturar o texto.'),
    ouvirIa('/api/ia/copiloto', (e) => perguntarCopiloto(e), 'Não consegui responder.'),
    ouvirIa('/api/ia/comando', (e) => executarComando(e), 'Não consegui montar as ações.'),
    ouvirIa('/api/sunfy/enviar', enviarSunfyDev, 'Falha ao enviar para o SunFy.'),
    ouvirIa('/api/sunfy/sinal', sinalSunfyDev, 'Falha ao enviar o sinal para o SunFy.'),
    sveltekit({
      paths: { relative: false },
      adapter: adapter({ pages: 'build', assets: 'build', fallback: '200.html' }),
    }),
  ],
});
