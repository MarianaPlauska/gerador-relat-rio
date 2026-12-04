export interface PainelConsultor
{
  prazoPct?: number;
  semReabrirPct?: number;
  ociosoPct?: number;
}

export interface EntradaConsultor
{
  pessoaId: string;
  pessoaNome: string;
  mes: string;
  capacidadeHorasSemana: number;
  csv: string;
  markdownGit: string;
  painel?: PainelConsultor;
}

export interface LeituraGit
{
  prsMergeados: number;
  mergesDiretos: number;
  retrabalhoProprio: number;
  retrabalhoCruzado: number;
  semDescricao: number;
  semRevisaoHumana: number;
  branchGenerica: number;
  assuntoMisturado: number;
}

export interface EstatisticaHoras
{
  n: number;
  mediana?: number;
  media?: number;
  p85?: number;
  p95?: number;
  iqr?: number;
  ate4h: number;
  acima48h: number;
}

export type FaixaIdade = 'ate7' | 'de7a15' | 'mais15';

export interface CardAberto
{
  codigo: string;
  titulo: string;
  idadeDias: number;
  faixa: FaixaIdade;
}

export interface LeituraAvant
{
  horas: EstatisticaHoras;
  criticas: number;
  altas: number;
  normaisOuBaixas: number;
  fechados: number;
  fechadosSemSolucao?: number;
  abertos: CardAberto[];
  entregasNoPrazo: number;
  entregasComData: number;
}

export interface Calibragem
{
  contexto: string;
  cardsDecisaoGestao: string[];
  tempoDeCasa: string;
  pontosFortes: string;
}

export interface CausaRaiz
{
  escopo?: number;
  retrabalho?: number;
  sobrecarga?: number;
}

export interface TendenciaConsultor
{
  prazoPontos?: number;
  medianaHoras?: number;
  backlog?: number;
}

export interface DiagnosticoConsultor
{
  qualidadeAparente?: number;
  taxaRetrabalhoGit?: number;
  qualidadeReal?: number;
  causas?: CausaRaiz;
  probabilidadeMeta?: number;
  metaAlvo: 0.85;
  tendencia?: TendenciaConsultor;
  entregasNoPrazo: number;
  entregasComData: number;
  abertosPenalizados: number;
  avant: LeituraAvant;
  git: LeituraGit;
}

export interface EntregaveisConsultor
{
  feedback: string;
  roteiro: string;
  perguntas: string;
  plano: string;
}

export interface AuditoriaSalva
{
  id: string;
  pessoaId: string;
  pessoaNome: string;
  mes: string;
  salvaEm: string;
  entregasNoPrazo: number;
  entregasComData: number;
  medianaHoras?: number;
  abertos: number;
  diagnostico: DiagnosticoConsultor;
  calibragem: Calibragem;
  entregaveis: EntregaveisConsultor;
}
