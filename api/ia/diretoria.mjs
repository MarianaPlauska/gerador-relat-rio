// @ts-nocheck
import { redigirDiretoria } from './nucleo.mjs';

export default async function handler(req, res)
{
  if (req.method !== 'POST')
  {
    res.statusCode = 405;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ erro: 'Use POST.' }));
    return;
  }
  try
  {
    const entrada = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body ?? {});
    const saida = await redigirDiretoria(entrada);
    res.statusCode = 200;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(saida));
  }
  catch (erro)
  {
    res.statusCode = erro.status || 500;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ erro: erro.message || 'Não consegui redigir a diretoria.' }));
  }
}
