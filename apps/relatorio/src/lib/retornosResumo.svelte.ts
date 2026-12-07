import type { RespostaInterativa } from '@supervisao/core';
import { minhasPublicacoes, nuvemLigada, ouvirRespostas } from './links.ts';

export const retornosResumo = $state<{ total: number; duvidas: number; porCodigo: Record<string, { total: number; duvidas: number }> }>({
  total: 0,
  duvidas: 0,
  porCodigo: {},
});

let iniciado = false;
let canceladores: (() => void)[] = [];

function recalcular()
{
  let total = 0;
  let duvidas = 0;
  for (const item of Object.values(retornosResumo.porCodigo))
  {
    total += item.total;
    duvidas += item.duvidas;
  }
  retornosResumo.total = total;
  retornosResumo.duvidas = duvidas;
}

export async function iniciarMonitorRetornos(): Promise<void>
{
  if (iniciado || !nuvemLigada()) return;
  iniciado = true;
  try
  {
    const lista = await minhasPublicacoes();
    const codigos = lista.filter((p) => p.ativo).map((p) => p.codigo);
    for (const c of canceladores) c();
    canceladores = [];
    for (const codigo of codigos)
    {
      const unsub = await ouvirRespostas(
        codigo,
        (respostas: RespostaInterativa[]) =>
        {
          const duvidas = respostas.filter((r) => r.marca === 'duvida').length;
          retornosResumo.porCodigo = {
            ...retornosResumo.porCodigo,
            [codigo]: { total: respostas.length, duvidas },
          };
          recalcular();
        },
        () =>
        {
          // falha silenciosa
        },
      );
      canceladores.push(unsub);
    }
  }
  catch
  {
    iniciado = false;
  }
}
