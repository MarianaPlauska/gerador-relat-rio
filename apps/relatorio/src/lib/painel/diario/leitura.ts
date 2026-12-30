import type { CardSnapshot, Pessoa } from '@supervisao/core';

// Uma conta só para a lista, a telemetria e o gráfico: responsável e horas da leitura atual.

export const SEM_RESPONSAVEL = 'sem-responsavel';

export interface FatiaCarga
{
  id: string;
  nome: string;
  horas: number;
  capacidade: number;
  demandas: number;
  emRisco: number;
  atrasadas: number;
  noRitmo: number;
}

export interface LeituraViva
{
  pessoas: FatiaCarga[];
  horas: number;
  capacidade: number;
  demandas: number;
  emRisco: number;
  atrasadas: number;
  noRitmo: number;
}

const arredondar = (n: number) => Math.round(n * 10) / 10;

const limpar = (valor: string) => valor.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const slug = (valor: string) => limpar(valor).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function demandaNaCarga(card: CardSnapshot): boolean
{
  return card.situacao !== 'concluido' && !/resolvido|cancelado/i.test(card.statusCard ?? '');
}

export function horasTexto(n: number): string
{
  const valor = arredondar(n);
  return Number.isInteger(valor) ? String(valor) : valor.toFixed(1).replace('.', ',');
}

export function tomDaPessoa(indice: number): string
{
  const peso = [100, 74, 52, 86, 38][indice % 5];
  return `color-mix(in srgb, var(--marca) ${peso}%, var(--t-2))`;
}

export function acharPessoa(bruto: string | undefined, pessoas: Pessoa[]): Pessoa | undefined
{
  if (!bruto?.trim()) return undefined;
  const alvo = limpar(bruto);
  const alvoSlug = slug(bruto);
  return pessoas.find((p) => p.id === bruto || limpar(p.nome) === alvo || slug(p.nome) === alvoSlug || slug(p.id) === alvoSlug);
}

export function donoDoCard(card: CardSnapshot): string | undefined
{
  return card.responsavelEtapaAtual
    || card.responsaveis[0]
    || card.etapas?.find((e) => e.situacao === 'rodando' && e.pessoa)?.pessoa
    || card.etapas?.find((e) => e.pessoa)?.pessoa;
}

export function cargaDaLeitura(cards: CardSnapshot[], pessoas: Pessoa[]): LeituraViva
{
  const mapa = new Map<string, FatiaCarga>();
  const garantir = (id: string, nome: string, capacidade: number) =>
  {
    const atual = mapa.get(id);
    if (atual) return atual;
    const criada: FatiaCarga = { id, nome, horas: 0, capacidade, demandas: 0, emRisco: 0, atrasadas: 0, noRitmo: 0 };
    mapa.set(id, criada);
    return criada;
  };

  for (const pessoa of pessoas)
  {
    garantir(pessoa.id, pessoa.nome, pessoa.capacidadeHorasSemana || 40);
  }

  for (const card of cards.filter(demandaNaCarga))
  {
    const pessoa = acharPessoa(donoDoCard(card), pessoas);
    const fatia = pessoa
      ? garantir(pessoa.id, pessoa.nome, pessoa.capacidadeHorasSemana || 40)
      : garantir(SEM_RESPONSAVEL, 'Sem responsável', 0);
    fatia.horas = arredondar(fatia.horas + (card.horasEstimadas ?? 0));
    fatia.demandas += 1;
    if (card.ritmoPainel === 'atrasado' || card.situacao === 'atrasado') fatia.atrasadas += 1;
    else if (card.ritmoPainel === 'em_risco' || (card.motivosRisco?.length ?? 0) > 0) fatia.emRisco += 1;
    else fatia.noRitmo += 1;
  }

  const lista = [...mapa.values()].sort((a, b) =>
  {
    if (a.id === SEM_RESPONSAVEL) return 1;
    if (b.id === SEM_RESPONSAVEL) return -1;
    return a.nome.localeCompare(b.nome, 'pt');
  });

  return {
    pessoas: lista,
    horas: arredondar(lista.reduce((acc, p) => acc + p.horas, 0)),
    capacidade: arredondar(lista.reduce((acc, p) => acc + p.capacidade, 0)),
    demandas: lista.reduce((acc, p) => acc + p.demandas, 0),
    emRisco: lista.reduce((acc, p) => acc + p.emRisco, 0),
    atrasadas: lista.reduce((acc, p) => acc + p.atrasadas, 0),
    noRitmo: lista.reduce((acc, p) => acc + p.noRitmo, 0),
  };
}
