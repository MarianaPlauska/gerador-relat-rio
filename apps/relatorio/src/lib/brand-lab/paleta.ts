// Razões medidas a partir destes OKLCH (conversão OKLab → sRGB, luminância WCAG).
// Nível: AAA quando ≥ 7, AA quando ≥ 4,5. Todos os pares abaixo passam AA; o texto corrido passa AAA.

export type TerritorioId = 'efemeride' | 'avionica' | 'radar';
export type Modo = 'claro' | 'escuro';

export interface ParContraste
{
  nome: string;
  oklch: string;
  contra: string;
  razao: string;
  nivel: 'AA' | 'AAA';
}

export const linhas = [
  { codigo: 'DEV-343', sinal: 'Crítica', prazo: '—' },
  { codigo: 'DEV-345', sinal: 'Alta', prazo: '—' },
  { codigo: 'DEV-040', sinal: 'Prazo', prazo: '30/11' },
] as const;

export const carga = { feito: '18,5', total: '40', fracao: 18.5 / 40 };

const claro = {
  efemeride: [
    { nome: 'Tinta', oklch: 'oklch(0.210 0.020 245)', contra: 'marfim', razao: '16,23 : 1', nivel: 'AAA' },
    { nome: 'Verdigris', oklch: 'oklch(0.460 0.080 178)', contra: 'marfim', razao: '6,26 : 1', nivel: 'AA' },
    { nome: 'Tinta sobre papel', oklch: 'oklch(0.210 0.020 245)', contra: 'papel', razao: '17,30 : 1', nivel: 'AAA' },
    { nome: 'Claro sobre acento', oklch: 'oklch(0.985 0.005 105)', contra: 'verdigris', razao: '6,54 : 1', nivel: 'AA' },
  ],
  avionica: [
    { nome: 'Grafite', oklch: 'oklch(0.200 0.008 240)', contra: 'alumínio', razao: '15,87 : 1', nivel: 'AAA' },
    { nome: 'Cobalto', oklch: 'oklch(0.460 0.145 258)', contra: 'alumínio', razao: '6,36 : 1', nivel: 'AA' },
    { nome: 'Grafite sobre face', oklch: 'oklch(0.200 0.008 240)', contra: 'face', razao: '17,83 : 1', nivel: 'AAA' },
    { nome: 'Claro sobre acento', oklch: 'oklch(0.985 0.002 240)', contra: 'cobalto', razao: '6,94 : 1', nivel: 'AA' },
  ],
  radar: [
    { nome: 'Tinta fria', oklch: 'oklch(0.200 0.018 220)', contra: 'névoa', razao: '16,10 : 1', nivel: 'AAA' },
    { nome: 'Meridiano', oklch: 'oklch(0.460 0.095 152)', contra: 'névoa', razao: '6,07 : 1', nivel: 'AA' },
    { nome: 'Tinta sobre carta', oklch: 'oklch(0.200 0.018 220)', contra: 'carta', razao: '17,80 : 1', nivel: 'AAA' },
    { nome: 'Claro sobre acento', oklch: 'oklch(0.985 0.004 150)', contra: 'meridiano', razao: '6,53 : 1', nivel: 'AA' },
  ],
} as const satisfies Record<TerritorioId, readonly ParContraste[]>;

const escuro = {
  efemeride: [
    { nome: 'Marfim', oklch: 'oklch(0.920 0.008 105)', contra: 'ardósia', razao: '15,10 : 1', nivel: 'AAA' },
    { nome: 'Verdigris', oklch: 'oklch(0.740 0.110 176)', contra: 'ardósia', razao: '8,71 : 1', nivel: 'AAA' },
    { nome: 'Marfim sobre folha', oklch: 'oklch(0.920 0.008 105)', contra: 'folha', razao: '13,99 : 1', nivel: 'AAA' },
    { nome: 'Escuro sobre acento', oklch: 'oklch(0.160 0.020 178)', contra: 'verdigris', razao: '8,81 : 1', nivel: 'AAA' },
  ],
  avionica: [
    { nome: 'Face', oklch: 'oklch(0.930 0.004 240)', contra: 'grafite', razao: '15,80 : 1', nivel: 'AAA' },
    { nome: 'Cobalto', oklch: 'oklch(0.720 0.130 252)', contra: 'grafite', razao: '7,84 : 1', nivel: 'AAA' },
    { nome: 'Face sobre painel', oklch: 'oklch(0.930 0.004 240)', contra: 'painel', razao: '14,42 : 1', nivel: 'AAA' },
    { nome: 'Escuro sobre acento', oklch: 'oklch(0.150 0.020 258)', contra: 'cobalto', razao: '7,95 : 1', nivel: 'AAA' },
  ],
  radar: [
    { nome: 'Espuma', oklch: 'oklch(0.920 0.010 180)', contra: 'meia-noite', razao: '15,13 : 1', nivel: 'AAA' },
    { nome: 'Meridiano', oklch: 'oklch(0.760 0.125 150)', contra: 'meia-noite', razao: '9,34 : 1', nivel: 'AAA' },
    { nome: 'Espuma sobre carta', oklch: 'oklch(0.920 0.010 180)', contra: 'carta', razao: '13,68 : 1', nivel: 'AAA' },
    { nome: 'Escuro sobre acento', oklch: 'oklch(0.150 0.025 152)', contra: 'meridiano', razao: '9,59 : 1', nivel: 'AAA' },
  ],
} as const satisfies Record<TerritorioId, readonly ParContraste[]>;

export const contraste = { claro, escuro };
