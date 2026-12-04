import assert from 'node:assert/strict';
import { test } from 'node:test';
import { auditarAvant } from './avantCsvAuditor.ts';
import { probabilidadeAcima } from './beta.ts';
import { gerarEntregaveis } from './geradorEntregaveis.ts';
import { lerGit } from './gitMarkdownParser.ts';
import { diagnosticar } from './motorProbabilistico.ts';
import type { AuditoriaSalva, Calibragem } from './tipos.ts';

const markdown = `## Ana Lima
- PR #120 mergeado | branch: fix-login | revisões: 0 | arquivos: src/auth.ts
  descrição: ajuste rápido no login
- merge direto DEV-1 DEV-2 | branch: ajustes | arquivos: src/auth.ts, src/fila.ts

## Bruno
- PR #121 mergeado | branch: auth | revisões: 1 | arquivos: src/auth.ts
  descrição: revisão do login
`;

test('git conta PR, merge direto, retrabalho e governança', () =>
{
  const git = lerGit(markdown, 'Ana Lima');
  assert.equal(git.prsMergeados, 1);
  assert.equal(git.mergesDiretos, 1);
  assert.equal(git.retrabalhoProprio, 2);
  assert.equal(git.retrabalhoCruzado, 1);
  assert.equal(git.semDescricao, 1);
  assert.equal(git.semRevisaoHumana, 1);
  assert.equal(git.branchGenerica, 1);
  assert.equal(git.assuntoMisturado, 1);
});

test('avant mede cauda, solução vazia e idade, sem percentil zerado', () =>
{
  const csv = `ID,Time,Abertura,Tipo,Descricao,Status,Prioridade,Responsavel,Conclusao,Horas,Solucao
DEV-1,DEV,01/11/2026,Kitu,Entregar em 10/11/2026,Resolvido,Crítica,Ana Lima,10/11/2026,2,
DEV-2,DEV,01/11/2026,Kitu,Sem data no texto,Resolvido,Alta,Ana Lima,12/11/2026,10,feita
DEV-3,DEV,01/10/2026,Kitu,Ainda aberta,Em andamento,Normal,Ana Lima,,,
DEV-4,DEV,01/11/2026,Kitu,De outro,Resolvido,Baixa,Bruno Costa,02/11/2026,3,ok
`;
  const leitura = auditarAvant(csv, 'Ana Lima', '2026-11', '2026-11-20');
  assert.equal(leitura.fechados, 2);
  assert.equal(leitura.horas.n, 2);
  assert.equal(leitura.horas.mediana, 6);
  assert.equal(leitura.horas.ate4h, 1);
  assert.equal(leitura.horas.acima48h, 0);
  assert.equal(leitura.criticas, 1);
  assert.equal(leitura.altas, 1);
  assert.equal(leitura.fechadosSemSolucao, 1);
  assert.equal(leitura.abertos.length, 1);
  assert.equal(leitura.abertos[0]?.faixa, 'mais15');
  assert.equal(leitura.entregasComData, 1);
  assert.equal(leitura.entregasNoPrazo, 1);
  const cauda = auditarAvant(`ID,Responsavel,Status,Conclusao,Horas
A,Ana,Resolvido,01/11/2026,1
B,Ana,Resolvido,02/11/2026,2
C,Ana,Resolvido,03/11/2026,10
D,Ana,Resolvido,04/11/2026,100
`, 'Ana', '2026-11', '2026-11-20');
  assert.deepEqual(
    [cauda.horas.n, cauda.horas.mediana, cauda.horas.p85, cauda.horas.p95, cauda.horas.iqr, cauda.horas.ate4h, cauda.horas.acima48h],
    [4, 6, 59.5, 86.5, 30.8, 2, 1],
  );
  const semHora = auditarAvant('ID,Responsavel,Conclusao,Horas\nDEV-9,Ana Lima,02/11/2026,\n', 'Ana Lima', '2026-11', '2026-11-20');
  assert.equal(semHora.horas.n, 0);
  assert.equal(semHora.horas.mediana, undefined);
  assert.equal(semHora.fechadosSemSolucao, undefined);
});

test('beta uniforme acima de 85% é 15%', () =>
{
  assert.equal(probabilidadeAcima(0.85, 1, 1), 0.15);
  const alta = probabilidadeAcima(0.85, 96, 6);
  assert.ok(alta !== undefined && alta > 0.9);
});

test('motor desconta retrabalho, normaliza causas e tira card de decisão', () =>
{
  const csv = `ID,Abertura,Descricao,Status,Prioridade,Responsavel,Conclusao,Horas,Solucao
DEV-1,01/11/2026,Entregar em 01/11/2026,Resolvido,Crítica,Ana,20/11/2026,80,feita
DEV-3,01/10/2026,Parada,Em andamento,Normal,Ana,,,
`;
  const avant = auditarAvant(csv, 'Ana', '2026-11', '2026-11-30', { semReabrirPct: 80, prazoPct: 50 });
  const git = lerGit(markdown, 'Ana Lima');
  const anterior = {
    entregasNoPrazo: 8,
    entregasComData: 10,
    medianaHoras: 4,
    abertos: 3,
  } as AuditoriaSalva;
  const diagnostico = diagnosticar({
    mes: '2026-11',
    avant,
    git,
    capacidadeHorasSemana: 40,
    painel: { semReabrirPct: 80 },
    anterior,
    cardsDecisaoGestao: ['DEV-3'],
  });
  assert.equal(diagnostico.abertosPenalizados, 0);
  assert.equal(diagnostico.qualidadeAparente, 80);
  assert.equal(diagnostico.qualidadeReal, 0);
  assert.ok(diagnostico.causas);
  const soma = Object.values(diagnostico.causas).reduce((total, valor) => total + (valor ?? 0), 0);
  assert.ok(Math.abs(soma - 1) < 0.01);
  assert.equal(typeof diagnostico.probabilidadeMeta, 'number');
  assert.equal(diagnostico.tendencia?.medianaHoras, 76);
  assert.equal(diagnostico.tendencia?.backlog, -3);
});

test('sem data e sem prior a probabilidade fica ausente', () =>
{
  const avant = auditarAvant('ID,Responsavel,Status\nDEV-1,Ana,Em andamento\n', 'Ana', '2026-11', '2026-11-20');
  const diagnostico = diagnosticar({
    mes: '2026-11',
    avant,
    git: lerGit('', 'Ana'),
    capacidadeHorasSemana: 0,
    cardsDecisaoGestao: [],
  });
  assert.equal(diagnostico.probabilidadeMeta, undefined);
  assert.equal(diagnostico.causas, undefined);
  assert.equal(diagnostico.qualidadeReal, undefined);
});

test('entregável não sugere regra sem evidência e não usa 100%', () =>
{
  const avant = auditarAvant('', 'Ana', '2026-11', '2026-11-20');
  const diagnostico = diagnosticar({
    mes: '2026-11',
    avant,
    git: lerGit('', 'Ana'),
    capacidadeHorasSemana: 0,
    cardsDecisaoGestao: [],
  });
  const calibragem: Calibragem = { contexto: '', cardsDecisaoGestao: [], tempoDeCasa: '', pontosFortes: 'Entrega com clareza.' };
  const texto = gerarEntregaveis('Ana', '2026-11', diagnostico, calibragem);
  assert.match(texto.plano, /Sem evidência/);
  assert.match(texto.roteiro, /Entrega com clareza/);
  assert.equal(texto.feedback.includes('100%'), false);
});
