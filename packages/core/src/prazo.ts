import { estaConcluido } from './fluxo';
import type { CardSnapshot, Snapshot, TotaisPainel } from './tipos';

export interface PrazoDaFoto
{
  pct?: number;
  vencidas: number;
}

// Fotos antigas guardaram um percentual calculado sobre todos os cards, sem olhar data nenhuma.
export function prazoSemData(t: TotaisPainel): boolean
{
  return !!t.itensCronograma && t.ritmoAtrasadas !== undefined && t.foraDoPrazo === t.ritmoAtrasadas
    && t.dentroDoPrazoPct === Math.round(((t.itensCronograma - t.ritmoAtrasadas) / t.itensCronograma) * 100);
}

// Vale o percentual lido no painel. Sem ele: das demandas com prazo concluídas no mês da foto,
// mais as abertas já vencidas, quantas saíram até a data combinada.
export function prazoDaFoto(foto: Pick<Snapshot, 'data' | 'totais'> & { cards?: CardSnapshot[] } | undefined): PrazoDaFoto
{
  if (!foto) return { vencidas: 0 };
  const prazo = (c: CardSnapshot) => (c.vencimento ?? c.previsao ?? '').slice(0, 10);
  const comPrazo = (foto.cards ?? []).filter((c) => prazo(c) && !/cancelad/i.test(c.statusCard ?? ''));
  const vencidas = comPrazo.filter((c) => !estaConcluido(c) && prazo(c) < foto.data).length;
  const doPainel = foto.totais.dentroDoPrazoPct;
  if (doPainel !== undefined && !prazoSemData(foto.totais)) return { pct: doPainel, vencidas };
  const entregues = comPrazo.filter((c) => estaConcluido(c) && c.concluidoEm?.slice(0, 7) === foto.data.slice(0, 7));
  const base = entregues.length + vencidas;
  if (!base) return { vencidas };
  return { pct: Math.round((entregues.filter((c) => c.concluidoEm!.slice(0, 10) <= prazo(c)).length / base) * 100), vencidas };
}
