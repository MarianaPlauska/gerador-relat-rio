import type { ItemDossie } from './typesDossie.ts';

type MapaItens = Record<string, Pick<ItemDossie, 'codigo' | 'dependeDe' | 'notaDecisao' | 'bloqueioExterno'>>;

// Dependências explícitas (dependeDe) mais códigos citados na nota ou no bloqueio.
export function dependenciasDoItem(item: MapaItens[string], itens: MapaItens): string[]
{
  const texto = `${item.notaDecisao ?? ''} ${item.bloqueioExterno ?? ''}`.toUpperCase();
  const citados = [...texto.matchAll(/\b(DEV-\d{3,4})\b/g)].map((m) => m[1]!);
  return [...new Set([...(item.dependeDe ?? []), ...citados])].filter((c) => c !== item.codigo && itens[c]);
}

// true se "de" passar a depender de "para" e isso fechar um ciclo (para já chega em de).
export function criaCicloDependencia(itens: MapaItens, de: string, para: string): boolean
{
  if (de === para) return true;
  const visitados = new Set<string>();
  const pilha = [para];
  while (pilha.length)
  {
    const atual = pilha.pop()!;
    if (atual === de) return true;
    if (visitados.has(atual)) continue;
    visitados.add(atual);
    const item = itens[atual];
    if (item) pilha.push(...dependenciasDoItem(item, itens));
  }
  return false;
}
