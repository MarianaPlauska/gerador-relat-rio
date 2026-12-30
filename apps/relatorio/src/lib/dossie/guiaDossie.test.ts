import { describe, expect, it } from 'vitest';
import { filtrarDemandas, iconeConclusao, motivoDecisaoPdf, motivoLimpoCard, textoGuia, tituloLimpoDemanda } from './guiaDossie.ts';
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

  it('tira a anotação crua do título e do motivo do card', () =>
  {
    expect(tituloLimpoDemanda('DEV-045 (Vacinas) COLOCAR PARA FIM DE JANEIRO')).toBe('Vacinas');
    expect(tituloLimpoDemanda('DEV-043** / (Acidente Biológico) - MEIO DE JANEIRO')).toBe('Acidente Biológico');
    expect(motivoLimpoCard('Compromisso DEZ/26')).toBe('Compromisso DEZ/26');
    expect(motivoLimpoCard('COLOCAR PARA FIM DE JANEIRO')).toBeUndefined();
    expect(motivoLimpoCard('Anotação da gestão: mover')).toBeUndefined();
  });

  it('troca a anotação colada por um motivo curto e preserva os motivos normais', () =>
  {
    const limpo = 'Realocado para Meio Jan/27 conforme alinhamento da gestão';
    expect(motivoDecisaoPdf('Anotação da gestão: "Douglas: DEV-045 (Vacinas) COLOCAR PARA FIM DE JANEIRO".', 'Meio Jan/27', false)).toBe(limpo);
    expect(motivoDecisaoPdf('Douglas: DEV-045 (Vacinas) colocar para janeiro', 'Meio Jan/27', false)).toBe(limpo);
    expect(motivoDecisaoPdf('Transferida para Rodrigo Cinelli na mesa de capacidade.', 'Dez/26 (agora)', true)).toBe('Transferida para Rodrigo Cinelli na mesa de capacidade.');
    expect(motivoDecisaoPdf(undefined, 'Virada', false)).toBe('Planejada para Virada');
  });
});
