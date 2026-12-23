import { estaConcluido, type CardSnapshot, type LinhaHistorico, type Pessoa } from '@supervisao/core';
import type { ExtratoSemana } from '../armazenamento.ts';
import type { MapaSle } from '../fluxo/motorFluxo.ts';
import { dataDaDemanda, horasDaDemanda, nomeDoDono, pessoaDoCard } from '../visao.ts';
import { classificarDemanda } from '../governanca/classificacao.ts';

const norm = (texto?: string): string =>
  (texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const umaCasa = (n: number): number => Math.round(n * 10) / 10;

const STOPWORDS = new Set([
  'para', 'com', 'sem', 'que', 'dos', 'das', 'uma', 'uns', 'umas', 'nao', 'por', 'como', 'mais',
  'sobre', 'entre', 'apos', 'pelo', 'pela', 'pelos', 'pelas', 'esse', 'essa', 'isso', 'este', 'esta',
  'aqui', 'onde', 'quando', 'muito', 'pode', 'deve', 'ter', 'ser', 'esta', 'estao', 'foi', 'sao',
  'tela', 'telas', 'card', 'cards', 'item', 'itens', 'demanda', 'demandas', 'tarefa', 'tarefas',
  'fazer', 'ajustar', 'ajuste', 'ajustes', 'corrigir', 'correcao', 'melhoria', 'melhorias', 'novo',
  'nova', 'novos', 'novas', 'sistema', 'suporte', 'erro', 'erros', 'bug', 'fix', 'hotfix', 'kitu',
  'dev', 'atualizar', 'atualizacao', 'alterar', 'alteracao', 'criar', 'criacao', 'verificar', 'validar',
  'validacao', 'adicionar', 'remover', 'exibir', 'mostrar', 'campo', 'campos', 'dados', 'valor', 'valores',
  'usuario', 'usuarios', 'cliente', 'clientes', 'pagina', 'modulo', 'funcionalidade', 'problema', 'chamado',
  'atendimento', 'solicitacao', 'envio', 'enviar', 'gerar', 'lista', 'listagem', 'filtro', 'filtros',
  'mas', 'seu', 'sua', 'nos', 'nas', 'consigo', 'conseguir', 'seguir', 'ainda', 'tambem', 'mesmo', 'cada', 'todos', 'todas', 'fica', 'ficar', 'precisa', 'precisamos', 'colocar', 'incluir', 'inserir', 'permitir', 'quero', 'temos', 'tem', 'nao',
  'botao', 'fluxo', 'processo', 'etapa', 'etapas', 'prazo', 'data', 'datas', 'hora', 'horas', 'tempo',
]);

// Termos de domínio compostos ou siglas relevantes capturados antes dos tokens individuais
const TERMOS_DOMINIO: [RegExp, string][] = [
  [/portal\s+do\s+cliente/, 'Portal do Cliente'],
  [/esocial|e\s+social/, 'eSocial'],
  [/agendamento[s]?/, 'Agendamento'],
  [/supabase/, 'Supabase'],
  [/staging/, 'Staging'],
  [/\bcat\b/, 'CAT'],
  [/\baso\b/, 'ASO'],
  [/\bpgr\b/, 'PGR'],
  [/\bpcmso\b/, 'PCMSO'],
  [/\bpdi\b/, 'PDI'],
  [/\bpdf\b/, 'PDF'],
  [/\bexcel\b|\bxlsx\b|\bcsv\b/, 'Planilhas / CSV'],
  [/relatorio[s]?/, 'Relatórios'],
  [/dashboard|painel/, 'Dashboard / Painel'],
  [/integrac[ao]|webhook|\bapi\b/, 'Integrações / API'],
  [/autenticac|login|permiss[ao]|acesso/, 'Acesso / Permissões'],
  [/financeiro|faturamento|boleto|nfse|nota fiscal/, 'Financeiro'],
  [/notificac|e\s?mail|whatsapp/, 'Notificações'],
  [/importac|exportac/, 'Importação / Exportação'],
  [/cadastro[s]?/, 'Cadastros'],
  [/prontuario|exame[s]?|medico|clinica/, 'Saúde / Exames'],
];

const capitalizar = (palavra: string): string =>
  palavra.length <= 3 ? palavra.toUpperCase() : `${palavra[0]!.toUpperCase()}${palavra.slice(1)}`;

export interface PessoaExcedente
{
  pessoaId: string;
  nome: string;
  capacidade: number;
  horasPlanejado: number;
  horasExcedente: number;
  estouroHoras: number;
  cardsExcedente: number;
}

export interface SugestaoRepriorizacao
{
  codigo: string;
  titulo: string;
  responsavel: string;
  horas: number;
  prioridade: string;
  motivo: string;
}

export interface AnaliseExcedente
{
  extratoCongelado: boolean;
  codigosExcedente: string[];
  totalCards: number;
  totalHoras: number;
  porPessoa: PessoaExcedente[];
  repriorizar: SugestaoRepriorizacao[];
}

const pesoPrioridade = (prioridade?: string): number =>
{
  const p = norm(prioridade);
  if (/critica|urgent/.test(p)) return 4;
  if (/\balta\b/.test(p)) return 3;
  if (/normal|media/.test(p)) return 2;
  if (/baixa/.test(p)) return 1;
  return 2;
};

export function analisarExcedente(
  cardsAbertos: CardSnapshot[],
  extrato: ExtratoSemana | undefined,
  pessoasCadastro: Pessoa[],
): AnaliseExcedente
{
  const ativas = pessoasCadastro.filter((p) => !p.removidaDaOrganizacao);
  const extratoCongelado = !!extrato?.linhas?.length;
  const codigosExtrato = new Set((extrato?.linhas ?? []).map((l) => l.codigo.toUpperCase()));

  const mapa = new Map<string, PessoaExcedente>();
  for (const p of ativas)
  {
    mapa.set(p.id, {
      pessoaId: p.id,
      nome: p.nome,
      capacidade: p.capacidadeHorasSemana ?? 40,
      horasPlanejado: 0,
      horasExcedente: 0,
      estouroHoras: 0,
      cardsExcedente: 0,
    });
  }

  const codigosExcedente: string[] = [];
  const cardsPorPessoa = new Map<string, CardSnapshot[]>();

  for (const card of cardsAbertos)
  {
    if (estaConcluido(card)) continue;
    const ehExcedente = extratoCongelado && !codigosExtrato.has(card.codigo.toUpperCase());
    if (ehExcedente) codigosExcedente.push(card.codigo);

    const pessoa = pessoaDoCard(card, ativas);
    const responsavelNome = pessoa?.nome || nomeDoDono(card, pessoasCadastro) || 'Sem responsável';
    const chave = pessoa?.id ?? `nome:${norm(responsavelNome)}`;
    const horas = umaCasa(horasDaDemanda(card));

    let item = mapa.get(chave);
    if (!item)
    {
      item = {
        pessoaId: chave,
        nome: responsavelNome,
        capacidade: pessoa?.capacidadeHorasSemana ?? 0,
        horasPlanejado: 0,
        horasExcedente: 0,
        estouroHoras: 0,
        cardsExcedente: 0,
      };
      mapa.set(chave, item);
    }

    if (ehExcedente)
    {
      item.horasExcedente = umaCasa(item.horasExcedente + horas);
      item.cardsExcedente += 1;
    }
    else
    {
      item.horasPlanejado = umaCasa(item.horasPlanejado + horas);
    }

    cardsPorPessoa.set(chave, [...(cardsPorPessoa.get(chave) ?? []), card]);
  }

  const porPessoa = [...mapa.values()]
    .map((p) => ({
      ...p,
      estouroHoras: p.capacidade > 0 ? umaCasa(Math.max(0, p.horasPlanejado + p.horasExcedente - p.capacidade)) : 0,
    }))
    .filter((p) => p.capacidade > 0 || p.horasPlanejado > 0 || p.horasExcedente > 0)
    .sort((a, b) => b.horasExcedente - a.horasExcedente || a.nome.localeCompare(b.nome, 'pt-BR'));

  // Sugere quais demandas repriorizar/adiar para absorver o excedente sem estourar capacidade
  const repriorizar: SugestaoRepriorizacao[] = [];
  if (extratoCongelado && codigosExcedente.length > 0)
  {
    for (const p of porPessoa)
    {
      if (p.estouroHoras <= 0 || p.cardsExcedente === 0) continue;
      const lista = (cardsPorPessoa.get(p.pessoaId) ?? [])
        .slice()
        .sort((a, b) =>
        {
          // menor prioridade primeiro, depois prazo mais distante, depois maior carga em horas
          const difPrio = pesoPrioridade(a.prioridadeCard) - pesoPrioridade(b.prioridadeCard);
          if (difPrio !== 0) return difPrio;
          const prazoA = dataDaDemanda(a) ?? '9999-12-31';
          const prazoB = dataDaDemanda(b) ?? '9999-12-31';
          if (prazoA !== prazoB) return prazoB.localeCompare(prazoA);
          return horasDaDemanda(b) - horasDaDemanda(a);
        });
      let restante = p.estouroHoras;
      for (const card of lista)
      {
        if (restante <= 0) break;
        const h = umaCasa(horasDaDemanda(card));
        const ehExc = !codigosExtrato.has(card.codigo.toUpperCase());
        repriorizar.push({
          codigo: card.codigo,
          titulo: (card.titulo || card.assunto || 'Sem título').trim(),
          responsavel: p.nome,
          horas: h,
          prioridade: card.prioridadeCard || 'Normal',
          motivo: ehExc
            ? `Excedente após congelamento · estoura ${p.estouroHoras}h de ${p.nome}`
            : `Menor prioridade para abrir espaço ao excedente de ${p.nome}`,
        });
        restante = umaCasa(restante - (h || 2));
      }
    }
  }

  return {
    extratoCongelado,
    codigosExcedente,
    totalCards: codigosExcedente.length,
    totalHoras: umaCasa(porPessoa.reduce((s, p) => s + p.horasExcedente, 0)),
    porPessoa,
    repriorizar: repriorizar.slice(0, 8),
  };
}

export interface RankingTipoTempo
{
  id: 'sistema' | 'ajustes' | 'suporte' | 'excedente';
  label: string;
  quantidade: number;
  horas: number;
  pctHoras: number;
}

export interface PalavraChaveTempo
{
  termo: string;
  quantidade: number;
  horas: number;
  pctTempo: number;
}

export interface AnaliseConsumoTempo
{
  totalHoras: number;
  porTipo: RankingTipoTempo[];
  palavrasChave: PalavraChaveTempo[];
}

export function analisarConsumoTempo(
  cardsAbertos: CardSnapshot[],
  codigosExcedente: string[] = [],
): AnaliseConsumoTempo
{
  const abertas = cardsAbertos.filter((c) => !estaConcluido(c));
  const setExcedente = new Set(codigosExcedente.map((c) => c.toUpperCase()));

  const buckets: Record<'sistema' | 'ajustes' | 'suporte' | 'excedente', { label: string; quantidade: number; horas: number }> = {
    sistema: { label: 'Sistema', quantidade: 0, horas: 0 },
    ajustes: { label: 'Ajustes', quantidade: 0, horas: 0 },
    suporte: { label: 'Suporte', quantidade: 0, horas: 0 },
    excedente: { label: 'Excedente', quantidade: 0, horas: 0 },
  };

  let totalHoras = 0;
  const mapaPalavras = new Map<string, { termo: string; quantidade: number; horas: number }>();

  for (const card of abertas)
  {
    const h = umaCasa(horasDaDemanda(card));
    totalHoras = umaCasa(totalHoras + h);

    const cat = classificarDemanda(card);
    buckets[cat].quantidade += 1;
    buckets[cat].horas = umaCasa(buckets[cat].horas + h);

    if (setExcedente.has(card.codigo.toUpperCase()))
    {
      buckets.excedente.quantidade += 1;
      buckets.excedente.horas = umaCasa(buckets.excedente.horas + h);
    }

    const texto = norm([card.titulo, card.assunto, card.sistema].filter(Boolean).join(' '));
    const termosCard = new Set<string>();

    for (const [regex, rotulo] of TERMOS_DOMINIO)
    {
      if (regex.test(texto)) termosCard.add(rotulo);
    }

    for (const palavra of texto.split(' '))
    {
      if (palavra.length < 3 || /^\d+$/.test(palavra) || STOPWORDS.has(palavra)) continue;
      if (termosCard.size >= 4) break;
      const cap = capitalizar(palavra);
      if (![...termosCard].some((t) => norm(t).includes(palavra)))
      {
        termosCard.add(cap);
      }
    }

    for (const termo of termosCard)
    {
      const atual = mapaPalavras.get(termo) ?? { termo, quantidade: 0, horas: 0 };
      atual.quantidade += 1;
      atual.horas = umaCasa(atual.horas + h);
      mapaPalavras.set(termo, atual);
    }
  }

  const baseHoras = totalHoras > 0 ? totalHoras : 1;
  const porTipo: RankingTipoTempo[] = (Object.entries(buckets) as ['sistema' | 'ajustes' | 'suporte' | 'excedente', { label: string; quantidade: number; horas: number }][])
    .map(([id, b]) => ({
      id,
      label: b.label,
      quantidade: b.quantidade,
      horas: b.horas,
      pctHoras: totalHoras > 0 ? Math.round((b.horas / baseHoras) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.horas - a.horas || b.quantidade - a.quantidade);

  const palavrasChave: PalavraChaveTempo[] = [...mapaPalavras.values()]
    .filter((p) => p.quantidade >= 1 && (p.horas > 0 || p.quantidade >= 2))
    .map((p) => ({
      termo: p.termo,
      quantidade: p.quantidade,
      horas: p.horas,
      pctTempo: totalHoras > 0 ? Math.round((p.horas / baseHoras) * 1000) / 10 : Math.round((p.quantidade / Math.max(1, abertas.length)) * 1000) / 10,
    }))
    .sort((a, b) => b.horas - a.horas || b.quantidade - a.quantidade || a.termo.localeCompare(b.termo, 'pt-BR'))
    .slice(0, 8);

  return { totalHoras, porTipo, palavrasChave };
}

export interface ProbabilidadePdi
{
  metaPrazo: number;
  probabilidadePct: number;
  margemRisco: number;
  tom: 'success' | 'warning' | 'danger';
  resumo: string;
  p50Suporte: number;
  p85Suporte: number;
  p50Sistema: number;
  p85Sistema: number;
  prazoAtualPct?: number;
}

export function calcularProbabilidadePdi(
  historico: LinhaHistorico[],
  cardsAbertos: CardSnapshot[],
  sle: MapaSle,
  metaPrazo: number,
  excedenteHoras: number,
  capacidadeTotal: number,
): ProbabilidadePdi
{
  const abertas = cardsAbertos.filter((c) => !estaConcluido(c));
  const comPrazo = historico.filter((h) => h.prazoPct !== undefined);
  const prazoAtual = comPrazo.at(-1)?.prazoPct;
  const mediaRecente = comPrazo.length
    ? comPrazo.slice(-4).reduce((s, h) => s + (h.prazoPct ?? 0), 0) / Math.min(4, comPrazo.length)
    : undefined;

  const atrasadas = abertas.filter((c) => c.situacao === 'atrasado' || c.ritmoPainel === 'atrasado').length;
  const emRisco = abertas.filter((c) => c.ritmoPainel === 'em_risco' || (c.motivosRisco?.length ?? 0) > 0).length;
  const taxaSaudavel = abertas.length ? Math.max(0, (abertas.length - atrasadas - emRisco * 0.5) / abertas.length) * 100 : 85;

  const baseRitmo = mediaRecente !== undefined ? (prazoAtual ?? mediaRecente) * 0.55 + mediaRecente * 0.45 : taxaSaudavel;
  const diferencaMeta = baseRitmo - metaPrazo;

  // Penalidades por excedente e atrasos abertos
  const pesoExcedente = capacidadeTotal > 0 ? Math.min(22, (excedenteHoras / capacidadeTotal) * 45) : 0;
  const pesoAtraso = abertas.length > 0 ? Math.min(25, ((atrasadas * 1.4 + emRisco * 0.5) / abertas.length) * 40) : 0;

  // Curva logística centrada na meta (diferença 0 => ~72% de base antes das penalidades)
  const bruto = 72 + diferencaMeta * 1.35 - pesoExcedente - pesoAtraso;
  const probabilidadePct = Math.round(Math.max(12, Math.min(98, bruto)));

  const totalBase = Math.max(abertas.length, 5);
  const margemBruta = Math.floor(totalBase * ((100 - metaPrazo) / 100)) - atrasadas;
  const margemRisco = Math.max(0, margemBruta);

  const tom: 'success' | 'warning' | 'danger' = probabilidadePct >= 75 ? 'success' : probabilidadePct >= 50 ? 'warning' : 'danger';
  const resumo = `Probabilidade de fechar o mês na meta (${metaPrazo}%): ${probabilidadePct}% · margem de risco: ${margemRisco} ${margemRisco === 1 ? 'entrega' : 'entregas'}`;

  return {
    metaPrazo,
    probabilidadePct,
    margemRisco,
    tom,
    resumo,
    p50Suporte: sle.suporte.p50Dias,
    p85Suporte: sle.suporte.p85Dias,
    p50Sistema: sle.sistema.p50Dias,
    p85Sistema: sle.sistema.p85Dias,
    ...(prazoAtual !== undefined ? { prazoAtualPct: prazoAtual } : {}),
  };
}
