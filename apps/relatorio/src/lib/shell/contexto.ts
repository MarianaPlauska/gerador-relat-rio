import type { Dados } from '#lib/armazenamento.ts';

export interface ContextoBarra
{
  projeto?: string;
  semana?: string;
}

const CHAVE = 'orbisos-contexto-barra';

export function lerContextoBarra(): ContextoBarra
{
  if (typeof sessionStorage === 'undefined') return {};
  try
  {
    const bruto = JSON.parse(sessionStorage.getItem(CHAVE) ?? '{}') as ContextoBarra;
    return {
      ...(bruto.projeto ? { projeto: bruto.projeto } : {}),
      ...(bruto.semana ? { semana: bruto.semana } : {}),
    };
  }
  catch
  {
    return {};
  }
}

function gravar(parcial: ContextoBarra): ContextoBarra
{
  const proximo = { ...lerContextoBarra(), ...parcial };
  try
  {
    sessionStorage.setItem(CHAVE, JSON.stringify(proximo));
  }
  catch
  {
    // a barra segue nesta aba mesmo sem sessionStorage
  }
  return proximo;
}

export function lembrarContexto(parcial: ContextoBarra): void
{
  gravar(parcial);
}

export function publicarContexto(parcial: ContextoBarra): void
{
  const proximo = gravar(parcial);
  window.dispatchEvent(new CustomEvent('orbis-contexto', { detail: proximo }));
}

export function listarProjetos(dados: Dados, atual: string): string[]
{
  return [...new Set([
    'DEV',
    ...(dados.projetos ?? []),
    dados.prefixo || 'DEV',
    ...dados.registros.map((registro) => registro.pasta),
    ...dados.fotos.map((foto) => foto.pasta).filter((pasta): pasta is string => !!pasta),
    ...dados.pessoas.flatMap((pessoa) => pessoa.pastas ?? []),
    atual,
  ])].filter(Boolean);
}
