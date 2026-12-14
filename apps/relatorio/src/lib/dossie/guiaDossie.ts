import type { ItemDossie } from './typesDossie.ts';

export function iconeConclusao(concluida: boolean): 'check' | 'undo'
{
  return concluida ? 'undo' : 'check';
}

export function filtrarDemandas(itens: ItemDossie[], consulta: string): ItemDossie[]
{
  const termo = consulta.trim().toLocaleLowerCase('pt-BR');
  if (!termo) return itens;
  return itens.filter((item) => `${item.codigo} ${item.titulo} ${item.modulo} ${item.notaDecisao ?? ''}`.toLocaleLowerCase('pt-BR').includes(termo));
}

export function textoGuia(consulta: string, quantidade: number): string
{
  if (!consulta.trim()) return 'Busque pelo código ou por uma palavra do título. Depois escolha a ação, equilibre o plano e exporte o PDF.';
  if (quantidade === 0) return 'Nenhuma demanda com esse termo. Tente o código, como DEV-045.';
  const nome = quantidade === 1 ? 'demanda' : 'demandas';
  return `${quantidade} ${nome}. Leia no card, conclua no botão e aplique a ação em Equilibrar plano.`;
}
