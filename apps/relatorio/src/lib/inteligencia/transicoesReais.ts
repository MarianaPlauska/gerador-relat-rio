export interface MudancaStatus
{
  codigo: string;
  campo: string;
  para: string;
  em: string;
}

export const MINIMO_TRANSICOES_REAIS = 30;

const dia = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
const diasEntre = (de: string, ate: string) => Math.max(0, Math.round((dia(ate) - dia(de)) / 86400000));

// converte o log de mudanças de status em contagens diárias da cadeia (0..3 transientes, 4 concluído, 5 cancelado):
// cada dia parado no estado conta como permanência i -> i e cada mudança conta uma saída i -> j.
// Sem 30 mudanças ou com algum estado transiente nunca visto, devolve undefined e o motor segue com a referência.
export function contagensDoLog(log: MudancaStatus[], estado: (status: string) => number, hoje: string): number[][] | undefined
{
  const mudancas = log.filter((t) => t.campo === 'status');
  if (mudancas.length < MINIMO_TRANSICOES_REAIS) return undefined;
  const contagens = Array.from({ length: 4 }, () => [0, 0, 0, 0, 0, 0]);
  const porCard = new Map<string, MudancaStatus[]>();
  for (const t of mudancas) porCard.set(t.codigo, [...(porCard.get(t.codigo) ?? []), t]);
  for (const lista of porCard.values())
  {
    lista.sort((a, b) => a.em.localeCompare(b.em));
    lista.forEach((t, i) =>
    {
      const origem = estado(t.para);
      if (origem > 3) return;
      const seguinte = lista[i + 1];
      const dias = diasEntre(t.em, seguinte?.em ?? hoje);
      const linha = contagens[origem]!;
      if (!seguinte)
      {
        linha[origem]! += dias;
        return;
      }
      linha[origem]! += Math.max(0, dias - 1);
      const destino = estado(seguinte.para);
      linha[destino]! += 1;
    });
  }
  return contagens.some((linha) => linha.reduce((s, v) => s + v, 0) <= 0) ? undefined : contagens;
}
