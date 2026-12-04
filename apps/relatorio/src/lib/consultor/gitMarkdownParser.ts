import { semAcento } from '@supervisao/core';
import type { LeituraGit } from './tipos.ts';

const TERMOS = /correcao|fix|continuacao|ainda falta|ajuste rapido|reparo/;
const GENERICA = new Set(['fix', 'ajustes', 'wip', 'update', 'dev']);

interface ItemGit
{
  autor: string;
  pr?: number;
  branch?: string;
  revisoes?: number;
  arquivos: string[];
  descricao: string;
  texto: string;
}

const mesmoNome = (a: string, b: string) =>
{
  const x = semAcento(a).trim();
  const y = semAcento(b).trim();
  if (!x || !y) return false;
  if (x === y) return true;
  const primeiroX = x.split(' ')[0] ?? '';
  const primeiroY = y.split(' ')[0] ?? '';
  return primeiroX.length > 2 && (x.startsWith(primeiroY) || y.startsWith(primeiroX));
};

function campo(texto: string, nome: string): string | undefined
{
  const re = new RegExp(`(?:^|\\|)\\s*${nome}\\s*:\\s*([^|]+)`, 'i');
  return texto.match(re)?.[1]?.trim();
}

function itensDe(markdown: string): ItemGit[]
{
  const itens: ItemGit[] = [];
  let autor = '';
  let atual: ItemGit | undefined;
  const fechar = () =>
  {
    if (atual) itens.push(atual);
    atual = undefined;
  };
  for (const bruta of markdown.split(/\r?\n/))
  {
    const linha = bruta.trim();
    if (!linha) continue;
    const titulo = linha.match(/^#{1,3}\s+(.+)$/);
    if (titulo)
    {
      fechar();
      autor = titulo[1]!.trim();
      continue;
    }
    if (linha.startsWith('- '))
    {
      fechar();
      const corpo = linha.slice(2).trim();
      const pr = corpo.match(/PR\s*#(\d+)/i)?.[1];
      const revisoesTexto = campo(corpo, 'revis[oõ]es');
      const revisoes = revisoesTexto !== undefined && revisoesTexto !== '' ? Number(revisoesTexto.replace(',', '.')) : undefined;
      atual = {
        autor,
        ...(pr ? { pr: Number(pr) } : {}),
        ...(campo(corpo, 'branch') ? { branch: campo(corpo, 'branch') } : {}),
        ...(revisoes !== undefined && Number.isFinite(revisoes) ? { revisoes } : {}),
        arquivos: (campo(corpo, 'arquivos') ?? '').split(',').map((a) => a.trim()).filter(Boolean),
        descricao: '',
        texto: corpo,
      };
      continue;
    }
    if (!atual) continue;
    const descricao = linha.match(/^descri[cç][aã]o\s*:\s*(.*)$/i);
    if (descricao) atual.descricao = descricao[1]!.trim();
    atual.texto = `${atual.texto}\n${linha}`;
  }
  fechar();
  return itens;
}

export function lerGit(markdown: string, pessoaNome: string): LeituraGit
{
  const itens = itensDe(markdown);
  const temAutor = itens.some((item) => item.autor);
  const daPessoa = (item: ItemGit) => (temAutor ? mesmoNome(item.autor, pessoaNome) : true);
  const proprios = itens.filter(daPessoa);
  const vistos = new Set<string>();
  let retrabalhoProprio = 0;
  for (const item of proprios)
  {
    const texto = semAcento(`${item.texto} ${item.descricao}`);
    const repetido = item.arquivos.some((arquivo) => vistos.has(arquivo));
    if (TERMOS.test(texto) || repetido) retrabalhoProprio += 1;
    for (const arquivo of item.arquivos) vistos.add(arquivo);
  }
  const entregues = new Set<string>();
  let retrabalhoCruzado = 0;
  for (const item of itens)
  {
    if (daPessoa(item))
    {
      for (const arquivo of item.arquivos) entregues.add(arquivo);
    }
    else if (item.arquivos.some((arquivo) => entregues.has(arquivo))) retrabalhoCruzado += 1;
  }
  let semDescricao = 0;
  let semRevisaoHumana = 0;
  let branchGenerica = 0;
  let assuntoMisturado = 0;
  for (const item of proprios)
  {
    if (!item.descricao.trim()) semDescricao += 1;
    if (item.pr !== undefined && item.revisoes === 0) semRevisaoHumana += 1;
    if (item.branch && GENERICA.has(semAcento(item.branch).trim())) branchGenerica += 1;
    const codigos = new Set([...item.texto.toUpperCase().matchAll(/\b[A-Z][A-Z0-9]*-\d+\b/g)].map((achado) => achado[0]));
    if (codigos.size > 1) assuntoMisturado += 1;
  }
  return {
    prsMergeados: proprios.filter((item) => item.pr !== undefined).length,
    mergesDiretos: proprios.filter((item) => item.pr === undefined).length,
    retrabalhoProprio,
    retrabalhoCruzado,
    semDescricao,
    semRevisaoHumana,
    branchGenerica,
    assuntoMisturado,
  };
}
