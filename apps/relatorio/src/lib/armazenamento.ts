import
{
  agoraLocal, dicionarioPadrao, migrarAta, migrarFluxograma, migrarLista, migrarMatriz, migrarPlanilha, migrarVivo,
  type Ata, type Fluxograma, type MatrizPriorizacao, type Planilha, type RelatorioVivo, type Bloco, type ControleCard, type CriterioOrdenacaoCards, type MarcaCalendario, type Lista, type Modelo, type CorSemaforo, type Pessoa, type PlanoSemana, type Promessa, type RegistroPainel, type Risco, type Snapshot,
} from '@supervisao/core';
import { agendarEnvio, baixarImagem, chaveDoEspaco, enviarPendenteAgora, imagemConfirmada, iniciarNuvem, marcarLocal, nuvemPronta, somenteLeitura } from './nuvem.svelte.ts';
import { capturasSemImagem, separarImagens } from './imagens.ts';

// o que eu escrevo no relatório de cada foto
export interface NotasRelatorio
{
  semaforo?: CorSemaforo;
  resumo?: string;
  destaques?: string;
  decisoes?: string;
  proximosPassos?: string;
  qualidadePct?: number;
  anexarPrints?: boolean;
  // o que muda só neste relatório: tirar uma demanda ou reescrever título e porquê antes do PDF
  revisoes?: Record<string, { titulo?: string; porque?: string; fora?: boolean }>;
  // antigo: seções desmarcadas antes dos modelos; vale até o relatório ganhar blocos próprios
  secoesOcultas?: string[];
  frasesOcultas?: string[];
  // blocos mexidos neste relatório, por modelo; sem isso valem os do modelo
  blocos?: Record<string, Bloco[]>;
  // código do link interativo já publicado, por modelo: publicar de novo atualiza o mesmo link
  links?: Record<string, string>;
  // o que a pessoa reescreve na capa deste relatório, sem mudar o modelo nem o projeto
  capa?: CapaRelatorio;
  // explicação da situação geral, logo depois do resumo; ausente usa a leitura dos casos, vazio tira do PDF
  porqueSituacao?: string;
  // o que a pessoa tira ou põe no PDF de diretoria; ausente usa o padrão de cada parte
  incluir?: PartesPdf;
  // três eixos do que a semana sustenta, confirmados na triagem
  sustenta?: string;
  // texto da visão da semana e os códigos das demandas de que ele fala
  visao?: string;
  citadas?: string[];
  // fórmula proposta pela IA; só metaAprovada entra no PDF
  metaProposta?: string;
  metaAprovada?: string;
  metaValor?: number;
  // abertura e conclusão do PDF de diretoria; #código cita uma demanda da foto
  abertura?: string;
  conclusao?: string;
  // na conclusão: citados que são a causa, horas de um motivo sem card, atrasos aceitos como necessários
  causas?: string[];
  horasOutroMotivo?: number;
  necessarios?: string[];
  // tema e observação da diretoria; vazios omitem o trecho no PDF
  temaTecnico?: string;
  observacaoEquipe?: string;
  // redação dos blocos, só com números já auditados; a pessoa pode apagar
  redacao?: RedacaoDiretoria;
}

export interface RedacaoDiretoria
{
  contexto?: string;
  fila?: string;
  equipe?: string;
  evolucao?: string;
  plano?: string;
  conclusao?: string;
}

export interface PartesPdf
{
  sintese?: boolean;
  pessoas?: boolean;
  entreSemanas?: boolean;
  atrasos?: boolean;
  telemetria?: boolean;
  graficoPrazo?: boolean;
  encaminhamentos?: boolean;
  fluxo?: boolean;
}

export interface CapaRelatorio
{
  titulo?: string;
  projeto?: string;
  periodo?: string;
  numero?: string;
  emissao?: string;
}

// dados fixos que aparecem na capa e no termo de aprovação
export interface Identificacao
{
  area: string;
  elaboradoPor: string;
  cargo: string;
  destinatario: string;
}

// governança da semana: rito de segunda, revisão de sexta, entradas/saídas/backlog, etapas e horas reais (sincronizado no Firebase)
export interface GovernancaSemana
{
  extratoSegundaApresentado?: boolean | undefined;
  extratoApresentadoEm?: string | undefined;
  revisaoSextaFeita?: boolean | undefined;
  entradasSemana?: number | undefined;
  saidasSemana?: number | undefined;
  backlogFimSemana?: number | undefined;
  qualidadeManualPct?: number | undefined;
  etapasPorItem?: Record<string, { texto: string; feita: boolean; horasEstimadas?: number | undefined; horasReais?: number | undefined }[]> | undefined;
  horasReaisPorItem?: Record<string, number> | undefined;
  sinalizado48hPorItem?: Record<string, string> | undefined;
  extrato?: ExtratoSemana | undefined;
  // ritual da semana, por código do card: prazo assumido e fatiamento antes de congelar, renegociação de quarta e fechamento de sexta
  prazoAssumido?: Record<string, string> | undefined;
  fatiar?: Record<string, boolean> | undefined;
  renegociacoes?: Record<string, Renegociacao48h> | undefined;
  fechamento?: Record<string, FechamentoItem> | undefined;
}

export type MotivoDesvio = 'suporte_critico' | 'escopo_subestimado' | 'bloqueio_externo' | 'wip_alto';

export interface Renegociacao48h
{
  em: string;
  prazoOriginal?: string | undefined;
  prazoNovo: string;
  chamadosCriticos: number;
  horasSuporte: number;
  mensagem: string;
}

export interface FechamentoItem
{
  voltouPr?: boolean | undefined;
  motivo?: MotivoDesvio | undefined;
}

// o que dá para ajustar no motor de fluxo; ausente usa o padrão do motor
export interface AjustesFluxo
{
  bufferPct?: number | undefined;
  bufferPorPessoa?: Record<string, number> | undefined;
  wipMax?: number | undefined;
}

export interface LinhaExtrato
{
  codigo: string;
  titulo: string;
  responsavel: string;
  prioridade: string;
  status: string;
  porque: string;
  etapas: string;
  horas: number;
  prazo?: string;
  motivos: string[];
  reaberto?: boolean;
  tipo?: string;
  prazoSle?: string;
  fatiar?: boolean;
}

export interface ExtratoSemana
{
  em: string;
  linhas: LinhaExtrato[];
}

// cada espaço compartilhado tem a própria cópia local; o espaço próprio mantém a chave de sempre
const chave = (): string => chaveDoEspaco('relatorio-semanal-v1');

export interface Dados
{
  pessoas: Pessoa[];
  prefixo: string;
  fotos: Snapshot[];
  controle: Record<string, ControleCard>;
  relatorios: Record<string, NotasRelatorio>;
  planos: PlanoSemana[];
  riscos: Risco[];
  promessas: Promessa[];
  identificacao: Identificacao;
  // significado de cada indicador do painel do gestor, uma linha "Termo: definição" por item
  dicionario: string;
  // modelos criados pela supervisora; os prontos ficam no core
  modelos: Modelo[];
  ultimoModelo: string;
  // listas de checagem (ex.: teste de agendamentos por empresa)
  listas: Lista[];
  // fluxogramas de processo
  fluxos: Fluxograma[];
  // relatórios vivos: preenchidos aos poucos, todo dia
  vivos: RelatorioVivo[];
  // planilhas organizadas a partir de material solto, com orçamento
  planilhas: Planilha[];
  // atas de reunião e radar de combinados
  atas: Ata[];
  // matrizes de priorização (Impacto x Esforço e RICE)
  matrizes: MatrizPriorizacao[];
  // diário do painel: registros guardados por pasta, com dia, motivo, prints e comentários
  registros: RegistroPainel[];
  // o que a triagem confirmou por demanda: por quê executivo, etapas e motivo do atraso
  anotacoesDemandas?: Record<string, { notaInformal?: string; porque?: string; etapas?: string[]; justificativaAtraso?: string }>;
  // opções personalizadas de tipo para "Entendi como"
  origensPersonalizadas?: string[];
  // lista de projetos / pastas criados na organização
  projetos?: string[];
  // ordem da fila de cada pessoa no cronograma, escolhida arrastando (chave PROJETO|pessoaId)
  filaManual?: Record<string, string[]>;
  // palavras ou frases que devem ser descartadas ao transcrever e interpretar prints
  regrasDescarte?: string[];
  // ordem escolhida no painel para as tarefas; o relatório da semana lista cada pessoa nessa ordem
  ordemTarefas?: CriterioOrdenacaoCards;
  // marcas que a pessoa põe à mão no calendário
  marcasCalendario: MarcaCalendario[];
  // já passou pelas perguntas de início (uso, pasta e equipe) depois de criar a conta
  onboardingFeito?: boolean;
  // governança semanal (metas de prazo/qualidade, extrato de segunda, backlog, etapas e horas reais) por segunda-feira ISO
  governancaSemanal?: Record<string, GovernancaSemana>;
  // buffer de suporte e limite de WIP do ritual da semana
  fluxo?: AjustesFluxo;
}

function padrao(): Dados
{
  return { pessoas: [], prefixo: 'DEV', fotos: [], controle: {}, relatorios: {}, planos: [], riscos: [], promessas: [], identificacao: { area: 'Desenvolvimento', elaboradoPor: '', cargo: 'Supervisão de desenvolvimento', destinatario: 'Gestão' }, dicionario: dicionarioPadrao, modelos: [], ultimoModelo: 'semanal', listas: [], fluxos: [], vivos: [], planilhas: [], atas: [], matrizes: [], registros: [], origensPersonalizadas: [], projetos: [], regrasDescarte: [], ordemTarefas: 'prioridade_maior', marcasCalendario: [], governancaSemanal: {} };
}

// campos que faltam ganham o padrão; listas antigas ganham fases e diário
function completar(bruto: Partial<Dados>): Dados
{
  const d = { ...padrao(), ...bruto };
  return {
    ...d,
    listas: d.listas.map(migrarLista),
    fluxos: d.fluxos.map(migrarFluxograma),
    vivos: d.vivos.map(migrarVivo),
    planilhas: d.planilhas.map(migrarPlanilha),
    atas: (d.atas ?? []).map(migrarAta),
    matrizes: (d.matrizes ?? []).map(migrarMatriz),
  };
}

function lerLocal(): Dados
{
  try
  {
    const bruto = localStorage.getItem(chave());
    return bruto ? completar(JSON.parse(bruto) as Partial<Dados>) : padrao();
  }
  catch
  {
    return padrao();
  }
}

// a versão mais nova da nuvem substitui a deste navegador e a tela recarrega com ela
function receberDaNuvem(dados: Dados, quando: string, semDono: boolean): void
{
  const json = JSON.stringify(completar(dados));
  const mudou = json !== localStorage.getItem(chave());
  // o que havia só neste navegador, de uso sem conta, vira um backup baixado antes de ser trocado
  const local = lerLocal();
  if (semDono && mudou && (local.fotos.length || local.planos.length)) exportarJson(local);
  localStorage.setItem(chave(), json);
  marcarLocal(quando);
  if (mudou) location.reload();
}

// os dados que estavam aqui viram um arquivo de backup baixado neste computador antes de sair do navegador
function comecarVazia(): void
{
  const local = lerLocal();
  if (local.fotos.length || local.planos.length || local.registros.length || local.listas.length) exportarJson(local);
  localStorage.removeItem(chave());
  marcarLocal('');
  location.reload();
}

export function carregar(): Dados
{
  iniciarNuvem(receberDaNuvem, lerLocal, comecarVazia);
  return lerLocal();
}

export function salvar(dados: Dados): void
{
  // leitor não grava nada, nem no navegador: a tela mostra o que o dono tem
  if (somenteLeitura()) return;
  // com a nuvem conectada, as imagens saem do navegador e ficam só nos documentos de imagem (o localStorage tem ~5 MB)
  const { leve, imagens } = nuvemPronta() ? separarImagens(dados, imagemConfirmada) : { leve: dados, imagens: new Map<string, string>() };
  const json = JSON.stringify(leve);
  if (json === localStorage.getItem(chave()))
  {
    // dados iguais, mas pode haver imagem nova esperando para subir
    if (imagens.size) agendarEnvio(leve, imagens);
    return;
  }
  try
  {
    localStorage.setItem(chave(), json);
  }
  catch
  {
    // se o localStorage encher por causa de prints em base64, salva a versão leve (sem imagemDataUrl) para não perder listas nem dados
    const semImagens = separarImagens(dados);
    try
    {
      localStorage.setItem(chave(), JSON.stringify(semImagens.leve));
    }
    catch
    {
      // navegador sem espaço: segue enviando para a nuvem
    }
  }
  marcarLocal();
  agendarEnvio(leve, imagens);
}

export function salvarAgora(dados: Dados): void
{
  salvar(dados);
  void enviarPendenteAgora();
}

// as telas que mostram ou emitem prints (diário, relatório) chamam isto: baixa da nuvem as imagens que os dados
// apontam por imagemId e as coloca nos objetos da tela, que seguem reativos
const cacheImagens = new Map<string, string>();

export async function hidratarImagens(dados: Dados): Promise<void>
{
  const faltando = capturasSemImagem(dados);
  if (!faltando.length) return;
  const fila = [...faltando];
  const trabalhar = async () =>
  {
    for (let c = fila.shift(); c; c = fila.shift())
    {
      const id = c.imagemId!;
      const url = cacheImagens.get(id) ?? (await baixarImagem(id).catch(() => undefined));
      if (url)
      {
        cacheImagens.set(id, url);
        c.imagemDataUrl = url;
      }
    }
  };
  await Promise.all([trabalhar(), trabalhar(), trabalhar()]);
}

export function exportarJson(dados: Dados): void
{
  const blob = new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `relatorio-semanal-${agoraLocal().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export async function importarJson(arquivo: File): Promise<Dados>
{
  return completar(JSON.parse(await arquivo.text()) as Partial<Dados>);
}
