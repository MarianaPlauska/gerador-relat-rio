import { estaConcluido, type CardSnapshot, type Snapshot } from '@supervisao/core';
import type { Dados } from './armazenamento.ts';

const limpo = (texto: string) =>
  texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function projetoAtivo(dados: Dados): string
{
  return (dados.registros.at(-1)?.pasta ?? dados.prefixo ?? 'DEV').toUpperCase();
}

export function fotoDoProjeto(dados: Dados, projeto = projetoAtivo(dados)): Snapshot | undefined
{
  return [...dados.fotos]
    .filter((f) => (f.pasta ?? dados.prefixo ?? 'DEV').toUpperCase() === projeto && (f.cards?.length ?? 0) > 0)
    .sort((a, b) => a.data.localeCompare(b.data))
    .at(-1);
}

export function pessoaPeloNome(dados: Dados, nome?: string)
{
  const alvo = limpo(nome || dados.identificacao.elaboradoPor || '');
  const primeiro = alvo.split(' ')[0] ?? '';
  if (!primeiro) return undefined;
  return dados.pessoas.find((p) =>
  {
    const n = limpo(p.nome);
    return n === alvo || n.startsWith(primeiro) || alvo.startsWith(n.split(' ')[0] ?? n);
  });
}

function ehMinha(card: CardSnapshot, pessoa: { id: string; nome: string }): boolean
{
  if (card.responsavelEtapaAtual === pessoa.id || card.responsaveis.includes(pessoa.id)) return true;
  const dono = limpo(card.responsavelEtapaAtual ?? card.responsaveis[0] ?? '');
  const nome = limpo(pessoa.nome);
  const primeiro = nome.split(' ')[0] ?? '';
  return !!dono && (dono === nome || dono.startsWith(primeiro) || primeiro.startsWith(dono.split(' ')[0] ?? dono));
}

export function demandasDoPainel(dados: Dados, nome?: string)
{
  const projeto = projetoAtivo(dados);
  const foto = fotoDoProjeto(dados, projeto);
  const abertas = (foto?.cards ?? []).filter((c) => !estaConcluido(c));
  const pessoa = pessoaPeloNome(dados, nome);
  const minhas = pessoa ? abertas.filter((c) => ehMinha(c, pessoa)) : [];
  const outras = pessoa ? abertas.filter((c) => !ehMinha(c, pessoa)) : abertas;
  const feitas = minhas.filter((c) => c.situacao === 'concluido' || /resolvido|conclu/i.test(c.statusCard ?? '')).length;
  return { projeto, foto, pessoa, minhas, outras, feitas, abertas: minhas.length - feitas };
}
