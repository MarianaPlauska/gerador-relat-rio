import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig, type Plugin } from 'vite';
import { organizar } from '../../api/ia/nucleo.mjs';

const iaLocal: Plugin = {
  name: 'ia-organizar',
  configureServer(server)
  {
    server.middlewares.use('/api/ia/organizar', (req, res) =>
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
          const saida = await organizar(entrada);
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify(saida));
        }
        catch (erro)
        {
          res.statusCode = (erro as { status?: number }).status || 500;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ erro: erro instanceof Error ? erro.message : 'Não consegui organizar o texto.' }));
        }
      });
    });
  },
};

export default defineConfig({
  // pasta fixa: sem opções, na Vercel o adapter grava em .vercel/output e o vercel.json não acha o site
  plugins: [iaLocal, sveltekit({ adapter: adapter({ pages: 'build', assets: 'build' }) })],
});
