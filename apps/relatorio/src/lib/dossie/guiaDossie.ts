import { ROTULOS_ONDA_EXECUTIVA, type OndaExecutiva } from './pdfVetorial/ondas.ts';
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
  if (corteGrito > 4) texto = texto.slice(0, corteGrito);
  texto = texto.replace(/\s*[/:.-]+\s*$/, '').trim();
  const soParenteses = texto.match(/^\((.+)\)$/);
  if (soParenteses) texto = soParenteses[1]!.trim();
  return texto || titulo.replace(/\*\*/g, '').trim();
}

export function motivoLimpoCard(motivo: string | undefined): string | undefined
{
  if (!motivo) return undefined;
  if (/\*\*|colocar para|meio de |fim de |anotação da gestão/i.test(motivo) || motivo.length > 48) return undefined;
  return motivo;
}

const DESTINO_POR_ONDA: Record<OndaExecutiva, string> = {
  DEZ: 'Mantido na janela atual',
  VIRADA: 'Realocado para a virada do ano',
  MEIO_JAN: 'Realocado para janeiro',
  Q1: 'Realocado para o 1º trimestre',
};

export function motivoDecisaoPdf(nota: string | undefined, onda: OndaExecutiva): string
{
  const texto = nota?.trim();
  if (!texto) return `Planejada para ${ROTULOS_ONDA_EXECUTIVA[onda]}`;
  const coladoDaReuniao = /anotação da gestão|diretriz da supervisão|\*\*/i.test(texto)
    || /^[\p{L} ]+:\s*(?:DEV|SST)[-\s]?\d/u.test(texto)
    || /\p{Lu}{4,}(?:\s+\p{Lu}{2,}){2,}/u.test(texto);
  return coladoDaReuniao ? `${DESTINO_POR_ONDA[onda]} conforme alinhamento da gestão` : texto;
}

export function textoGuia(consulta: string, quantidade: number): string
{
  if (!consulta.trim()) return 'Busque pelo código ou por uma palavra do título. Depois escolha a ação, equilibre o plano e exporte o PDF.';
  if (quantidade === 0) return 'Nenhuma demanda com esse termo. Tente o código, como DEV-045.';
  const nome = quantidade === 1 ? 'demanda' : 'demandas';
  return `${quantidade} ${nome}. Leia no card, conclua no botão e aplique a ação em Equilibrar plano.`;
}
