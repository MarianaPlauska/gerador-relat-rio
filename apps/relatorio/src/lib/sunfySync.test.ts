import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  ErroConfigSunfy,
  SUNFY_INGEST_PADRAO,
  configDoAmbiente,
  enviarLoteParaSunFy,
  montarPayload,
  montarPedido,
  tratarPedidoSunfy,
  vencimentoDe,
} from '../../../../api/_lib/sunfySync.ts';

const config = { url: SUNFY_INGEST_PADRAO, userId: 'usuario-1', segredo: 'segredo-teste' };

describe('due_at', () =>
{
  it('usa data e hora quando há janela de horário', () =>
  {
    expect(vencimentoDe('2026-12-17', 'até 14:30')).toBe('2026-12-17T14:30');
    expect(vencimentoDe('2026-12-17', 'até 9:05')).toBe('2026-12-17T09:05');
  });

  it('usa só a data quando não há horário', () =>
  {
    expect(vencimentoDe('2026-12-17', undefined)).toBe('2026-12-17');
    expect(vencimentoDe('2026-12-17T00:00:00', 'sem hora')).toBe('2026-12-17');
  });

  it('omite due_at sem dia', () =>
  {
    expect(montarPayload({ codigo: 'DEV-1', titulo: 'X' }, 'u')).not.toHaveProperty('due_at');
  });
});

describe('payload', () =>
{
  it('manda external_ref sem prefixo orbis:', () =>
  {
    expect(montarPayload({ codigo: 'DEV-406', titulo: 'Ajuste' }, 'u').external_ref).toBe('DEV-406');
    expect(montarPayload({ codigo: 'orbis:DEV-406', titulo: 'Ajuste' }, 'u').external_ref).toBe('DEV-406');
  });

  it('intercorrência vai com título legível e as horas no conteúdo', () =>
  {
    const p = montarPayload({ codigo: 'ic-1734', titulo: 'preparar manual do banco', dia: '2026-12-16', observacao: '2 h de intercorrência', tipo: 'intercorrencia' }, 'u');
    expect(p.title).toBe('Intercorrência: preparar manual do banco');
    expect(p.external_ref).toBe('ic-1734');
    expect(p.content).toBe('2 h de intercorrência');
    expect(p.due_at).toBe('2026-12-16');
  });

  it('monta título, contexto e prioridade', () =>
  {
    const payload = montarPayload({ codigo: 'DEV-12', titulo: ' Cartão CNPJ ', etapa: 'Testes', projeto: 'DEV', horario: 'até 13:24', dia: '2026-12-18', prioridade: 'Crítica' }, 'u');
    expect(payload).toEqual({
      user_id: 'u',
      source: 'orbis',
      external_ref: 'DEV-12',
      title: 'DEV-12: Cartão CNPJ',
      content: 'Etapa: Testes. Projeto: DEV. Janela: até 13:24',
      due_at: '2026-12-18T13:24',
      priority: 'alta',
    });
    expect(montarPayload({ codigo: 'A', titulo: 'B', prioridade: 'Baixa' }, 'u').priority).toBe('baixa');
    expect(montarPayload({ codigo: 'A', titulo: 'B' }, 'u').priority).toBe('media');
  });
});

describe('assinatura', () =>
{
  it('assina o JSON compacto e manda Bearer', () =>
  {
    const { corpo, cabecalhos } = montarPedido({ codigo: 'DEV-1', titulo: 'Teste' }, config);
    expect(corpo).toBe(JSON.stringify(JSON.parse(corpo)));
    expect(corpo).not.toMatch(/\s{2}|": /);
    const esperado = createHmac('sha256', config.segredo).update(corpo, 'utf8').digest('hex');
    expect(cabecalhos['X-Webhook-Signature']).toBe(`sha256=${esperado}`);
    expect(cabecalhos.Authorization).toBe(`Bearer ${config.segredo}`);
    expect(cabecalhos['Content-Type']).toBe('application/json');
  });
});

describe('ambiente', () =>
{
  it('aponta as variáveis que faltam', () =>
  {
    expect(() => configDoAmbiente({})).toThrow(ErroConfigSunfy);
    try
    {
      configDoAmbiente({ SUNFY_USER_ID: 'u' });
    }
    catch (erro)
    {
      expect((erro as ErroConfigSunfy).faltando).toEqual(['SUNFY_WEBHOOK_SECRET']);
    }
  });

  it('usa a URL padrão', () =>
  {
    expect(configDoAmbiente({ SUNFY_USER_ID: 'u', SUNFY_WEBHOOK_SECRET: 's' }).url).toBe(SUNFY_INGEST_PADRAO);
  });

  it('responde 503 sem configuração e 400 sem itens válidos', async () =>
  {
    const semConfig = await tratarPedidoSunfy({ itens: [{ codigo: 'A', titulo: 'B' }] }, {});
    expect(semConfig.status).toBe(503);
    expect(semConfig.corpo.faltando).toEqual(['SUNFY_USER_ID', 'SUNFY_WEBHOOK_SECRET']);
    const semTitulo = await tratarPedidoSunfy({ itens: [{ codigo: 'A' }] }, { SUNFY_USER_ID: 'u', SUNFY_WEBHOOK_SECRET: 's' });
    expect(semTitulo.status).toBe(400);
  });
});

describe('lote', () =>
{
  it('conta criados, atualizados e erros', async () =>
  {
    const respostas = [
      new Response(JSON.stringify({ action: 'created' }), { status: 201 }),
      new Response(JSON.stringify({ action: 'updated' }), { status: 200 }),
      new Response(JSON.stringify({ error: 'assinatura inválida' }), { status: 401 }),
    ];
    const enviados: RequestInit[] = [];
    const buscar = (async (_url: string, init: RequestInit) =>
    {
      enviados.push(init);
      return respostas.shift()!;
    }) as typeof fetch;
    const lote = await enviarLoteParaSunFy([
      { codigo: 'DEV-1', titulo: 'A' },
      { codigo: 'DEV-2', titulo: 'B' },
      { codigo: 'DEV-3', titulo: 'C' },
    ], config, buscar);
    expect(lote).toMatchObject({ total: 3, criados: 1, atualizados: 1, erros: 1 });
    expect(lote.resultados[2]).toEqual({ codigo: 'DEV-3', ok: false, erro: 'assinatura inválida' });
    expect(enviados).toHaveLength(3);
  });
});
