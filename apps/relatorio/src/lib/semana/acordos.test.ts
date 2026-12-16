import type { Ata, CardSnapshot } from '@supervisao/core';
import { describe, expect, it, vi } from 'vitest';
import type { GovernancaSemana, SlotDiario } from '../armazenamento.ts';
import { tratarSinalSunfy } from '../../../../../api/_lib/sunfySync.ts';
import { acordoCardsDia, acordoFoco, acordoRetrabalho, acordoSemDono, avaliarAcordos, avaliarSemanaPesada } from './acordos.ts';

const slot = (id: string, pessoa: string, dia: string, estadoDia: SlotDiario['estadoDia'] = 'acao_do_dia'): SlotDiario =>
  ({ id, codigo: id, pessoa, dia, origem: 'autoincluido', estadoDia, atualizadoEm: '2026-12-14T08:00:00' });
const card = (codigo: string, extra: Partial<CardSnapshot> = {}): CardSnapshot =>
  ({ codigo, responsaveis: ['p1'], origens: [], ...extra });
const nome = (id: string) => ({ p1: 'Douglas', p2: 'Ana' }[id] ?? id);

describe('acordos da semana', () =>
{
  it('acende o dia com mais de 2 cards abertos de hoje em diante e ignora feitos e passado', () =>
  {
    const slots = [
      slot('DEV-1', 'p1', '2026-12-17'), slot('DEV-2', 'p1', '2026-12-17'), slot('DEV-3', 'p1', '2026-12-17'),
      slot('DEV-4', 'p2', '2026-12-17'), slot('DEV-5', 'p2', '2026-12-17'), slot('DEV-6', 'p2', '2026-12-17', 'feita'),
      slot('DEV-7', 'p2', '2026-12-15'), slot('DEV-8', 'p2', '2026-12-15'), slot('DEV-9', 'p2', '2026-12-15'),
    ];
    const acordo = acordoCardsDia(slots, '2026-12-16', nome);
    expect(acordo.ok).toBe(false);
    expect(acordo.quebras).toEqual([{ texto: 'Douglas, qui 17/12: 3 cards (DEV-1, DEV-2, DEV-3)' }]);
    expect(acordoCardsDia([], '2026-12-16', nome).semDados).toBe(true);
  });

  it('acende card aberto sem dono a partir de 48h', () =>
  {
    const cards = [
      card('DEV-1', { responsaveis: [], abertura: '2026-12-13T10:00' }),
      card('DEV-2', { responsaveis: [], abertura: '2026-12-15T10:00' }),
      card('DEV-3', { abertura: '2026-12-01' }),
      card('DEV-4', { responsaveis: [], abertura: '2026-12-01', situacao: 'concluido', concluidoEm: '2026-12-02' }),
    ];
    const acordo = acordoSemDono(cards, '2026-12-16T11:00:00');
    expect(acordo.quebras.map((q) => q.codigo)).toEqual(['DEV-1']);
    expect(acordo.quebras[0]!.texto).toBe('DEV-1 sem dono há 3 dias');
  });

  it('retrabalho: reabertos ou voltou do PR sobre entregues, limite 8%', () =>
  {
    const entregues = Array.from({ length: 11 }, (_, i) => card(`DEV-${i}`, { situacao: 'concluido', concluidoEm: '2026-12-15' }));
    const gov: GovernancaSemana = { fechamento: { 'DEV-0': { voltouPr: true } } };
    const dentro = acordoRetrabalho([...entregues, card('DEV-X')], {});
    expect(dentro.ok).toBe(true);
    const fora = acordoRetrabalho(entregues, gov);
    expect(fora.ok).toBe(false);
    expect(fora.quebras[0]!.texto).toBe('9% de retrabalho: 1 de 11 entregues');
    expect(acordoRetrabalho([card('DEV-X')], {}).semDados).toBe(true);
  });

  it('foco: reunião ou intercorrência entre 9h e 11h na semana até hoje', () =>
  {
    const ata = (data: string, horario: string) => ({ id: data + horario, titulo: 'Daily', data, horario } as Ata);
    const atas = [ata('2026-12-14', '10:30'), ata('2026-12-15', '08:00 - 09:00'), ata('2026-12-15', '11:00'), ata('2026-12-18', '09:30')];
    const inter = [
      { id: 'a', descricao: 'Chamado P1', horas: 1, em: '2026-12-16T09:15:00', pessoa: 'Ana' },
      { id: 'b', descricao: 'Chamado P2', horas: 1, em: '2026-12-16T14:00:00', pessoa: 'Ana' },
    ];
    const acordo = acordoFoco(atas, inter, '2026-12-14', '2026-12-16');
    expect(acordo.quebras.map((q) => q.texto)).toEqual([
      'Reunião "Daily", seg 14/12 às 10:30',
      'Intercorrência de Ana registrada qua 16/12 às 09:15: Chamado P1',
    ]);
  });

  it('semana sem nada rompido fica silenciosa', () =>
  {
    const acordos = avaliarAcordos({ segunda: '2026-12-14', hoje: '2026-12-16', agora: '2026-12-16T12:00:00', cards: [], gov: {}, atas: [], nomeDaPessoa: nome });
    expect(acordos.every((a) => a.ok)).toBe(true);
  });
});

describe('semana pesada', () =>
{
  it('dispara por ocupação, suporte acima do buffer ou 3 críticos', () =>
  {
    const base = { semana: '2026-12-14', ocupacaoPct: 80, horasSuporte: 4, bufferSuporteH: 12, criticosAbertos: 2 };
    expect(avaliarSemanaPesada(base).pesada).toBe(false);
    expect(avaliarSemanaPesada({ ...base, ocupacaoPct: 85 }).pesada).toBe(false);
    expect(avaliarSemanaPesada({ ...base, ocupacaoPct: 92 }).motivos).toEqual(['ocupação de 92%']);
    expect(avaliarSemanaPesada({ ...base, horasSuporte: 13 }).motivos).toEqual(['suporte de 13h acima do buffer de 12h']);
    expect(avaliarSemanaPesada({ ...base, criticosAbertos: 3 }).motivos).toEqual(['3 itens críticos abertos']);
  });

  it('sinal: 503 sem SUNFY_SINAL_URL, assina e envia quando configurado', async () =>
  {
    const sem = await tratarSinalSunfy({ semana: '2026-12-14', semanaPesada: true, motivos: [] }, { SUNFY_USER_ID: 'u', SUNFY_WEBHOOK_SECRET: 's' });
    expect(sem.status).toBe(503);
    expect(sem.corpo.faltando).toEqual(['SUNFY_SINAL_URL']);

    const buscar = vi.fn(async () => new Response('{}', { status: 200 }));
    const env = { SUNFY_SINAL_URL: 'https://x/sinal', SUNFY_USER_ID: 'u', SUNFY_WEBHOOK_SECRET: 's' };
    const ok = await tratarSinalSunfy({ semana: '2026-12-14', semanaPesada: true, motivos: ['ocupação de 92%'] }, env, buscar as unknown as typeof fetch);
    expect(ok.status).toBe(200);
    const [url, init] = buscar.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://x/sinal');
    expect(JSON.parse(init.body as string)).toEqual({ user_id: 'u', source: 'orbis', type: 'semana_pesada', week: '2026-12-14', semanaPesada: true, reasons: ['ocupação de 92%'] });
    expect((init.headers as Record<string, string>)['X-Webhook-Signature']).toMatch(/^sha256=[0-9a-f]{64}$/);

    expect((await tratarSinalSunfy({ semana: 'x', semanaPesada: true }, env, buscar as unknown as typeof fetch)).status).toBe(400);
  });
});
