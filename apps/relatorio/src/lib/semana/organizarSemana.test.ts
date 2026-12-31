import { describe, expect, it } from 'vitest';
import type { CardSnapshot, Pessoa, Snapshot } from '@supervisao/core';
import type { DadosOrbis } from '../demandas/crudDemandas.ts';
import { aplicarPlano, chanceDeCaber, mensagensDoPlano, organizarSemana, resumirPlano } from './organizarSemana.ts';

// tudo fictício
const SEMANA = '2027-03-01';
const HOJE = '2027-03-01';
const pessoa = (id: string, nome: string, extra: Partial<Pessoa> = {}): Pessoa => ({ id, nome, capacidadeHorasSemana: 40, pastas: ['DEV'], ...extra });
const card = (codigo: string, dono: string, horas: number, prazo?: string, extra: Partial<CardSnapshot> = {}): CardSnapshot => ({
  codigo, titulo: `Tarefa fictícia ${codigo}`, sistema: 'Kitu Sistema', responsaveis: dono ? [dono] : [], ...(dono ? { responsavelEtapaAtual: dono } : {}),
  horasEstimadas: horas, statusCard: 'Novo', origens: ['demandas'], ...(prazo ? { vencimento: prazo } : {}), ...extra,
});

function dadosCom(cards: CardSnapshot[], pessoas = [pessoa('ana', 'Ana Souza'), pessoa('bruno', 'Bruno Lima')], outras: Snapshot[] = []): DadosOrbis
{
  return { fotos: [...outras, { data: HOJE, pasta: 'DEV', totais: {}, cards }], pessoas, prefixo: 'DEV', registros: [], projetos: ['DEV'] } as unknown as DadosOrbis;
}
const planejar = (dados: DadosOrbis, extra = {}) => organizarSemana(dados, { projetos: ['DEV'], semana: SEMANA, hoje: HOJE, ...extra });
const codigos = (lista: { codigo: string }[]) => lista.map((t) => t.codigo);

describe('organizarSemana', () =>
{
  it('enche até o corte de 70% na ordem de crítica, começada e prazo, e manda o resto para a semana com vaga', () =>
  {
    const plano = planejar(dadosCom([
      card('DEV-901', 'ana', 10, '2027-04-30'),
      card('DEV-902', 'ana', 10, '2027-03-04'),
      card('DEV-903', 'ana', 8, '2027-04-10', { statusCard: 'Em andamento' }),
      card('DEV-904', 'ana', 10, '2027-03-05', { prioridadeCard: 'Crítica' }),
    ], [pessoa('ana', 'Ana Souza')]));
    const ana = plano.pessoas[0]!;
    expect(codigos(ana.nesta)).toEqual(['DEV-904', 'DEV-903', 'DEV-902']);
    expect(ana.usadas).toBe(28);
    expect(ana.nesta.map((t) => !!t.agora)).toEqual([true, true, false]);
    expect(ana.depois).toMatchObject([{ codigo: 'DEV-901', semana: '2027-03-08', passaDoPrazo: false }]);
  });

  it('nunca passa de 100% da capacidade, nem com tudo marcado para manter', () =>
  {
    const cards = Array.from({ length: 12 }, (_, i) => card(`DEV-9${10 + i}`, 'ana', 9, '2027-03-05'));
    const plano = planejar(dadosCom(cards, [pessoa('ana', 'Ana Souza')]), { manter: codigos(cards) });
    expect(plano.pessoas[0]!.usadas).toBeLessThanOrEqual(plano.pessoas[0]!.capacidade);
    expect(plano.pessoas[0]!.nesta).toHaveLength(4);
    expect(resumirPlano(plano)).toMatchObject({ cabem: 4, depois: 8 });
  });

  it('o urgente que não cabe passa para quem já trabalha no mesmo sistema e tem vaga', () =>
  {
    const dados = dadosCom([card('DEV-901', 'ana', 25, '2027-03-03'), card('DEV-902', 'ana', 10, '2027-03-04'), card('DEV-903', 'bruno', 5, '2027-03-20')]);
    const plano = planejar(dados);
    const bruno = plano.pessoas.find((p) => p.id === 'bruno')!;
    expect(bruno.nesta).toMatchObject([{ codigo: 'DEV-902', veioDe: { nome: 'Ana Souza' } }, { codigo: 'DEV-903' }]);
    const semTroca = planejar(dados, { permitirTroca: false });
    expect(semTroca.pessoas.find((p) => p.id === 'ana')!.depois).toMatchObject([{ codigo: 'DEV-902', semana: '2027-03-08', passaDoPrazo: true }]);
  });

  it('desconta ausência e os dias que já passaram, e avança só uma parte da tarefa maior que a semana', () =>
  {
    const ana = pessoa('ana', 'Ana Souza', { ausencias: [{ de: '2027-03-05', ate: '2027-03-05' }] });
    const plano = organizarSemana(dadosCom([card('DEV-901', 'ana', 60, '2027-03-31')], [ana]), { projetos: ['DEV'], semana: SEMANA, hoje: '2027-03-03' });
    expect(plano.pessoas[0]).toMatchObject({ capacidade: 16, usadas: 11 });
    expect(plano.pessoas[0]!.nesta).toMatchObject([{ codigo: 'DEV-901', horas: 11, sobra: 49 }]);
    expect(plano.pessoas[0]!.nesta[0]).not.toHaveProperty('chancePct');
  });

  it('o que espera terceiro não ocupa hora e a tarefa sem dono só entra se alguém puder', () =>
  {
    const plano = planejar(dadosCom([card('DEV-901', 'ana', 5, '2027-03-03', { statusCard: 'Aguardando cliente' }), card('DEV-902', '', 5, '2027-03-03', { sistema: 'Sistema que ninguém conhece' })]));
    expect(plano.pessoas.find((p) => p.id === 'ana')).toMatchObject({ usadas: 0, espera: [{ codigo: 'DEV-901' }] });
    expect(codigos(plano.semDono)).toEqual(['DEV-902']);
  });

  it('a chance cai quando a carga sobe', () =>
  {
    expect([10, 28, 40, 60].map((h) => chanceDeCaber(h, 40))).toEqual([99, 74, 50, 24]);
    expect(chanceDeCaber(5, 0)).toBe(1);
  });

  it('calcula a fila pela Lei de Little e a passagem de estado entre duas leituras', () =>
  {
    const antes: CardSnapshot[] = [
      ...Array.from({ length: 10 }, (_, i) => card(`DEV-8${10 + i}`, 'ana', 1, '2027-02-10')),
      ...Array.from({ length: 10 }, (_, i) => card(`DEV-8${30 + i}`, 'ana', 1, '2027-02-25')),
    ];
    const agora = antes.map((c, i) => (i < 4 ? { ...c, statusCard: 'Resolvido', situacao: 'concluido' as const, concluidoEm: '2027-02-26' } : c));
    const { ritmo } = planejar(dadosCom(agora, undefined, [{ data: '2027-02-22', pasta: 'DEV', totais: {}, cards: antes }]));
    expect(ritmo).toMatchObject({ abertas: 16, porSemana: 0.5, semanasParaZerar: 32, transicao: { observacoes: 20, emDiaParaAtraso: 100, atrasadaParaConcluida: 40 } });
  });

  it('aplica, respeita a vaga já tomada na outra semana e desfaz tudo', () =>
  {
    const dados = dadosCom([card('DEV-901', 'ana', 25, '2027-03-03'), card('DEV-902', 'ana', 10, '2027-03-04'), card('DEV-903', 'ana', 20, '2027-04-30'), card('DEV-904', 'bruno', 5)]);
    const antes = JSON.parse(JSON.stringify(dados)) as DadosOrbis;
    const voltar = aplicarPlano(dados, planejar(dados), 'Mariana', '2027-03-01T09:00');
    expect(dados.fotos[0]!.cards.find((c) => c.codigo === 'DEV-902')).toMatchObject({ responsavelEtapaAtual: 'bruno', responsaveis: ['bruno'] });
    expect(dados.governancaSemanal?.['2027-03-08']?.prazoAssumido).toEqual({ 'DEV-903': '2027-03-12' });

    dados.fotos[0]!.cards.push(card('DEV-905', 'ana', 20, '2027-04-29'));
    expect(planejar(dados).pessoas.find((p) => p.id === 'ana')!.depois).toMatchObject([{ codigo: 'DEV-905', semana: '2027-03-15' }]);
    dados.fotos[0]!.cards.pop();

    voltar(dados);
    expect(dados.fotos).toEqual(antes.fotos);
    expect(codigos(planejar(dados).pessoas.flatMap((p) => p.depois))).toEqual(['DEV-903']);
  });

  it('escreve a mensagem de cada pessoa com o atraso e sem travessão', () =>
  {
    const plano = planejar(dadosCom([card('DEV-901', 'ana', 6, '2027-02-20'), card('DEV-902', 'bruno', 5, '2027-03-04')]));
    const mensagens = mensagensDoPlano(plano, 'bruno');
    expect(mensagens.map((m) => [m.canal, m.chave])).toEqual([['teams', 'ana'], ['email', 'gestor']]);
    expect(mensagens[0]!.texto).toContain('Comece por:\n- DEV-901 Tarefa fictícia DEV-901 (venceu em 20/02, 6h)');
    expect(mensagens[0]!.texto).toContain('Uma tarefa já passou do prazo.');
    expect(mensagens[1]!.texto).toContain('- DEV-901 com Ana, venceu em 20/02');
    expect(mensagens.map((m) => m.texto).join()).not.toMatch(/[—–]/);
  });
});
