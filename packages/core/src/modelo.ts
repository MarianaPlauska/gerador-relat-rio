import { nomesTotais } from './leitor/totais';
import type { PlanoPessoa, PlanoSemana, TotaisPainel } from './tipos';

export const nomesSecoes = {
  resumo: 'Resumo executivo',
  extrato: 'Extrato da semana',
  extratoSegunda: 'Plano semanal da equipe',
  fechamentoSexta: 'Fechamento semanal',
  diretoria: 'Acompanhamento para a diretoria',
  prazos: 'Prazos das tarefas',
  tarefas: 'Tarefas por pessoa',
  apresentacao: 'Apresentação e metodologia',
  comparativo: 'Indicadores do painel',
  ondas: 'Projetos por onda',
  fluxo: 'Fluxo e previsão',
  estatistica: 'Análise estatística',
  execucao: 'Execução do plano',
  time: 'Desempenho por pessoa',
  analise: 'Constatações',
  frentes: 'Frentes de trabalho e dores',
  atencao: 'Pontos de atenção',
  riscos: 'Riscos e plano B',
  compromissos: 'Compromissos com a gestão',
  notas: 'Conclusões e encaminhamentos',
  plano: 'Anexo: plano detalhado',
  movimento: 'Anexo: movimento dos cards',
  glossario: 'Anexo: glossário',
} as const;
export type SecaoPadrao = keyof typeof nomesSecoes;

// o que cada seção mostra, para o pedido de modelo e para a tela
export const descricoesSecoes: Record<SecaoPadrao, string> = {
  resumo: 'semáforo, resumo escrito, quadro-resumo dos indicadores-chave e principais constatações',
  extrato: 'extrato da reunião de segunda: metas do mês, quem fica com o quê com estimado x realizado e etapas, riscos de prazo e avisos de 48 h, backlog, entradas e saídas, e o que cada pessoa vai fazer e por quê',
  extratoSegunda: 'plano de segunda: demandas da semana, carga contra a capacidade, quem fica com o quê, riscos com 48 h de antecedência e saldo do backlog',
  fechamentoSexta: 'fechamento de sexta: entregas no prazo contra a meta do mês, qualidade, saúde do backlog e estimado contra realizado',
  diretoria: 'relatório para a diretoria: capa, resumo da supervisão, listagem da semana, relações e atrasos entre semanas, telemetria e encaminhamentos',
  prazos: 'o que já passou do prazo, o que vence neste período e o que vence depois, pela previsão de resolução lida nos prints',
  tarefas: 'as tarefas de cada pessoa na ordem escolhida no painel, com etapas, prazo e situação',
  apresentacao: 'objetivo, fontes de dados e metodologia',
  comparativo: 'tabela de todos os indicadores do painel (anterior x atual), operação do time (etapas, ocioso, tempo limpo), gráficos de evolução e distribuição do ritmo',
  ondas: 'resumo por onda do cronograma (prioridade 1, 2...): janela, itens, concluídos e próximo vencimento',
  fluxo: 'projeção da meta de prazo no fim do mês, tempo de entrega por prioridade (p50 e p85), cards parados além do normal e etapas onde as demandas se acumulam',
  estatistica: 'média, mediana, desvio-padrão, mínimo, máximo e tendência de cada indicador, com leitura dos resultados',
  execucao: 'itens do plano por situação, prazo das entregas, capacidade, Pareto das causas e itens não concluídos',
  time: 'resultado por pessoa, gráfico do plano por pessoa, ritmo das demandas por responsável e dificuldades',
  analise: 'constatações automáticas separadas em atenção, positivas e outras',
  frentes: 'matriz de frentes de trabalho por pessoa e dores atacadas',
  atencao: 'alertas do plano e demandas em risco, atrasadas ou com previsão vencida',
  riscos: 'registro de riscos com plano B e decisão necessária',
  compromissos: 'compromissos assumidos com a gestão e se foram cumpridos',
  notas: 'destaques, decisões pedidas, próximos passos e quadro de aprovação',
  plano: 'anexo com o plano completo de cada pessoa',
  movimento: 'anexo com os cards que mudaram de etapa, ritmo ou previsão',
  glossario: 'anexo com o dicionário do painel e os termos do relatório',
};

export type Bloco =
  | { tipo: 'secao'; secao: SecaoPadrao }
  | { tipo: 'texto'; titulo: string; texto: string }
  | { tipo: 'grafico'; indicador: keyof TotaisPainel; titulo?: string | undefined; comMeta?: boolean | undefined }
  | { tipo: 'tabela'; indicadores: (keyof TotaisPainel)[]; titulo?: string | undefined }
  | { tipo: 'quebra' }
  // lista de checagem: progresso por fase, pendências, o que andou no período e o diário; sem listaId, todas as listas
  | { tipo: 'lista'; listaId?: string | undefined; titulo?: string | undefined; comDiario?: boolean | undefined }
  // fluxograma desenhado na tela Fluxos; sem fluxoId, todos
  | { tipo: 'fluxograma'; fluxoId?: string | undefined; titulo?: string | undefined }
  // 1:1: plano, entregas, carga, cards em execução, dificuldade e alertas de uma pessoa; sem pessoaId, uma página por pessoa
  | { tipo: 'pessoa'; pessoaId?: string | undefined; titulo?: string | undefined }
  // diário do painel: registros salvos (prints, comentários e texto unido); sem filtros, os do período do relatório
  | { tipo: 'anotacao'; pasta?: string | undefined; data?: string | undefined; registroIds?: string[] | undefined; titulo?: string | undefined; comImagens?: boolean | undefined };

export interface Modelo
{
  id: string;
  nome: string;
  descricao: string;
  // título grande da capa
  titulo: string;
  // vai no número do relatório: RS-DEV-2026-S46
  sigla: string;
  periodo: 'semana' | 'livre';
  capa: 'completa' | 'curta';
  sumario: boolean;
  blocos: Bloco[];
}

const secoes = (...lista: SecaoPadrao[]): Bloco[] => lista.map((secao) => ({ tipo: 'secao', secao }));

export const modelosProntos: Modelo[] = [
  {
    id: 'diretoria',
    nome: 'Diretoria',
    descricao: 'Acompanhamento semanal para a diretoria: capa, resumo da supervisão, o que cada pessoa faz, relações e atrasos entre semanas, telemetria e encaminhamentos.',
    titulo: 'Acompanhamento Semanal de Desenvolvimento',
    sigla: 'AD',
    periodo: 'semana',
    capa: 'completa',
    sumario: false,
    blocos: secoes('diretoria'),
  },
  {
    id: 'extrato-segunda',
    nome: 'Extrato semanal (segunda)',
    descricao: 'Plano da semana para a reunião de segunda: demandas, carga, quem fica com o quê, riscos com 48 h e saldo do backlog. Preenchido com os prints e o CSV.',
    titulo: 'Plano Semanal da Equipe',
    sigla: 'EX',
    periodo: 'semana',
    capa: 'curta',
    sumario: false,
    blocos: secoes('extratoSegunda', 'notas'),
  },
  {
    id: 'fechamento-sexta',
    nome: 'Fechamento semanal (sexta)',
    descricao: 'Fechamento de sexta: meta de prazo do mês, qualidade, saúde do backlog e estimado contra realizado. Preenchido com os prints e o CSV.',
    titulo: 'Fechamento Semanal',
    sigla: 'FS',
    periodo: 'semana',
    capa: 'curta',
    sumario: false,
    blocos: secoes('fechamentoSexta', 'notas'),
  },
  {
    id: 'semanal',
    nome: 'Semanal completo',
    descricao: 'Relatório técnico oficial da semana, com estatística e anexos.',
    titulo: 'Acompanhamento Semanal',
    sigla: 'RS',
    periodo: 'semana',
    capa: 'completa',
    sumario: true,
    blocos: secoes('resumo', 'extrato', 'prazos', 'tarefas', 'apresentacao', 'comparativo', 'ondas', 'fluxo', 'estatistica', 'execucao', 'time', 'analise', 'frentes', 'atencao', 'riscos', 'compromissos', 'notas', 'plano', 'movimento'),
  },
  {
    id: 'executivo',
    nome: 'Executivo',
    descricao: 'Duas a três páginas para a gestão ler em poucos minutos: situação, prazo, atenção, riscos e decisões.',
    titulo: 'Resumo Executivo',
    sigla: 'RE',
    periodo: 'semana',
    capa: 'curta',
    sumario: false,
    blocos: [
      ...secoes('resumo'),
      { tipo: 'grafico', indicador: 'dentroDoPrazoPct', titulo: 'Dentro do prazo (%) por semana, com a meta do painel', comMeta: true },
      ...secoes('atencao', 'riscos', 'notas'),
    ],
  },
  {
    id: 'periodo',
    nome: 'Período / mensal',
    descricao: 'Do dia X ao dia Y: evolução dos indicadores, estatística, entregas e compromissos de todo o período.',
    titulo: 'Relatório do Período',
    sigla: 'RP',
    periodo: 'livre',
    capa: 'completa',
    sumario: true,
    blocos: secoes('resumo', 'apresentacao', 'comparativo', 'ondas', 'fluxo', 'estatistica', 'execucao', 'time', 'analise', 'riscos', 'compromissos', 'notas'),
  },
  {
    id: 'diario',
    nome: 'Diário de implantação',
    descricao: 'Do dia X ao dia Y: andamento das listas de checagem por fase, o que foi feito, o que travou e as anotações do período.',
    titulo: 'Diário de Implantação',
    sigla: 'RD',
    periodo: 'livre',
    capa: 'curta',
    sumario: false,
    blocos: [{ tipo: 'lista', comDiario: true }],
  },
  {
    id: 'umaum',
    nome: '1:1 por pessoa',
    descricao: 'Uma página por pessoa: plano da semana, entregas, carga, cards em execução, dificuldade e alertas, para a conversa 1:1.',
    titulo: 'Acompanhamento 1:1',
    sigla: 'RU',
    periodo: 'semana',
    capa: 'curta',
    sumario: false,
    blocos: [{ tipo: 'pessoa' }],
  },
  {
    id: 'fechamento',
    nome: 'Fechamento do mês',
    descricao: 'Do dia X ao dia Y: situação, evolução, entregas por onda, fluxo e previsão, time, riscos e compromissos, sem os anexos.',
    titulo: 'Fechamento do Mês',
    sigla: 'RF',
    periodo: 'livre',
    capa: 'completa',
    sumario: true,
    blocos: secoes('resumo', 'comparativo', 'ondas', 'fluxo', 'estatistica', 'time', 'riscos', 'compromissos', 'notas'),
  },
  {
    id: 'riscos',
    nome: 'Riscos e decisões',
    descricao: 'Uma a duas páginas para pedir decisão: o que pede atenção, riscos com plano B, compromissos e o apoio necessário da gestão.',
    titulo: 'Riscos e Decisões',
    sigla: 'RR',
    periodo: 'semana',
    capa: 'curta',
    sumario: false,
    blocos: secoes('resumo', 'atencao', 'riscos', 'compromissos', 'notas'),
  },
  {
    id: 'kanban',
    nome: 'Fluxo e previsão',
    descricao: 'Para falar de ritmo: projeção da meta, tempo de entrega, cards parados, gargalos por etapa e o que mudou de etapa.',
    titulo: 'Fluxo e Previsão',
    sigla: 'RK',
    periodo: 'semana',
    capa: 'curta',
    sumario: false,
    blocos: [
      ...secoes('resumo', 'fluxo'),
      { tipo: 'grafico', indicador: 'dentroDoPrazoPct', titulo: 'Dentro do prazo (%) por semana, com a meta do painel', comMeta: true },
      ...secoes('ondas', 'estatistica', 'movimento'),
    ],
  },
  {
    id: 'implantacao',
    nome: 'Implantação por fase',
    descricao: 'Do dia X ao dia Y: andamento das listas por fase e pendências, mais o fluxograma do processo, sem o diário.',
    titulo: 'Andamento da Implantação',
    sigla: 'RI',
    periodo: 'livre',
    capa: 'curta',
    sumario: false,
    blocos: [{ tipo: 'lista', comDiario: false }, { tipo: 'fluxograma' }],
  },
  {
    id: 'processos',
    nome: 'Processos (fluxogramas)',
    descricao: 'Os fluxogramas desenhados na tela Fluxos, um por página, com uma introdução.',
    titulo: 'Mapeamento de Processos',
    sigla: 'RX',
    periodo: 'semana',
    capa: 'curta',
    sumario: false,
    blocos: [{ tipo: 'texto', titulo: 'Objetivo', texto: 'Registrar como o processo funciona hoje, passo a passo, para alinhar o time e apontar melhorias.' }, { tipo: 'fluxograma' }],
  },
  {
    id: 'registro',
    nome: 'Registro do diário',
    descricao: 'Um ou mais registros do diário do painel: prints, comentários e o texto unido, sem depender de indicadores.',
    titulo: 'Registro do Painel',
    sigla: 'RG',
    periodo: 'livre',
    capa: 'curta',
    sumario: false,
    blocos: [{ tipo: 'anotacao', comImagens: false }],
  },
  {
    id: 'interativo',
    nome: 'Interativo (para enviar por link)',
    descricao: 'Feito para publicar como link: quem recebe lê, marca Ciente, Concordo ou Dúvida em cada ponto e comenta. As respostas aparecem em Retornos.',
    titulo: 'Relatório para Validação',
    sigla: 'RV',
    periodo: 'semana',
    capa: 'curta',
    sumario: false,
    blocos: [
      ...secoes('resumo', 'comparativo'),
      { tipo: 'grafico', indicador: 'dentroDoPrazoPct', titulo: 'Dentro do prazo (%) por semana, com a meta do painel', comMeta: true },
      ...secoes('atencao', 'riscos', 'compromissos', 'notas'),
    ],
  },
];

const ehTexto = (v: unknown): v is string => typeof v === 'string';
const ehIndicador = (v: unknown): v is keyof TotaisPainel => ehTexto(v) && v in nomesTotais;
const ehSecao = (v: unknown): v is SecaoPadrao => ehTexto(v) && v in nomesSecoes;

function lerBloco(b: unknown, posicao: number, erros: string[]): Bloco | undefined
{
  const o = (b ?? {}) as Record<string, unknown>;
  const onde = `Bloco ${posicao}`;
  switch (o.tipo)
  {
    case 'secao':
      if (ehSecao(o.secao)) return { tipo: 'secao', secao: o.secao };
      erros.push(`${onde}: seção "${String(o.secao)}" não existe.`);
      return undefined;
    case 'texto':
      return { tipo: 'texto', titulo: ehTexto(o.titulo) ? o.titulo : 'Observações', texto: ehTexto(o.texto) ? o.texto : '' };
    case 'grafico':
      if (ehIndicador(o.indicador)) return { tipo: 'grafico', indicador: o.indicador, titulo: ehTexto(o.titulo) ? o.titulo : undefined, comMeta: o.comMeta === true };
      erros.push(`${onde}: indicador "${String(o.indicador)}" não existe.`);
      return undefined;
    case 'tabela':
    {
      const lista = Array.isArray(o.indicadores) ? o.indicadores : [];
      const validos = lista.filter(ehIndicador);
      for (const x of lista.filter((x) => !ehIndicador(x))) erros.push(`${onde}: indicador "${String(x)}" não existe.`);
      if (validos.length) return { tipo: 'tabela', indicadores: validos, titulo: ehTexto(o.titulo) ? o.titulo : undefined };
      erros.push(`${onde}: tabela sem indicadores válidos.`);
      return undefined;
    }
    case 'quebra':
      return { tipo: 'quebra' };
    case 'lista':
      return { tipo: 'lista', listaId: ehTexto(o.listaId) ? o.listaId : undefined, titulo: ehTexto(o.titulo) ? o.titulo : undefined, comDiario: o.comDiario !== false };
    case 'fluxograma':
      return { tipo: 'fluxograma', fluxoId: ehTexto(o.fluxoId) ? o.fluxoId : undefined, titulo: ehTexto(o.titulo) ? o.titulo : undefined };
    case 'pessoa':
      return { tipo: 'pessoa', pessoaId: ehTexto(o.pessoaId) ? o.pessoaId : undefined, titulo: ehTexto(o.titulo) ? o.titulo : undefined };
    case 'anotacao':
      return { tipo: 'anotacao', pasta: ehTexto(o.pasta) ? o.pasta : undefined, data: ehTexto(o.data) ? o.data : undefined, registroIds: Array.isArray(o.registroIds) ? o.registroIds.filter(ehTexto) : undefined, titulo: ehTexto(o.titulo) ? o.titulo : undefined, comImagens: o.comImagens !== false };
    default:
      erros.push(`${onde}: tipo "${String(o.tipo)}" não existe.`);
      return undefined;
  }
}

// lê um modelo colado (de uma IA, de um arquivo ou de um backup); o que não reconhece vira erro e fica de fora
export function validarModelo(texto: string): { modelo?: Modelo; erros: string[] }
{
  const erros: string[] = [];
  const bruto = texto.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
  let o: Record<string, unknown>;
  try
  {
    o = JSON.parse(bruto) as Record<string, unknown>;
  }
  catch
  {
    return { erros: ['O texto não é um JSON válido. Copie só o bloco que começa com { e termina com }.'] };
  }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { erros: ['O JSON precisa ser um objeto com nome e blocos.'] };
  const blocos = (Array.isArray(o.blocos) ? o.blocos : []).map((b, i) => lerBloco(b, i + 1, erros)).filter((b): b is Bloco => !!b);
  if (!blocos.length) return { erros: [...erros, 'O modelo não tem nenhum bloco válido.'] };
  const nome = ehTexto(o.nome) && o.nome.trim() ? o.nome.trim() : 'Modelo sem nome';
  return {
    modelo: {
      id: ehTexto(o.id) && o.id.trim() ? o.id.trim() : `m${Date.now().toString(36)}`,
      nome,
      descricao: ehTexto(o.descricao) ? o.descricao : '',
      titulo: ehTexto(o.titulo) && o.titulo.trim() ? o.titulo.trim() : nome,
      sigla: ehTexto(o.sigla) && /^[A-Z]{2,4}$/.test(o.sigla) ? o.sigla : 'RM',
      periodo: o.periodo === 'livre' ? 'livre' : 'semana',
      capa: o.capa === 'curta' ? 'curta' : 'completa',
      sumario: o.sumario !== false,
      blocos,
    },
    erros,
  };
}

// texto para colar num chat de IA gratuito; a resposta volta pela caixa de importar
export function pedidoDeModelo(descricao: string): string
{
  const exemplo = modelosProntos.find((m) => m.id === 'executivo')!;
  return [
    'Você vai montar um modelo de relatório para o sistema OrbisOS.',
    'Responda SOMENTE com um JSON válido, sem texto antes ou depois.',
    'Use apenas os tipos de bloco, seções e indicadores listados abaixo. Não invente nomes.',
    '',
    '## Campos do modelo',
    '- nome: nome curto do modelo',
    '- descricao: uma frase dizendo para que serve',
    '- titulo: título grande da capa',
    '- sigla: 2 a 4 letras maiúsculas que vão no número do relatório (ex.: RS, RE, RP)',
    '- periodo: "semana" (uma semana) ou "livre" (do dia X ao dia Y)',
    '- capa: "completa" (página só para a capa) ou "curta" (faixa no topo da primeira página)',
    '- sumario: true ou false',
    '- blocos: lista em ordem do que aparece no relatório',
    '',
    '## Tipos de bloco',
    '- {"tipo": "secao", "secao": "<seção>"}: uma seção pronta (lista abaixo)',
    '- {"tipo": "texto", "titulo": "...", "texto": "..."}: texto livre; linhas que começam com "-" viram lista',
    '- {"tipo": "grafico", "indicador": "<indicador>", "titulo": "...", "comMeta": true}: gráfico de linha do indicador semana a semana; comMeta mostra a meta do painel',
    '- {"tipo": "tabela", "indicadores": ["<indicador>", ...], "titulo": "..."}: tabela anterior x atual x variação',
    '- {"tipo": "quebra"}: começa uma página nova',
    '- {"tipo": "lista", "titulo": "...", "comDiario": true}: listas de checagem da supervisora (implantação por empresa): progresso por fase, pendências por etapa, o que andou no período e o diário de anotações',
    '- {"tipo": "fluxograma", "titulo": "..."}: fluxogramas de processo desenhados pela supervisora',
    '- {"tipo": "pessoa", "pessoaId": "..."}: página de 1:1 de uma pessoa (plano, entregas, carga, cards em execução, dificuldade e alertas); sem pessoaId, uma página por pessoa',
    '',
    '## Seções prontas',
    ...(Object.keys(nomesSecoes) as SecaoPadrao[]).map((s) => `- ${s}: ${nomesSecoes[s]} (${descricoesSecoes[s]})`),
    '',
    '## Indicadores do painel',
    ...(Object.keys(nomesTotais) as (keyof TotaisPainel)[]).map((k) => `- ${k}: ${nomesTotais[k]}`),
    '',
    '## Exemplo',
    JSON.stringify({ ...exemplo, id: undefined }, null, 2),
    '',
    '## O modelo que eu quero',
    descricao.trim() || '(descreva aqui o modelo)',
  ].join('\n');
}

// junta os planos das semanas do período num só, por pessoa, para os KPIs de semana servirem no período
export function planoDoPeriodo(planos: PlanoSemana[], inicio: string, fim: string): PlanoSemana | undefined
{
  const dentro = planos.filter((p) => p.inicio >= inicio && p.inicio <= fim).sort((a, b) => a.inicio.localeCompare(b.inicio));
  if (!dentro.length) return undefined;
  const porPessoa = new Map<string, PlanoPessoa>();
  for (const plano of dentro)
  {
    for (const pp of plano.pessoas)
    {
      const atual = porPessoa.get(pp.pessoaId);
      if (!atual)
      {
        porPessoa.set(pp.pessoaId, { ...pp, itens: [...pp.itens] });
        continue;
      }
      atual.itens.push(...pp.itens);
      if (pp.dificuldade?.trim()) atual.dificuldade = pp.dificuldade;
    }
  }
  const confirmados = dentro.map((p) => p.confirmadoEm).filter((d): d is string => !!d);
  const fechados = dentro.map((p) => p.fechadoEm).filter((d): d is string => !!d);
  const plano: PlanoSemana = { inicio, pessoas: [...porPessoa.values()] };
  if (confirmados.length) plano.confirmadoEm = confirmados[0]!;
  if (fechados.length === dentro.length) plano.fechadoEm = fechados.at(-1)!;
  return plano;
}
