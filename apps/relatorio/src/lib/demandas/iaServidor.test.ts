import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const gerar = vi.fn();
vi.mock('@google/genai', () => ({
  GoogleGenAI: class
  {
    models = { generateContent: gerar };
  },
}));

const { estruturarDemanda, perguntarCopiloto, validarEstruturacao } = await import('../../../../../api/ia/genai.mjs');

const snapshot = { demandas: [{ codigo: 'DEV-012', vencimento: '2026-12-30', horasEstimadas: 8 }], totaisDoPainel: { dentroDoPrazoPct: 70 } };

describe('IA no servidor', () =>
{
  beforeEach(() =>
  {
    gerar.mockReset();
    process.env.GEMINI_API_KEY = 'teste';
  });
  afterEach(() =>
  {
    delete process.env.GEMINI_API_KEY;
  });

  it('sem chave devolve aviso sem chamar o Gemini', async () =>
  {
    delete process.env.GEMINI_API_KEY;
    expect(await estruturarDemanda({ texto: 'Corrigir login do portal' })).toMatchObject({ disponivel: false, demandasSugeridas: [] });
    expect(await perguntarCopiloto({ pergunta: 'O que atrasa?', snapshot })).toMatchObject({ disponivel: false, resposta: '' });
    expect(gerar).not.toHaveBeenCalled();
  });

  it('recusa entrada inválida antes de gastar chamada', async () =>
  {
    await expect(estruturarDemanda({ texto: 'oi' })).rejects.toMatchObject({ status: 400 });
    await expect(perguntarCopiloto({ pergunta: 'Por quê?' })).rejects.toMatchObject({ status: 400 });
    expect(gerar).not.toHaveBeenCalled();
  });

  it('valida o schema da estruturação e descarta o que não confere', async () =>
  {
    gerar.mockResolvedValue({
      text: JSON.stringify({
        resumo: 'Duas demandas — uma urgente',
        demandasSugeridas: [
          { codigo: 'dev-12', titulo: 'Corrigir login', prioridade: 'Alta', complexidade: '2', prazoSugerido: '2026-12-30', dependeDe: ['DEV-3', 'qualquer'], bloqueioExterno: '' },
          { codigo: 'XYZ', titulo: 'Nova exportação', prioridade: 'Urgentíssima', complexidade: 9, prazoSugerido: 'sexta' },
          { titulo: '' },
        ],
      }),
    });
    const saida = await estruturarDemanda({ texto: 'Ata: corrigir login e nova exportação' });
    expect(gerar.mock.calls[0]![0].config.responseMimeType).toBe('application/json');
    expect(saida.resumo).toBe('Duas demandas, uma urgente');
    expect(saida.demandasSugeridas).toEqual([
      { codigo: 'DEV-12', titulo: 'Corrigir login', modulo: null, prioridade: 'Alta', complexidade: 2, prazoSugerido: '2026-12-30', dependeDe: ['DEV-3'], bloqueioExterno: null },
      { codigo: null, titulo: 'Nova exportação', modulo: null, prioridade: null, complexidade: null, prazoSugerido: null, dependeDe: [], bloqueioExterno: null },
    ]);
  });

  it('JSON quebrado vira erro 502', async () =>
  {
    gerar.mockResolvedValue({ text: 'não é json' });
    await expect(estruturarDemanda({ texto: 'Corrigir login do portal' })).rejects.toMatchObject({ status: 502 });
  });

  it('copiloto corta frase com número inventado e cita só códigos do snapshot', async () =>
  {
    gerar.mockResolvedValue({ text: JSON.stringify({ resposta: 'DEV-012 vence em 30/12 com 8 horas. A chance caiu para 43 por cento. DEV-999 também.' }) });
    const saida = await perguntarCopiloto({ pergunta: 'O que pesa?', snapshot });
    expect(saida.resposta).toBe('DEV-012 vence em 30/12 com 8 horas.');
    expect(saida.citados).toEqual(['DEV-012']);
  });

  it('lista vazia ou ausente não quebra', () =>
  {
    expect(validarEstruturacao({})).toEqual({ disponivel: true, demandasSugeridas: [], resumo: '' });
  });
});
