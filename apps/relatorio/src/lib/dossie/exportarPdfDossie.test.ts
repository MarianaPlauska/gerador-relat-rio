import { describe, expect, it } from 'vitest';
import { gerarNomeArquivoPdfDossie, textoSeguroPdfDossie } from './exportarPdfDossie.ts';

describe('exportarPdfDossie (higiene de texto e nome de arquivo)', () =>
{
  it('elimina travessões, meias-riscas e símbolos fora do conjunto PDF preservando acentos do português', () =>
  {
    const sujo = 'Dossiê DEV/KITU — Dezembro/2026 – ⚑ Votação eletrônica → ≥ 85%';
    const limpo = textoSeguroPdfDossie(sujo);
    expect(limpo).not.toMatch(/[—–→≥≤⚑🚩]/);
    expect(limpo).toContain('Dossiê');
    expect(limpo).toContain('Votação eletrônica');
    expect(limpo).toContain('>= 85%');
  });

  it('gera nome de arquivo .pdf determinístico e limpo', () =>
  {
    const nome = gerarNomeArquivoPdfDossie({
      projeto: 'DEV/KITU',
      versaoAtual: 'v1.2',
      dataReferencia: '2026-12-08',
    });
    expect(nome).toBe('dossie-executivo-dev-kitu-v1.2-2026-12-08.pdf');
  });
});
