import { agoraLocal } from '@supervisao/core';
import type { DadosOrbis } from './crudDemandas.ts';
import { pendentesDaEntrada } from './entrada.ts';

// quantos pedidos esperam decisão, para o menu e a tela inicial
export const entradaResumo = $state({ total: 0 });

export function contarEntrada(dados: DadosOrbis): void
{
  entradaResumo.total = pendentesDaEntrada(dados, agoraLocal().slice(0, 10)).length;
}
