import { describe, expect, it } from 'vitest';
import { interpretarComandosSemana, type CardComando, type PessoaComando } from './interpretadorSemana.ts';

const pessoas: PessoaComando[] = [
  { id: 'rodrigo', nome: 'Rodrigo Cinelli' },
  { id: 'douglas', nome: 'Douglas Cerqueira' },
  { id: 'mariana', nome: 'Mariana Coutinho' },
];

const cards: CardComando[] = [
  { codigo: 'DEV-397', titulo: 'Fila de faturamento', responsavel: 'Rodrigo Cinelli', prioridade: 'Normal' },
  { codigo: 'DEV-12', titulo: 'Ajuste de cartão CNPJ do cliente', responsavel: 'Mariana Coutinho', prioridade: 'Normal' },
  { codigo: 'DEV-343', titulo: 'Relatório de exames', responsavel: 'Douglas Cerqueira', prioridade: 'Baixa' },
];

describe('interpretadorSemana', () =>
{
  it('encontra o card pelo código DEV-XXX e a pessoa de destino', () =>
  {
    const [proposta] = interpretarComandosSemana('passar DEV-397 para Douglas', cards, pessoas);
    expect(proposta?.acao).toBe('passar_para');
    expect(proposta?.codigo).toBe('DEV-397');
    expect(proposta?.via).toBe('codigo');
    expect(proposta?.confianca).toBe(1);
    expect(proposta?.pessoa).toBe('Douglas Cerqueira');
    expect(proposta?.antes).toBe('Rodrigo Cinelli');
    expect(proposta?.depois).toBe('Douglas Cerqueira');
  });

  it('encontra o card pela descrição parecida quando não há código', () =>
  {
    const [proposta] = interpretarComandosSemana('adiar cartao cnpj', cards, pessoas);
    expect(proposta?.acao).toBe('proxima_semana');
    expect(proposta?.codigo).toBe('DEV-12');
    expect(proposta?.via).toBe('descricao');
    expect(proposta?.confianca).toBeGreaterThan(0.2);
    expect(proposta?.titulo).toMatch(/CNPJ/);
    expect(proposta?.depois).toBe('próxima semana');
  });

  it('marca crítica pelo código e tira da semana pelo nome parecido', () =>
  {
    const propostas = interpretarComandosSemana('marcar DEV-343 como critica\ntirar faturamento da semana', cards, pessoas);
    expect(propostas[0]).toMatchObject({ acao: 'marcar_critica', codigo: 'DEV-343', via: 'codigo', depois: 'Crítica' });
    expect(propostas[1]).toMatchObject({ acao: 'proxima_semana', codigo: 'DEV-397' });
  });

  it('casa o código e o vetor da descrição e classifica a intenção', () =>
  {
    const porCodigo = interpretarComandosSemana('concluir DEV-397', cards, pessoas)[0];
    expect(porCodigo).toMatchObject({ via: 'codigo', codigo: 'DEV-397', intencao: 'concluir' });
    const porVetor = interpretarComandosSemana('adiar cartao cnpj para fevereiro', cards, pessoas)[0];
    expect(porVetor).toMatchObject({ via: 'descricao', codigo: 'DEV-12', intencao: 'adiar_mes' });
    expect(porVetor?.confianca).toBeGreaterThan(0.2);
    const metrica = interpretarComandosSemana('reserva suporte 20', cards, pessoas)[0];
    expect(metrica?.intencao).toBe('recalcular_metrica');
    expect(metrica?.impacto).toMatch(/dias úteis/);
  });
});
