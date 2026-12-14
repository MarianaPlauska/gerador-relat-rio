import { describe, expect, it } from 'vitest';
import { filtrarDemandas, iconeConclusao, textoGuia } from './guiaDossie.ts';
import type { ItemDossie } from './typesDossie.ts';

const item = (parcial: Partial<ItemDossie>): ItemDossie => ({
  codigo: 'DEV-411',
  numeroUnico: 411,
  titulo: 'Gestão',
  modulo: 'Cadastros',
  onda: 'dezembro',
  prioridadeOriginal: 'Normal',
  statusOriginal: 'Em andamento',
  responsavel: 'Mariana Coutinho',
  ...parcial,
});

describe('guia do dossiê', () =>
{
  it('marca o card concluído com o ícone de reabrir', () =>
  {
    expect(iconeConclusao(false)).toBe('check');
    expect(iconeConclusao(true)).toBe('undo');
  });

  it('filtra por código e por palavra do título', () =>
  {
    const itens = [item({}), item({ codigo: 'DEV-045', numeroUnico: 45, titulo: 'Vacina com dashboard' })];
    expect(filtrarDemandas(itens, 'DEV-045').map((entrada) => entrada.codigo)).toEqual(['DEV-045']);
    expect(filtrarDemandas(itens, 'vacina').map((entrada) => entrada.codigo)).toEqual(['DEV-045']);
    expect(filtrarDemandas(itens, '').length).toBe(2);
    expect(textoGuia('', 2)).toMatch(/equilibre o plano/);
    expect(textoGuia('xyz', 0)).toMatch(/Nenhuma demanda/);
    expect(textoGuia('vacina', 1)).toMatch(/1 demanda/);
    expect(textoGuia('vacina', 1)).not.toMatch(/[—–]/);
  });
});
