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

export function tituloLimpoDemanda(titulo: string): string
{
  let texto = titulo.replace(/\*\*/g, ' ').replace(/\s+/g, ' ').trim();
  texto = texto.replace(/^(?:DEV|SST)-\d{3,4}\s*/i, '').replace(/^[/:\s]+/, '');
  const corteInstrucao = texto.search(/\s+-\s+(?:meio|fim|virada|janeiro|1)/i);
  if (corteInstrucao > 4) texto = texto.slice(0, corteInstrucao);
  const corteGrito = texto.search(/\s+[A-ZÁÉÍÓÚÃÕÇ]{4,}(?:\s+[A-ZÁÉÍÓÚÃÕÇ]{2,})+/);
  // título todo em maiúsculas não tem instrução colada no fim
  if (corteGrito > 4 && /\p{Ll}/u.test(texto.slice(0, corteGrito))) texto = texto.slice(0, corteGrito);
  if (!texto.endsWith('...')) texto = texto.replace(/\s*[/:.-]+\s*$/, '').trim();
  const soParenteses = texto.match(/^\((.+)\)$/);
  if (soParenteses) texto = soParenteses[1]!.trim();
  return texto || titulo.replace(/\*\*/g, '').trim();
}

// chamado do formulário chega com o motivo no título ("Sugestão de melhoria · Kitu Sistema › Faturamento") e o pedido logo abaixo
export function tituloDoChamado(titulo: string, descricao: string | undefined): string
{
  const area = /·.*›\s*([^›]+)$/.exec(titulo)?.[1]?.trim();
  let pedido = /descri[cç][aã]o do solicitante:\s*([^\n]+)/i.exec(descricao ?? '')?.[1]?.trim();
  if (!area || !pedido) return titulo;
  const abertura = /^(?:pessoal|prezad[oa]s?|ol[aá]|bom dia|boa tarde|conforme convers[^,.]*|solicito|por gentileza|por favor)[\s,.!:]+/i;
  while (abertura.test(pedido)) pedido = pedido.replace(abertura, '');
  pedido = (pedido.split(/(?<=[.!?])\s/)[0] ?? pedido).replace(/[.:;,\s]+$/, '');
  if (!pedido) return titulo;
  if (pedido.length > 90) pedido = `${pedido.slice(0, pedido.lastIndexOf(' ', 87))}...`;
  return `${area}: ${pedido[0]!.toLocaleUpperCase('pt-BR')}${pedido.slice(1)}`;
}

export function motivoLimpoCard(motivo: string | undefined): string | undefined
{
  if (!motivo) return undefined;
  if (/\*\*|colocar para|meio de |fim de |anotação da gestão/i.test(motivo) || motivo.length > 48) return undefined;
  return motivo;
}

export function veioDaReuniao(nota: string | undefined): boolean
{
  const texto = nota?.trim() ?? '';
  return /anotação da gestão|diretriz da supervisão|\*\*/i.test(texto)
    || /^[\p{L} ]+:\s*(?:DEV|SST)[-\s]?\d/u.test(texto)
    || /\p{Lu}{4,}(?:\s+\p{Lu}{2,}){2,}/u.test(texto);
}

export function textoGuia(consulta: string, quantidade: number): string
{
  if (!consulta.trim()) return 'Busque pelo código ou por uma palavra do título.';
  if (quantidade === 0) return 'Nenhuma demanda com esse termo. Tente o código, como DEV-045.';
  return quantidade === 1 ? '1 demanda encontrada.' : `${quantidade} demandas encontradas.`;
}
