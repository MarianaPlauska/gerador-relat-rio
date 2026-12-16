import
{
  agoraLocal, dicionarioPadrao, migrarAta, migrarFluxograma, migrarLista, migrarMatriz, migrarPlanilha, migrarVivo,
  type Ata, type Fluxograma, type MatrizPriorizacao, type Planilha, type RelatorioVivo, type Bloco, type ControleCard, type CriterioOrdenacaoCards, type MarcaCalendario, type Lista, type Modelo, type CorSemaforo, type Pessoa, type PlanoSemana, type Promessa, type RegistroPainel, type Risco, type Snapshot,
} from '@supervisao/core';
import { agendarEnvio, baixarImagem, chaveDoEspaco, enviarPendenteAgora, imagemConfirmada, iniciarNuvem, marcarLocal, nuvemPronta, preferirLocalNaSync, sincronizacaoAberta, somenteLeitura } from './nuvem.svelte.ts';
import type { RegistroMemoriaSemana } from './previsao/memoriaHistorica.ts';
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
  // resumo de segunda/sexta saído da análise da semana; editável, sincronizado com o restante
  pulso?: {
    resumo: string;
    oQueAndou: string;
    bloqueios: string;
    chance: string;
    origem: 'deterministico' | 'ia';
  };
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
  // formatador do PDF da gestão em /semana; ausente liga a parte
  fila?: boolean;
  demandas?: boolean;
  capacidade?: boolean;
  graficos?: boolean;
  categorias?: boolean;
  movimentacoes?: boolean;
}

export interface CapaRelatorio
{
  titulo?: string;
  projeto?: string;
  periodo?: string;
  numero?: string;
  emissao?: string;
  situacao?: string;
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
  causaPorItem?: Record<string, string> | undefined;
  dependenciaPorItem?: Record<string, string> | undefined;
  excedentePorItem?: Record<string, JustificativaExcedente> | undefined;
  fatiar?: Record<string, boolean> | undefined;
  renegociacoes?: Record<string, Renegociacao48h> | undefined;
  acoesQuarta?: Record<string, AcaoQuartaItem> | undefined;
  observacaoFechamento?: string | undefined;
  fechamento?: Record<string, FechamentoItem> | undefined;
  // demandas tiradas da meta desta semana (radar, sexta ou comando); a chance de fechar deixa de contá-las
  saiuDaMeta?: Record<string, { em: string; motivo?: string | undefined }> | undefined;
  // checklist pessoal: código do card e o instante em que foi marcado concluído
  checklistFeito?: Record<string, string> | undefined;
  intercorrencias?: IntercorrenciaSemana[] | undefined;
  // matriz pessoa x dia, por id do slot; remover vira estadoDia 'cancelada' para não voltar na mesclagem com a nuvem
  slotsDia?: Record<string, SlotDiario> | undefined;
}

export interface SlotDiario
{
  id: string;
  codigo: string;
  titulo?: string | undefined;
  pessoa: string;
  dia: string;
  origem: 'gestao' | 'autoincluido';
  estadoDia: 'acao_do_dia' | 'feita' | 'nao_feita' | 'prorrogada' | 'cancelada';
  janelaHorario?: string | undefined;
  esforcoDiaH?: number | undefined;
  feitoEm?: string | undefined;
  // dia em que o item foi posto pela primeira vez; os dias sem fazer contam a partir dele
  diaOriginal?: string | undefined;
  atualizadoEm: string;
}

export interface IntercorrenciaSemana
{
  id: string;
  descricao: string;
  horas: number;
  em: string;
  pessoa: string;
}

export interface AcaoQuartaItem
{
  status: 'encaminhado' | 'adiado' | 'cobrado';
  nota?: string | undefined;
  em: string;
}

export interface TratativaRetorno
{
  status: 'aberto' | 'resolvido' | 'arquivado';
  resposta?: string | undefined;
  atualizadoEm: string;
}

export interface JustificativaExcedente
{
  motivo?: string | undefined;
  impactados?: string[] | undefined;
  impactoTexto?: string | undefined;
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
  // links vivos interativos por PROJETO|semana (espelho ao vivo da gaveta Formatar PDF da Gestão)
  linksVivosSemana?: Record<string, ConfigLinkVivo>;
  // tratativas (resposta, resolvido, arquivado) por `${codigoLink}:${idResposta}`
  tratativasRetorno?: Record<string, TratativaRetorno>;
  // resumo executivo por projeto e semana, compartilhado pela sincronização geral
  resumosEmailSemana?: Record<string, ResumoEmailSemana>;
  // memória probabilística da semana, a mesma chave orbis-memoria-historica-semanas, agora na nuvem
  memoriaHistoricaSemanas?: Record<string, RegistroMemoriaSemana>;
}

export interface DemandaResumoSemana
{
  codigo: string;
  nota?: string;
}

export interface ResumoEmailSemana
{
  objetivo: string;
  necessidade: string;
  prerequisitosTexto?: string;
  bloqueiosTexto?: string;
  resultadoSemana?: string;
  prerequisitos: DemandaResumoSemana[];
  bloqueios: DemandaResumoSemana[];
  vinculadas: DemandaResumoSemana[];
  previsao: string;
  incluirFila: boolean;
  incluirPrazo: boolean;
  incluirCarga: boolean;
  incluirExcedente: boolean;
  incluirGraficoFila: boolean;
  incluirGraficoPrazo: boolean;
  atualizadoEm: string;
}

export interface ConfigLinkVivo
{
  codigo: string;
  ativo: boolean;
  projeto: string;
  semana: string;
  titulo: string;
  elaboradoPor: string;
  destinatario: string;
  situacao: 'no_prazo' | 'atencao' | 'em_risco' | 'personalizado';
  situacaoTexto: string;
  periodo: string;
  nota: string;
  destaques: string;
  partes: {
    fila: boolean;
    demandas: boolean;
    capacidade: boolean;
    graficos: boolean;
    categorias: boolean;
    movimentacoes: boolean;
  };
  atualizadoEm: string;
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

// DEV vazio de fábrica: sem projeto, pessoa, leitura, plano ou governança.
// É esse estado que não pode subir para o Firebase nem apagar o que já está no navegador.
export function estadoVazio(bruto: Partial<Dados>): boolean
{
  const d = completar(bruto);
  const projetos = (d.projetos ?? []).map((p) => p.toUpperCase()).filter((p) => p && p !== 'DEV');
  return !projetos.length
    && (d.prefixo || 'DEV').toUpperCase() === 'DEV'
    && !d.pessoas.length
    && !d.fotos.length
    && !d.registros.length
    && !d.planos.length
    && !d.riscos.length
    && !d.promessas.length
    && !Object.keys(d.relatorios).length
    && !Object.keys(d.controle).length
    && !Object.keys(d.governancaSemanal ?? {}).length
    && !d.listas.length
    && !d.fluxos.length
    && !d.vivos.length
    && !d.planilhas.length
    && !d.atas.length
    && !d.matrizes.length
    && !d.modelos.length
    && !d.marcasCalendario.length
    && !(d.identificacao.elaboradoPor ?? '').trim();
}

function maisCheio<T>(atual: T, outro: T): T
{
  return JSON.stringify(outro).length > JSON.stringify(atual).length ? outro : atual;
}

function unirPor<T>(base: T[], extra: T[], id: (item: T) => string): T[]
{
  const mapa = new Map<string, T>();
  for (const item of base) mapa.set(id(item), item);
  for (const item of extra)
  {
    const chaveItem = id(item);
    const atual = mapa.get(chaveItem);
    mapa.set(chaveItem, atual ? maisCheio(atual, item) : item);
  }
  return [...mapa.values()];
}

function unirMapa<T>(base: Record<string, T> | undefined, extra: Record<string, T> | undefined): Record<string, T>
{
  const saida: Record<string, T> = { ...(base ?? {}) };
  for (const [k, v] of Object.entries(extra ?? {}))
  {
    const atual = saida[k];
    saida[k] = atual === undefined ? v : maisCheio(atual, v);
  }
  return saida;
}

const chaveDaFoto = (f: Snapshot): string => (f.pasta && f.pasta.toUpperCase() !== 'DEV' ? `${f.pasta.toUpperCase()}__${f.data}` : f.data);

// no primeiro login deste navegador, o que existia só aqui entra na conta em vez de ser descartado
export function mesclarDados(remoto: Dados, local: Dados): Dados
{
  const r = completar(remoto);
  const l = completar(local);
  const prefixo = r.prefixo && r.prefixo.toUpperCase() !== 'DEV' ? r.prefixo : (l.prefixo || r.prefixo);
  return completar({
    ...r,
    prefixo,
    projetos: [...new Set([prefixo, r.prefixo, l.prefixo, ...(r.projetos ?? []), ...(l.projetos ?? [])].filter(Boolean))],
    pessoas: unirPor(r.pessoas, l.pessoas, (p) => p.id),
    fotos: unirPor(r.fotos, l.fotos, chaveDaFoto).sort((a, b) => a.data.localeCompare(b.data)),
    registros: unirPor(r.registros, l.registros, (item) => item.id).sort((a, b) => a.data.localeCompare(b.data) || a.criadoEm.localeCompare(b.criadoEm)),
    planos: unirPor(r.planos, l.planos, (p) => p.inicio),
    riscos: unirPor(r.riscos, l.riscos, (item) => item.id),
    promessas: unirPor(r.promessas, l.promessas, (item) => item.id),
    modelos: unirPor(r.modelos, l.modelos, (item) => item.id),
    listas: unirPor(r.listas, l.listas, (item) => item.id),
    fluxos: unirPor(r.fluxos, l.fluxos, (item) => item.id),
    vivos: unirPor(r.vivos, l.vivos, (item) => item.id),
    planilhas: unirPor(r.planilhas, l.planilhas, (item) => item.id),
    atas: unirPor(r.atas, l.atas, (item) => item.id),
    matrizes: unirPor(r.matrizes, l.matrizes, (item) => item.id),
    marcasCalendario: unirPor(r.marcasCalendario, l.marcasCalendario, (item) => item.id),
    controle: unirMapa(r.controle, l.controle),
    relatorios: unirMapa(r.relatorios, l.relatorios),
    governancaSemanal: Object.fromEntries([...new Set([...Object.keys(r.governancaSemanal ?? {}), ...Object.keys(l.governancaSemanal ?? {})])].map((semana) =>
    {
      const nuvem = r.governancaSemanal?.[semana] ?? {};
      const navegador = l.governancaSemanal?.[semana] ?? {};
      return [semana, {
        ...nuvem,
        ...navegador,
        extrato: navegador.extrato ?? nuvem.extrato,
        etapasPorItem: { ...nuvem.etapasPorItem, ...navegador.etapasPorItem },
        horasReaisPorItem: { ...nuvem.horasReaisPorItem, ...navegador.horasReaisPorItem },
        sinalizado48hPorItem: { ...nuvem.sinalizado48hPorItem, ...navegador.sinalizado48hPorItem },
        prazoAssumido: { ...nuvem.prazoAssumido, ...navegador.prazoAssumido },
        causaPorItem: { ...nuvem.causaPorItem, ...navegador.causaPorItem },
        fatiar: { ...nuvem.fatiar, ...navegador.fatiar },
        renegociacoes: { ...nuvem.renegociacoes, ...navegador.renegociacoes },
        fechamento: { ...nuvem.fechamento, ...navegador.fechamento },
        slotsDia: Object.fromEntries([...new Set([...Object.keys(nuvem.slotsDia ?? {}), ...Object.keys(navegador.slotsDia ?? {})])].map((id) =>
        {
          const a = nuvem.slotsDia?.[id];
          const b = navegador.slotsDia?.[id];
          return [id, !a || (b && b.atualizadoEm >= a.atualizadoEm) ? b! : a];
        })),
      }];
    })),
    anotacoesDemandas: unirMapa(r.anotacoesDemandas, l.anotacoesDemandas),
    filaManual: unirMapa(r.filaManual, l.filaManual),
    fluxo: { ...r.fluxo, ...l.fluxo, bufferPorPessoa: { ...r.fluxo?.bufferPorPessoa, ...l.fluxo?.bufferPorPessoa } },
    identificacao: {
      area: r.identificacao.area || l.identificacao.area,
      elaboradoPor: r.identificacao.elaboradoPor || l.identificacao.elaboradoPor,
      cargo: r.identificacao.cargo || l.identificacao.cargo,
      destinatario: r.identificacao.destinatario || l.identificacao.destinatario,
    },
    dicionario: (l.dicionario?.length ?? 0) > (r.dicionario?.length ?? 0) ? l.dicionario : r.dicionario,
    regrasDescarte: [...new Set([...(r.regrasDescarte ?? []), ...(l.regrasDescarte ?? [])])],
    origensPersonalizadas: [...new Set([...(r.origensPersonalizadas ?? []), ...(l.origensPersonalizadas ?? [])])],
    onboardingFeito: r.onboardingFeito || l.onboardingFeito,
    resumosEmailSemana: unirMapa(r.resumosEmailSemana, l.resumosEmailSemana),
  });
}

// a versão mais nova da nuvem substitui a deste navegador e a tela recarrega com ela
function receberDaNuvem(dados: Dados, quando: string, semDono: boolean): void
{
  const json = JSON.stringify(completar(dados));
  const mudou = json !== localStorage.getItem(chave());
  // o que havia só neste navegador, de uso sem conta, vira um backup baixado antes de ser trocado
  const local = lerLocal();
  if (semDono && mudou && !estadoVazio(local)) exportarJson(local);
  localStorage.setItem(chave(), json);
  marcarLocal(quando);
  if (mudou) location.reload();
}

// os dados que estavam aqui viram um arquivo de backup baixado neste computador antes de sair do navegador
function comecarVazia(): void
{
  const local = lerLocal();
  if (!estadoVazio(local)) exportarJson(local);
  localStorage.removeItem(chave());
  marcarLocal('');
  location.reload();
}

export function carregar(): Dados
{
  iniciarNuvem(receberDaNuvem, lerLocal, comecarVazia);
  return lerLocal();
}

function gravar(dados: Dados, forcar: boolean): void
{
  // leitor não grava nada, nem no navegador: a tela mostra o que o dono tem
  if (somenteLeitura()) return;
  // o boot da tela carrega o DEV vazio antes do Firestore. Esse estado não pode carimbar horário nem subir.
  if (!forcar && estadoVazio(dados))
  {
    if (!estadoVazio(lerLocal())) console.error('Save recusado: o estado vazio não substitui os dados já salvos neste navegador.');
    if (sincronizacaoAberta() || !estadoVazio(lerLocal())) return;
  }
  if (forcar) preferirLocalNaSync();
  const segurarHorario = !forcar && sincronizacaoAberta();
  // com a nuvem conectada, as imagens saem do navegador e ficam só nos documentos de imagem (o localStorage tem ~5 MB)
  const { leve, imagens } = nuvemPronta() ? separarImagens(dados, imagemConfirmada) : { leve: dados, imagens: new Map<string, string>() };
  const json = JSON.stringify(leve);
  if (json === localStorage.getItem(chave()))
  {
    // dados iguais, mas pode haver imagem nova esperando para subir; o backup forçado reenvia mesmo assim
    if (forcar) marcarLocal();
    if (imagens.size || forcar) agendarEnvio(leve, imagens);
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
  if (!segurarHorario) marcarLocal();
  agendarEnvio(leve, imagens);
}

const ouvintesSalvar = new Set<(dados: Dados) => void>();

export function aoSalvar(fn: (dados: Dados) => void): () => void
{
  ouvintesSalvar.add(fn);
  return () => ouvintesSalvar.delete(fn);
}

export function salvar(dados: Dados): void
{
  gravar(dados, false);
  for (const fn of ouvintesSalvar) fn(dados);
}

export async function salvarAgora(dados: Dados): Promise<void>
{
  salvar(dados);
  await enviarPendenteAgora();
}

// troca o estado local pelo arquivo e manda essa cópia para o Firebase, mesmo que a nuvem esteja mais nova
export async function restaurarBackup(dados: Dados): Promise<void>
{
  gravar(completar(dados), true);
  await enviarPendenteAgora();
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
