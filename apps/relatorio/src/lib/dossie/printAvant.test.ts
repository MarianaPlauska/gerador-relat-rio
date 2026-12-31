import { describe, expect, it } from 'vitest';
import { origemHorasDoCard } from './parserAvantExpandido.ts';
import { horasPrevistasNoTexto, lerPrintsDoAvant, mutacoesDoPrint } from './printAvant.ts';
import { PARAMETROS_SIMULACAO_PADRAO, type DossieVivo, type ItemDossie } from './typesDossie.ts';

// textos fictícios no formato que o OCR entrega para as telas do AVANT
const item = (codigo: string, titulo: string, extra: Partial<ItemDossie> = {}): ItemDossie => ({
  codigo, numeroUnico: Number(codigo.slice(4)), titulo, modulo: 'Kitu Sistema', onda: 'janeiro', prioridadeOriginal: 'Prioridade 1',
  statusOriginal: 'Novo', responsavel: 'Ana Teste', vencimento: '2027-01-05', horasNominais: 6, origemHoras: 'estimada', ...extra,
});

const itens = [
  item('DEV-901', 'Trocar a cor da tela de exemplo'),
  item('DEV-902', 'Exportar a planilha de exemplo com filtro por mês'),
  item('DEV-048', 'Montar o painel de exemplo com gráficos por setor'),
];

const dossie = {
  id: 'x', titulo: 'x', periodo: 'jan', projeto: 'DEV', dataReferencia: '2026-12-30', versaoAtual: 'v0.1',
  parametros: { ...PARAMETROS_SIMULACAO_PADRAO, periodoFim: '2027-03-31' }, narrativaExecutiva: { abertura: '' },
  equipe: [{ id: 'a', nome: 'Ana Teste', horasSemanais: 40 }, { id: 'b', nome: 'Bruno Exemplo', horasSemanais: 40 }],
  itens: Object.fromEntries(itens.map((i) => [i.codigo, i])), ordemCodigos: itens.map((i) => i.codigo), criadoEm: '', updatedAt: '', updatedBy: '',
} as DossieVivo;

const lista = (...linhas: string[]) => ['ID SOLICITANTE TIPO DESCRIÇÃO RESPONSÁVEL TEMPO STATUS', ...linhas].join('\n');
const resumo = (textos: string[]) => lerPrintsDoAvant(textos, dossie).mudancas.map((m) => `${m.codigo} ${m.rotulo}: ${m.antes} > ${m.depois}${m.marcada ? '' : ' (desmarcada)'}`);

describe('prints do AVANT no dossiê', () =>
{
  it('lê prazo, responsável e situação da lista e não usa o Tempo como hora de trabalho', () =>
  {
    const lido = lerPrintsDoAvant([lista(
      'DEV-901 — Kitu Sistema Trocar a cor da tela de exemplo Bruno Exemplo 14,4 d • Em andamento', '12/01/27',
      'DEV-902 — Kitu Sistema Exportar a planilha de exemplo com filtro por mês Ana Teste 46,4 h • Resolvido', '05/01/27',
    )], dossie);
    expect(lido.mudancas.map((m) => [m.codigo, m.rotulo, m.depois])).toEqual([
      ['DEV-901', 'Prazo', '12/01/2027'],
      ['DEV-901', 'Responsável', 'Bruno Exemplo'],
      ['DEV-901', 'Situação', 'Em andamento'],
      ['DEV-902', 'Situação', 'Concluída'],
    ]);
    expect(lido.soTempoCorrido).toBe(true);
    expect(mutacoesDoPrint(lido.mudancas)).toHaveLength(2);
    expect(mutacoesDoPrint(lido.mudancas)[0]!.mudancas).toMatchObject({ vencimento: '2027-01-12', responsavel: 'Bruno Exemplo', statusOriginal: 'Em andamento' });
    expect(mutacoesDoPrint(lido.mudancas).some((m) => m.mudancas.horasNominais !== undefined)).toBe(false);
  });

  it('a aba Painel inteira traz prazo, etapas e horas pelo nível, sem confundir nível com prioridade', () =>
  {
    const painel = [
      'Quem está cuidando de quê', 'Card\tDemanda\tNível · criticidade\tEtapa atual · quem\tEtapas\tPrevisão\tRitmo',
      'DEV-901', '\tKitu Sistema', 'Trocar a cor da tela de exemplo\t3\tImplementação', 'Ana Teste · rodando há 5,1 d\t2/8\t14/01/27\tno ritmo',
      'Fila — demandas a iniciar', 'Card\tDemanda\tNível · criticidade\tEtapa atual · quem\tEtapas\tPrevisão\tRitmo',
      'DEV-917', '\tSuporte Kitu', 'Corrigir o relatório fictício de vacinas\tSugestão\tCompreensão do problema', 'Bruno Exemplo · aguardando Start\t0/7\t21/01/27\tno ritmo',
      'Ocioso entre etapas, por pessoa', 'Ana Teste\t3,2 d',
    ].join('\n');
    const { mudancas } = lerPrintsDoAvant([painel], dossie);
    expect(mudancas.filter((m) => m.codigo === 'DEV-901').map((m) => [m.rotulo, m.depois])).toEqual([
      ['Prazo', '14/01/2027'],
      ['Horas', '5,5h (nível de dificuldade, 2 de 8 etapas feitas)'],
    ]);
    const nova = mudancas.find((m) => m.codigo === 'DEV-917')?.nova;
    expect(nova).toMatchObject({ titulo: 'Corrigir o relatório fictício de vacinas', vencimento: '2027-01-21', responsavel: 'Bruno Exemplo', prioridadeOriginal: 'Prioridade 1' });
  });

  it('prazo que recua entra desmarcado para conferência', () =>
  {
    expect(resumo([lista('DEV-901 — Kitu Sistema Trocar a cor da tela de exemplo Ana Teste 0 min • Novo', '02/01/27')]))
      .toEqual(['DEV-901 Prazo: 05/01/2027 > 02/01/2027 (desmarcada)']);
  });

  it('código lido errado volta para a tarefa pelo título; código desconhecido vira tarefa nova', () =>
  {
    const lido = lerPrintsDoAvant([lista(
      'DEV-748 — Kitu Sistema Montar o painel de exemplo com gráficos por setor Ana Teste 2 d • Novo', '19/01/27',
      'DEV-915 — Kitu Sistema Criar o cadastro fictício de fornecedores Bruno Exemplo 0 min • Novo', '20/01/27',
      'DEV-916 — — Kitu Sistema Kitu Sistema Listar os contratos fictícios vencidos Bruno Exemplo 0 min • Novo', '21/01/27',
    )], dossie);
    expect(lido.mudancas[2]!.nova!.titulo).toBe('Listar os contratos fictícios vencidos');
    expect(lido.mudancas[0]).toMatchObject({ codigo: 'DEV-048', rotulo: 'Prazo', aviso: 'Código lido como DEV-748', marcada: false });
    expect(lido.mudancas[1]).toMatchObject({ codigo: 'DEV-915', rotulo: 'Tarefa nova', depois: 'Bruno Exemplo, 20/01/2027' });
    expect(lido.mudancas[1]!.nova).toMatchObject({ vencimento: '2027-01-20', origemHoras: 'estimada' });
  });

  const etapas = ['Etapas 1 de 4 concluídas · ocioso entre etapas: 0 min úteis (0%)', '# ETAPA RESPONSÁVEL TEMPO',
    '1 • feita · 0,5 d', 'Levantamento Ana Teste v', '2 • rodando há 15,8 h Concluir Subtarefa', 'Implementação Bruno Exemplo v', 'desde 16/12/2026 16:25',
    '3 não iniciada', 'Validação Ana Teste v', '4 não iniciada Concluir card', 'Concluir Ana Teste v'];

  it('etapas feitas diminuem as horas que faltam, sem trocar o dono da tarefa', () =>
  {
    const lido = lerPrintsDoAvant([['DEV-901 DEV x', ...etapas].join('\n')], dossie);
    expect(lido.mudancas.map((m) => [m.rotulo, m.antes, m.depois])).toEqual([['Horas', '6h', '4,5h (1 de 4 etapas feitas)']]);
    expect(lido.mudancas[0]!.mudancas).toMatchObject({ progressoEtapas: '1/4', horasNominais: 4.5, origemHoras: 'estimada' });
  });

  it('hora digitada no dossiê não é trocada pela conta das etapas', () =>
  {
    const comHoras = { ...dossie, itens: { ...dossie.itens, 'DEV-901': item('DEV-901', 'Trocar a cor da tela de exemplo', { origemHoras: 'informada', horasNominais: 20 }) } };
    const lido = lerPrintsDoAvant([['DEV-901 DEV x', ...etapas].join('\n')], comHoras);
    expect(lido.mudancas.map((m) => m.rotulo)).toEqual(['Etapas']);
    expect(lido.mudancas[0]!.mudancas.horasNominais).toBeUndefined();
  });

  it('print sem código e sem tarefa parecida é avisado', () =>
  {
    const vazio = { ...dossie, itens: {}, ordemCodigos: [] };
    expect(lerPrintsDoAvant([etapas.join('\n')], vazio)).toMatchObject({ mudancas: [], semCodigo: 1 });
    expect(lerPrintsDoAvant(['texto qualquer sem tarefa'], dossie)).toMatchObject({ mudancas: [], semCodigo: 1 });
  });

  it('campo próprio de horas previstas vira hora informada', () =>
  {
    const lido = lerPrintsDoAvant([['DEV-901 DEV x', 'HORAS PREVISTAS', '12 h', 'O QUE FOI PEDIDO Editar', 'Trocar a cor da tela de exemplo'].join('\n')], dossie);
    expect(lido.mudancas.map((m) => [m.rotulo, m.depois])).toEqual([['Horas', '12h, do AVANT']]);
    expect(lido.mudancas[0]!.mudancas).toMatchObject({ horasNominais: 12, origemHoras: 'informada' });
    expect(lido.soTempoCorrido).toBe(false);
  });

  it('nível de dificuldade ajusta a estimativa', () =>
  {
    const lido = lerPrintsDoAvant([['DEV-901 DEV x', 'NÍVEL DE DIFICULDADE', '3 · 6 a 10 dias úteis', 'O QUE FOI PEDIDO Editar', 'Trocar a cor da tela de exemplo'].join('\n')], dossie);
    expect(lido.mudancas).toHaveLength(1);
    expect(lido.mudancas[0]).toMatchObject({ rotulo: 'Horas', depois: '7,5h (nível de dificuldade)', mudancas: { origemHoras: 'estimada' } });
  });
});

describe('horas do AVANT', () =>
{
  it('aceita só campo de previsão, nunca a coluna Tempo nem o tempo rodando', () =>
  {
    expect(horasPrevistasNoTexto('Tempo estimado: 2 d')).toBe(16);
    expect(horasPrevistasNoTexto('Estimativa 7,5 h')).toBe(7.5);
    expect(horasPrevistasNoTexto('PRIORIDADE HORAS PREVISTAS\nAlta 6 h')).toBe(6);
    expect(horasPrevistasNoTexto('TEMPO\nrodando há 15,8 h')).toBeUndefined();
    expect(horasPrevistasNoTexto('Estimativa 12/01/2027')).toBeUndefined();
    expect(horasPrevistasNoTexto('Mostrar a estimativa de 3 dias na tela')).toBeUndefined();
  });

  it('hora calculada no Diário chega ao dossiê como estimativa', () =>
  {
    const card = { codigo: 'DEV-1', responsaveis: [], origens: [] };
    expect(origemHorasDoCard({ ...card, origemHoras: 'regra' })).toBe('estimada');
    expect(origemHorasDoCard({ ...card, origemHoras: 'historico' })).toBe('estimada');
    expect(origemHorasDoCard({ ...card, origemHoras: 'manual' })).toBe('informada');
  });
});
