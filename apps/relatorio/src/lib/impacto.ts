import { definicoesPadrao, ehDiaUtil, somarDias, type CardSnapshot, type Pessoa } from '@supervisao/core';
import type { NotasRelatorio } from './armazenamento.ts';
import { dataDaDemanda, horasDaDemanda, nomeDoDono, pessoaDoCard } from './visao.ts';

function escapar(texto: string): string
{
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function citadosNoTexto(texto: string, cards: CardSnapshot[]): string[]
{
  const achados: { codigo: string; index: number }[] = [];
  for (const card of new Map(cards.map((c) => [c.codigo, c])).values())
  {
    if (!card.codigo) continue;
    const busca = new RegExp(`(?<![A-Za-z0-9])${escapar(card.codigo)}(?![A-Za-z0-9])`, 'i');
    const achou = texto.match(busca);
    if (achou?.index !== undefined) achados.push({ codigo: card.codigo, index: achou.index });
  }
  return achados.sort((a, b) => a.index - b.index).map((a) => a.codigo);
}

export function somarDiasUteis(iso: string, dias: number): string
{
  const feriados = definicoesPadrao.feriados;
  let atual = iso.slice(0, 10);
  let restam = Math.max(0, Math.floor(dias));
  let guarda = 0;
  while (restam > 0 && guarda < 3700)
  {
    atual = somarDias(atual, 1);
    if (ehDiaUtil(atual, feriados)) restam -= 1;
    guarda += 1;
  }
  return atual;
}

export interface Afetada
{
  codigo: string;
  titulo: string;
  dono: string;
  prazo?: string;
  novoPrazo?: string;
  dias: number;
  necessario: boolean;
}

export interface Impacto
{
  horasCausa: number;
  causas: string[];
  afetadas: Afetada[];
}

export function impactoDaConclusao(notas: NotasRelatorio, cards: CardSnapshot[], pessoas: Pessoa[]): Impacto
{
  const porCodigo = new Map(cards.map((c) => [c.codigo, c]));
  const citados = new Set(citadosNoTexto(notas.conclusao ?? '', cards));
  const causas = (notas.causas ?? []).filter((codigo) => citados.has(codigo) && porCodigo.has(codigo));
  const horasCards = causas.reduce((soma, codigo) => soma + horasDaDemanda(porCodigo.get(codigo)!), 0);
  const outro = Number(notas.horasOutroMotivo);
  const horasCausa = horasCards + (Number.isFinite(outro) && outro > 0 ? outro : 0);
  const necessarios = new Set(notas.necessarios ?? []);
  const afetadas = citadosNoTexto(notas.conclusao ?? '', cards)
    .filter((codigo) => !causas.includes(codigo))
    .flatMap((codigo) =>
    {
      const card = porCodigo.get(codigo);
      if (!card) return [];
      const capacidade = pessoaDoCard(card, pessoas)?.capacidadeHorasSemana ?? 40;
      const porDia = capacidade > 0 ? capacidade / 5 : 0;
      const dias = porDia > 0 && horasCausa > 0 ? Math.ceil(horasCausa / porDia) : 0;
      const prazo = dataDaDemanda(card);
      return [{
        codigo,
        titulo: card.titulo || card.assunto || 'Sem título',
        dono: nomeDoDono(card, pessoas) || 'sem responsável',
        ...(prazo ? { prazo, novoPrazo: somarDiasUteis(prazo, dias) } : {}),
        dias,
        necessario: necessarios.has(codigo),
      }];
    });
  return { horasCausa, causas, afetadas };
}

export function fraseDoImpacto(impacto: Impacto): string
{
  const horas = impacto.horasCausa.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const quantidade = impacto.afetadas.length;
  const maximo = impacto.afetadas.reduce((maior, linha) => Math.max(maior, linha.dias), 0);
  const necessarias = impacto.afetadas.filter((linha) => linha.necessario).length;
  const demandas = quantidade === 1 ? '1 demanda atrasa' : `${quantidade} demandas atrasam`;
  const dias = maximo === 1 ? '1 dia útil' : `${maximo} dias úteis`;
  const marcas = necessarias === 1 ? '1 marcada como necessária' : `${necessarias} marcadas como necessárias`;
  return `A mudança toma ${horas}h. ${demandas} até ${dias}; ${marcas}.`;
}
