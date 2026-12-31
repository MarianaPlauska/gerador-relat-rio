export type OndaDossie = 'estabilizacao' | 'dezembro' | 'espera' | 'janeiro' | 'pausado_p2';

export type RegimeCalendario = 'recesso_21_31' | 'recesso_24_31' | 'sem_24_25_31' | 'so_natal';

export type FatorMargemDossie = 1 | 1.8 | 2.5;
export type OndaPlanoDossie = 'DEZ' | 'VIRADA' | 'MEIO_JAN' | 'Q1';

export interface ParametrosSimulacao
{
  regime: RegimeCalendario;
  incluirFeriadoRj: boolean;
  reservaSuportePct: number;
  limiteSimultaneasPorPessoa: number;
  fatorMargem: FatorMargemDossie;
  metaConfiancaPct?: 50 | 85;
  usarRecessoInformado?: boolean;
  recessoInicio?: string;
  recessoFim?: string;
  // último dia do período escolhido; sem ele vale o mês da data base e o seguinte
  periodoFim?: string;
}

export interface ItemDossie
{
  codigo: string;
  numeroUnico: number;
  titulo: string;
  // texto completo da demanda no AVANT; o título guarda só a primeira linha
  descricao?: string;
  // explicação escrita pela supervisão, sai em "Detalhe das tarefas" no PDF
  textoPdf?: string;
  modulo: string;
  onda: OndaDossie;
  prioridadeOriginal: string;
  statusOriginal: string;
  responsavel: string;
  inicio?: string;
  vencimento?: string;
  // prazo que a demanda tinha antes da primeira mudança feita no dossiê
  vencimentoOriginal?: string;
  horasNominais?: number;
  origemHoras?: 'informada' | 'estimada';
  bloqueioExterno?: string;
  anomaliaData?: string;
  notaDecisao?: string;
  diasUteis?: number;
  referenciaSst?: string;
  situacaoOriginal?: string;
  etapaAtual?: string;
  progressoEtapas?: string;
  semResponsavel?: boolean;
  semEstimativa?: boolean;
  vazamentoP2?: boolean;
  compromissoDezembro?: boolean;
  concluida?: boolean;
  situacao?: SituacaoItemDossie;
  prioridadeManual?: NivelPrioridade;
  nivelEntregaManual?: NivelEntrega;
  complexidadeManual?: NivelComplexidade;
  dependeDe?: string[];
  ondaPlanejada?: OndaPlanoDossie;
  motivoAlocacao?: string;
}

export type SituacaoItemDossie = 'ativa' | 'concluida' | 'prorrogada' | 'cancelada';

export type NivelEntrega = 'compromisso_critica' | 'evolucao_estrutural' | 'ajuste_suporte';

export type NivelComplexidade = 'alta' | 'media' | 'baixa';

export type NivelPrioridade = 'critica' | 'alta' | 'normal' | 'baixa';

export type CampoEditavelItemDossie =
  | 'onda'
  | 'inicio'
  | 'vencimento'
  | 'responsavel'
  | 'horasNominais'
  | 'notaDecisao'
  | 'prioridadeManual'
  | 'nivelEntregaManual'
  | 'complexidadeManual'
  | 'dependeDe'
  | 'ondaPlanejada'
  | 'motivoAlocacao'
  | 'concluida'
  | 'situacao'
  | 'titulo'
  | 'textoPdf'
  | 'origemHoras'
  | 'etapaAtual'
  | 'progressoEtapas'
  | 'statusOriginal';

export type MudancasItemDossie = Partial<Pick<ItemDossie, CampoEditavelItemDossie>>;

export const ROTULOS_SITUACAO_ITEM: Record<SituacaoItemDossie, string> = {
  ativa: 'Ativa',
  concluida: 'Concluída',
  prorrogada: 'Prorrogada',
  cancelada: 'Cancelada',
};

export const ORDEM_SITUACOES_ITEM: SituacaoItemDossie[] = ['ativa', 'concluida', 'prorrogada', 'cancelada'];

export function situacaoDoItem(item: Pick<ItemDossie, 'situacao' | 'concluida'>): SituacaoItemDossie
{
  if (item.situacao) return item.situacao;
  return item.concluida ? 'concluida' : 'ativa';
}

export function itemForaDaCargaAtiva(item: Pick<ItemDossie, 'situacao' | 'concluida'>): boolean
{
  const situacao = situacaoDoItem(item);
  return situacao === 'concluida' || situacao === 'prorrogada' || situacao === 'cancelada';
}

export const RESPONSAVEL_TODOS = 'Todos';

export function ehParaTodos(responsavel: string): boolean
{
  return responsavel.trim().toLowerCase() === 'todos';
}

export function itemCanceladoOuProrrogado(item: Pick<ItemDossie, 'situacao' | 'concluida'>): boolean
{
  const situacao = situacaoDoItem(item);
  return situacao === 'prorrogada' || situacao === 'cancelada';
}

export const ROTULOS_NIVEL_ENTREGA: Record<NivelEntrega, string> = {
  compromisso_critica: 'Compromisso / Crítica',
  evolucao_estrutural: 'Evolução estrutural',
  ajuste_suporte: 'Ajuste / Suporte',
};

export const ROTULOS_COMPLEXIDADE: Record<NivelComplexidade, string> = {
  alta: 'Alta',
  media: 'Média',
  baixa: 'Baixa',
};

export const ROTULOS_PRIORIDADE: Record<NivelPrioridade, string> = {
  critica: 'Crítica',
  alta: 'Alta',
  normal: 'Normal',
  baixa: 'Baixa',
};

export interface CapacidadePessoaDossie
{
  id: string;
  nome: string;
  horasSemanais: number;
}

export interface NarrativaExecutivaDossie
{
  abertura: string;
  resumoCenarioEditado?: string;
  gargalosEditados?: string[];
  planoAcaoEditado?: string[];
  observacoesGestao?: string;
  diretrizesSupervisao?: string;
  diretrizesAplicadas?: string[];
  anotacoesGestao?: string;
  anotacoesAplicadas?: AnotacoesAplicadasDossie;
}

export interface ResumoExecutivoDossie
{
  resumoDireto: string;
  confirmacoesGestao: string[];
  ocultarConfirmacoesPdf?: boolean;
  regrasOperacao: { protecao: string[]; suporteAlinhamento: string[] };
  atualizadoManualmente: boolean;
}

export interface AlertaAnotacaoDossie
{
  tipo: string;
  codigos: string[];
  texto: string;
}

export interface AnotacoesAplicadasDossie
{
  aplicadaEm: string;
  texto: string;
  movidos: string[];
  alertas: AlertaAnotacaoDossie[];
}

export interface PessoaHistorico
{
  nome: string;
  entregues: number;
  horasComum?: number;
  horasSeguras?: number;
}

export interface HistoricoDossie
{
  total: number;
  entregues: number;
  suporte: number;
  horasComum?: number;
  horasSeguras?: number;
  pessoas: PessoaHistorico[];
}

export interface DossieVivo
{
  id: string;
  titulo: string;
  periodo: string;
  projeto: string;
  dataReferencia: string;
  versaoAtual: string;
  rotuloVersaoAtual?: string;
  parametros: ParametrosSimulacao;
  narrativaExecutiva: NarrativaExecutivaDossie;
  resumoExecutivo?: ResumoExecutivoDossie;
  equipe: CapacidadePessoaDossie[];
  historico?: HistoricoDossie;
  itens: Record<string, ItemDossie>;
  ordemCodigos: string[];
  situacao?: 'aberto' | 'fechado';
  fechadoEm?: string;
  fechadoPor?: string;
  notaFechamento?: string;
  criadoEm: string;
  updatedAt: string;
  updatedBy: string;
}

export interface MudancaRevisaoDossie
{
  codigo: string;
  campo: 'onda' | 'inicio' | 'vencimento' | 'responsavel' | 'horasNominais' | 'notaDecisao' | 'item';
  antes: string;
  depois: string;
}

export interface RevisaoDossie
{
  id: string;
  dossieId: string;
  numeroVersao: string;
  rotulo: string;
  snapshotCompleto: DossieVivo;
  resumoMudancas: MudancaRevisaoDossie[];
  textoResumoMudancas: string;
  criadoEm: string;
  autor: string;
}

export type CampoAuditavelDossie =
  | 'titulo'
  | 'situacao'
  | 'parametros'
  | 'narrativa'
  | 'onda'
  | 'inicio'
  | 'vencimento'
  | 'responsavel'
  | 'horasNominais'
  | 'notaDecisao'
  | 'lote'
  | 'importacao_csv'
  | 'restauracao';

export interface LogAuditoriaDossie
{
  id: string;
  dossieId: string;
  cardId?: string;
  campo: CampoAuditavelDossie;
  antes: string;
  depois: string;
  justificativa?: string;
  autor: string;
  timestamp: string;
}

export interface ResumoImportacaoAvant
{
  totalLinhas: number;
  abertosImportados: number;
  resolvidosIgnorados: number;
  duplicados: string[];
  anomaliasData: number;
  semResponsavel: number;
  semEstimativa: number;
  vazamentosP2: number;
  bloqueiosExternos: number;
  horasTotaisAtivas?: number;
  contagemPorOnda?: Record<OndaDossie, number>;
}

export const PARAMETROS_SIMULACAO_PADRAO: ParametrosSimulacao = {
  regime: 'recesso_24_31',
  incluirFeriadoRj: true,
  reservaSuportePct: 30,
  limiteSimultaneasPorPessoa: 2,
  fatorMargem: 2.5,
  metaConfiancaPct: 85,
};

export const EQUIPE_PADRAO_DEV: CapacidadePessoaDossie[] = [
  { id: 'douglas', nome: 'Douglas Cerqueira', horasSemanais: 30 },
  { id: 'mariana', nome: 'Mariana Coutinho', horasSemanais: 40 },
  { id: 'rodrigo', nome: 'Rodrigo Cinelli', horasSemanais: 40 },
];

export const ROTULOS_ONDA_DOSSIE: Record<OndaDossie, string> = {
  estabilizacao: 'Estabilização e base técnica',
  dezembro: 'Entregas de dezembro',
  espera: 'Em espera por terceiros',
  janeiro: 'Planejado para janeiro',
  pausado_p2: 'Pausadas (prazo futuro)',
};

export const ORDEM_ONDAS_DOSSIE: OndaDossie[] = [
  'estabilizacao',
  'dezembro',
  'espera',
  'janeiro',
  'pausado_p2',
];

export const ROTULOS_REGIME_CALENDARIO: Record<RegimeCalendario, string> = {
  recesso_21_31: 'Recesso de 21 a 31/12',
  recesso_24_31: 'Recesso de 24 a 31/12',
  sem_24_25_31: 'Folga apenas em 24, 25 e 31/12',
  so_natal: 'Apenas feriado de Natal (25/12)',
};
