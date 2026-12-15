import { beforeEach, describe, expect, it, vi } from 'vitest';
import { storeDossie } from './storeDossie.svelte.ts';

const guardado = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (chave: string) => guardado.get(chave) ?? null,
  setItem: (chave: string, valor: string) => guardado.set(chave, valor),
  removeItem: (chave: string) => guardado.delete(chave),
});
vi.mock('../firebaseConfig.ts', () => ({ firebaseConfig: { apiKey: '' } }));

const salvo = async (id: string) => (await storeDossie.listarDossiesSalvos()).find((d) => d.id === id)!;

describe('fechamento do direcionamento', () =>
{
  beforeEach(() => guardado.clear());

  it('fecha, grava data, autoria e nota, e reabre limpando o registro', async () =>
  {
    const { dossie } = await storeDossie.criarNovoDossie({ usarBaselineDevKitu: true });
    expect((await salvo(dossie.id)).situacao ?? 'aberto').toBe('aberto');

    expect(await storeDossie.fecharDirecionamento('Combinado com a diretoria — dezembro')).toBe(true);
    const fechado = await salvo(dossie.id);
    expect(fechado).toMatchObject({ situacao: 'fechado', fechadoPor: 'Mariana Coutinho', notaFechamento: 'Combinado com a diretoria: dezembro' });
    expect(new Date(fechado.fechadoEm!).toISOString()).toBe(fechado.fechadoEm);
    expect(await storeDossie.fecharDirecionamento()).toBe(false);

    expect(await storeDossie.reabrirDirecionamento()).toBe(true);
    const reaberto = await salvo(dossie.id);
    expect(reaberto.situacao).toBe('aberto');
    for (const campo of ['fechadoEm', 'fechadoPor', 'notaFechamento']) expect(reaberto).not.toHaveProperty(campo);
    expect(storeDossie.estado.logs.filter((l) => l.campo === 'situacao').map((l) => l.depois)).toEqual(['aberto', 'fechado']);
  });

  it('restaurar uma revisão anterior não desfaz o fechamento', async () =>
  {
    const { dossie } = await storeDossie.criarNovoDossie({ usarBaselineDevKitu: true });
    const revisao = await storeDossie.congelarRevisao('Acordo');
    await storeDossie.fecharDirecionamento();
    expect(await storeDossie.restaurarRevisao(revisao!.id)).toBe(true);
    expect(await salvo(dossie.id)).toMatchObject({ situacao: 'fechado', fechadoPor: 'Mariana Coutinho' });
  });
});
