import { tratarPedidoSunfy } from '../../apps/relatorio/src/lib/server/sunfySync';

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

export default async function handler(req: Pedido, res: Resposta): Promise<void>
{
  if (req.method !== 'POST')
  {
    res.status(405).json({ ok: false, erro: 'Use POST.' });
    return;
  }
  try
  {
    const entrada = typeof req.body === 'string' ? JSON.parse(req.body || '{}') as unknown : req.body;
    const { status, corpo } = await tratarPedidoSunfy(entrada, process.env);
    res.status(status).json(corpo);
  }
  catch (erro)
  {
    res.status(500).json({ ok: false, erro: erro instanceof Error ? erro.message : 'Falha ao enviar para o SunFy.' });
  }
}
