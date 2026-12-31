import { untrack } from 'svelte';
import { semAcento, type CardSnapshot, type Pessoa } from '@supervisao/core';
import { firebaseConfig } from '../firebaseConfig.ts';
import {
  chaveDoEspaco,
  esperarUsuario,
  espacoAtual,
  firebaseServicos,
  nuvem,
  somenteLeitura,
  textoDoErro,
  uidAtual,
} from '../nuvem.svelte.ts';
import { higienizarTextoPdf } from '../pdfHigiene.ts';
import { mesmoResponsavelDossie } from './agenteDecisao.ts';
import { AUTORA_DOSSIE } from './exportarPdfDossie.ts';
import {
  converterCardsSnapshotParaItensDossie,
  criarItensBaselineDevKitu,
  parseCsvAvantExpandido,
  recalcularItemDossie,
} from './parserAvantExpandido.ts';
import {
  ehParaTodos,
  EQUIPE_PADRAO_DEV,
  ORDEM_ONDAS_DOSSIE,
  PARAMETROS_SIMULACAO_PADRAO,
  type CampoAuditavelDossie,
  type CapacidadePessoaDossie,
  type DossieVivo,
  type HistoricoDossie,
  type ItemDossie,
  type LogAuditoriaDossie,
  type MudancaRevisaoDossie,
  type MudancasItemDossie,
  type NarrativaExecutivaDossie,
  type OndaDossie,
  type ParametrosSimulacao,
  type ResumoExecutivoDossie,
  type ResumoImportacaoAvant,
  type RevisaoDossie,
} from './typesDossie.ts';

const CHAVE_DOSSIES = 'orbisos-dossies-v1';
const CHAVE_REVISOES = 'orbisos-dossies-revisoes-v1';
const CHAVE_LOGS = 'orbisos-dossies-logs-v1';
const DEBOUNCE_AUTOSAVE_MS = 1000;

export function gerarUuidDossie(): string
{
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
  {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) =>
  {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function clonar<T>(valor: T): T
{
  return JSON.parse(JSON.stringify(valor)) as T;
}

function limparTexto(texto: string | undefined): string
{
  return higienizarTextoPdf((texto ?? '').trim());
}

function slugDossie(projeto: string, periodo: string): string
{
  const mes = periodo.toLocaleLowerCase('pt-BR').match(/jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez/)?.[0] ?? 'periodo';
  const ano = periodo.match(/\d{2,4}/)?.[0]?.slice(-2) ?? '26';
  const base = semAcento(`${projeto}-${mes}-${ano}`).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return base || 'dossie';
}

function lerJsonLocal<T>(chaveBase: string, padrao: T): T
{
  if (typeof localStorage === 'undefined') return padrao;
  try
  {
    const bruto = localStorage.getItem(chaveDoEspaco(chaveBase));
    if (!bruto) return padrao;
    return JSON.parse(bruto) as T;
  }
  catch
  {
    return padrao;
  }
}

function gravarJsonLocal<T>(chaveBase: string, valor: T): void
{
  if (typeof localStorage === 'undefined') return;
  try
  {
    localStorage.setItem(chaveDoEspaco(chaveBase), JSON.stringify(valor));
  }
  catch
  {
    // armazenamento local indisponivel ou cheio
  }
}

function autorAtual(): string
{
  return limparTexto(nuvem.nome || nuvem.email || 'Supervisão');
}

async function obterRaizNuvem(): Promise<string | undefined>
{
  if (!firebaseConfig.apiKey || nuvem.estado === 'desligada') return undefined;
  const espaco = espacoAtual();
  if (espaco) return espaco;
  const atual = uidAtual();
  if (atual) return atual;
  return await esperarUsuario().catch(() => undefined);
}

function lerMapaDossiesLocal(): Record<string, DossieVivo>
{
  return lerJsonLocal<Record<string, DossieVivo>>(CHAVE_DOSSIES, {});
}

function gravarDossieLocal(dossie: DossieVivo): void
{
  const mapa = lerMapaDossiesLocal();
  mapa[dossie.id] = clonar(dossie);
  gravarJsonLocal(CHAVE_DOSSIES, mapa);
}

function removerDossieLocal(id: string): void
{
  const mapa = lerMapaDossiesLocal();
  delete mapa[id];
  gravarJsonLocal(CHAVE_DOSSIES, mapa);
}

function lerRevisoesLocais(dossieId: string): RevisaoDossie[]
{
  const mapa = lerJsonLocal<Record<string, RevisaoDossie[]>>(CHAVE_REVISOES, {});
  return [...(mapa[dossieId] ?? [])].sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
}

function gravarRevisaoLocal(revisao: RevisaoDossie): void
{
  const mapa = lerJsonLocal<Record<string, RevisaoDossie[]>>(CHAVE_REVISOES, {});
  const atuais = (mapa[revisao.dossieId] ?? []).filter((r) => r.id !== revisao.id);
  atuais.unshift(clonar(revisao));
  mapa[revisao.dossieId] = atuais;
  gravarJsonLocal(CHAVE_REVISOES, mapa);
}

function lerLogsLocais(dossieId: string): LogAuditoriaDossie[]
{
  const mapa = lerJsonLocal<Record<string, LogAuditoriaDossie[]>>(CHAVE_LOGS, {});
  return [...(mapa[dossieId] ?? [])].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

function gravarLogsLocais(dossieId: string, novos: LogAuditoriaDossie[]): void
{
  if (!novos.length) return;
  const mapa = lerJsonLocal<Record<string, LogAuditoriaDossie[]>>(CHAVE_LOGS, {});
  const existentes = mapa[dossieId] ?? [];
  const porId = new Map(existentes.map((l) => [l.id, l]));
  for (const log of novos) porId.set(log.id, clonar(log));
  mapa[dossieId] = [...porId.values()]
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, 300);
  gravarJsonLocal(CHAVE_LOGS, mapa);
}

function proximaVersao(atual: string, jaTemRevisoes: boolean): string
{
  if (!jaTemRevisoes && (!atual || atual === 'v0.1' || atual === 'rascunho')) return 'v1.0';
  const match = atual.match(/^v?(\d+)\.(\d+)$/i);
  if (!match) return 'v1.0';
  const major = Number(match[1]);
  const minor = Number(match[2]);
  return `v${major}.${minor + 1}`;
}

function calcularMudancasEntreSnapshots(anterior: DossieVivo | undefined, atual: DossieVivo): MudancaRevisaoDossie[]
{
  if (!anterior) return [];
  const mudancas: MudancaRevisaoDossie[] = [];
  const codigos = new Set([...Object.keys(anterior.itens), ...Object.keys(atual.itens)]);

  for (const codigo of [...codigos].sort())
  {
    const antes = anterior.itens[codigo];
    const depois = atual.itens[codigo];
    if (!antes && depois)
    {
      mudancas.push({ codigo, campo: 'item', antes: 'Ausente', depois: `Incluído em ${depois.onda}` });
      continue;
    }
    if (antes && !depois)
    {
      mudancas.push({ codigo, campo: 'item', antes: `Em ${antes.onda}`, depois: 'Removido' });
      continue;
    }
    if (!antes || !depois) continue;

    if (antes.onda !== depois.onda)
    {
      mudancas.push({ codigo, campo: 'onda', antes: antes.onda, depois: depois.onda });
    }
    if ((antes.vencimento ?? '') !== (depois.vencimento ?? ''))
    {
      mudancas.push({ codigo, campo: 'vencimento', antes: antes.vencimento || 'Sem data', depois: depois.vencimento || 'Sem data' });
    }
    if ((antes.inicio ?? '') !== (depois.inicio ?? ''))
    {
      mudancas.push({ codigo, campo: 'inicio', antes: antes.inicio || 'Sem data', depois: depois.inicio || 'Sem data' });
    }
    if ((antes.responsavel ?? '') !== (depois.responsavel ?? ''))
    {
      mudancas.push({ codigo, campo: 'responsavel', antes: antes.responsavel || 'Sem responsável', depois: depois.responsavel || 'Sem responsável' });
    }
    if ((antes.horasNominais ?? 0) !== (depois.horasNominais ?? 0))
    {
      mudancas.push({
        codigo,
        campo: 'horasNominais',
        antes: antes.horasNominais !== undefined ? `${antes.horasNominais}h` : 'Sem estimativa',
        depois: depois.horasNominais !== undefined ? `${depois.horasNominais}h` : 'Sem estimativa',
      });
    }
    if ((antes.notaDecisao ?? '') !== (depois.notaDecisao ?? ''))
    {
      mudancas.push({
        codigo,
        campo: 'notaDecisao',
        antes: antes.notaDecisao || 'Sem nota',
        depois: depois.notaDecisao || 'Sem nota',
      });
    }
  }
  return mudancas;
}

function resumirMudancasTexto(mudancas: MudancaRevisaoDossie[], versaoAnterior: string | undefined): string
{
  if (!versaoAnterior) return 'Versão inicial congelada para alinhamento executivo.';
  if (!mudancas.length) return `Sem alterações de escopo em relação à versão ${versaoAnterior}.`;
  const trocasOnda = mudancas.filter((m) => m.campo === 'onda').length;
  const trocasData = mudancas.filter((m) => m.campo === 'vencimento' || m.campo === 'inicio').length;
  const trocasDono = mudancas.filter((m) => m.campo === 'responsavel').length;
  const partes: string[] = [];
  if (trocasOnda) partes.push(`${trocasOnda} troca(s) de faixa`);
  if (trocasData) partes.push(`${trocasData} ajuste(s) de prazo`);
  if (trocasDono) partes.push(`${trocasDono} redistribuição(ões) de responsável`);
  const outras = mudancas.length - trocasOnda - trocasData - trocasDono;
  if (outras > 0) partes.push(`${outras} outro(s) ajuste(s)`);
  return limparTexto(`Em relação à ${versaoAnterior}: ${partes.join(', ')}.`);
}

function sincronizarEquipeComItens(
  equipeBase: CapacidadePessoaDossie[],
  mapaItens: Record<string, ItemDossie>,
): CapacidadePessoaDossie[]
{
  const resultado = clonar(equipeBase);
  for (const item of Object.values(mapaItens))
  {
    const nome = limparTexto(item.responsavel);
    if (!nome || ehParaTodos(nome)) continue;
    const jaExiste = resultado.some((p) => mesmoResponsavelDossie(nome, p.nome));
    if (!jaExiste)
    {
      const idBase = semAcento(nome).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || gerarUuidDossie();
      resultado.push({
        id: idBase,
        nome,
        horasSemanais: 40,
      });
    }
  }
  return resultado;
}

function recalcularTodosItens(dossie: DossieVivo): DossieVivo
{
  const itensAtualizados: Record<string, ItemDossie> = {};
  for (const [codigo, item] of Object.entries(dossie.itens))
  {
    itensAtualizados[codigo] = recalcularItemDossie(item, dossie.parametros, dossie.dataReferencia);
  }
  return { ...dossie, itens: itensAtualizados };
}

function mesclarCamposEmFoco(remoto: DossieVivo, local: DossieVivo, camposEmFoco: Set<string>): DossieVivo
{
  if (!camposEmFoco.size) return remoto;
  const resultado = clonar(remoto);

  if (camposEmFoco.has('titulo')) resultado.titulo = local.titulo;
  if (camposEmFoco.has('parametros')) resultado.parametros = clonar(local.parametros);
  if (camposEmFoco.has('narrativa.abertura')) resultado.narrativaExecutiva.abertura = local.narrativaExecutiva.abertura;
  if (camposEmFoco.has('narrativa.resumoCenarioEditado')) resultado.narrativaExecutiva.resumoCenarioEditado = local.narrativaExecutiva.resumoCenarioEditado;
  if (camposEmFoco.has('narrativa.gargalosEditados') && local.narrativaExecutiva.gargalosEditados)
  {
    resultado.narrativaExecutiva.gargalosEditados = [...local.narrativaExecutiva.gargalosEditados];
  }
  if (camposEmFoco.has('narrativa.planoAcaoEditado') && local.narrativaExecutiva.planoAcaoEditado)
  {
    resultado.narrativaExecutiva.planoAcaoEditado = [...local.narrativaExecutiva.planoAcaoEditado];
  }
  if (camposEmFoco.has('narrativa.observacoesGestao'))
  {
    resultado.narrativaExecutiva.observacoesGestao = local.narrativaExecutiva.observacoesGestao;
  }

  for (const chave of camposEmFoco)
  {
    if (!chave.startsWith('item.')) continue;
    const [, codigo, campo] = chave.split('.');
    if (!codigo || !campo) continue;
    const itemLocal = local.itens[codigo];
    const itemRemoto = resultado.itens[codigo];
    if (!itemLocal || !itemRemoto) continue;
    if (campo === 'onda') itemRemoto.onda = itemLocal.onda;
    else if (campo === 'responsavel') itemRemoto.responsavel = itemLocal.responsavel;
    else if (campo === 'inicio') itemRemoto.inicio = itemLocal.inicio;
    else if (campo === 'vencimento') itemRemoto.vencimento = itemLocal.vencimento;
    else if (campo === 'horasNominais') itemRemoto.horasNominais = itemLocal.horasNominais;
    else if (campo === 'notaDecisao') itemRemoto.notaDecisao = itemLocal.notaDecisao;
    else if (campo === 'situacao')
    {
      itemRemoto.situacao = itemLocal.situacao;
      itemRemoto.concluida = itemLocal.concluida;
    }
    else if (campo === 'prioridadeManual') itemRemoto.prioridadeManual = itemLocal.prioridadeManual;
    else if (campo === 'complexidadeManual') itemRemoto.complexidadeManual = itemLocal.complexidadeManual;
    resultado.itens[codigo] = recalcularItemDossie(itemRemoto, resultado.parametros, resultado.dataReferencia);
  }

  return resultado;
}

export interface EstadoStoreDossie
{
  ativo: DossieVivo | undefined;
  revisoes: RevisaoDossie[];
  logs: LogAuditoriaDossie[];
  carregando: boolean;
  salvando: boolean;
  sincronizadoNuvem: boolean;
  origemDados: 'local' | 'nuvem';
  erro: string | undefined;
  ultimoSalvamento: string | undefined;
  possuiMudancasPendentes: boolean;
}

class StoreDossieVivo
{
  estado = $state<EstadoStoreDossie>({
    ativo: undefined,
    revisoes: [],
    logs: [],
    carregando: false,
    salvando: false,
    sincronizadoNuvem: false,
    origemDados: 'local',
    erro: undefined,
    ultimoSalvamento: undefined,
    possuiMudancasPendentes: false,
  });

  itensOrdenados = $derived.by(() =>
  {
    const doc = this.estado.ativo;
    if (!doc) return [] as ItemDossie[];
    const ordemOnda = new Map(ORDEM_ONDAS_DOSSIE.map((onda, idx) => [onda, idx]));
    const ordemCodigo = new Map(doc.ordemCodigos.map((c, idx) => [c, idx]));
    return Object.values(doc.itens).sort((a, b) =>
    {
      const oa = ordemOnda.get(a.onda) ?? 99;
      const ob = ordemOnda.get(b.onda) ?? 99;
      if (oa !== ob) return oa - ob;
      const va = a.vencimento ?? '9999-12-31';
      const vb = b.vencimento ?? '9999-12-31';
      if (va !== vb) return va.localeCompare(vb);
      return (ordemCodigo.get(a.codigo) ?? 9999) - (ordemCodigo.get(b.codigo) ?? 9999);
    });
  });

  itensPorOnda = $derived.by(() =>
  {
    const grupos: Record<OndaDossie, ItemDossie[]> = {
      estabilizacao: [],
      dezembro: [],
      espera: [],
      janeiro: [],
      pausado_p2: [],
    };
    for (const item of this.itensOrdenados) grupos[item.onda].push(item);
    return grupos;
  });

  private unsubscribeSnapshot: (() => void) | undefined;
  private timerAutosave: ReturnType<typeof setTimeout> | undefined;
  private logsPendentes: LogAuditoriaDossie[] = [];
  private camposEmFoco = new Set<string>();
  private conectadoId: string | undefined;

  marcarCampoEmFoco(chaveCampo: string): void
  {
    this.camposEmFoco.add(chaveCampo);
  }

  liberarCampoEmFoco(chaveCampo: string): void
  {
    this.camposEmFoco.delete(chaveCampo);
  }

  desconectarDossie(): void
  {
    if (this.unsubscribeSnapshot)
    {
      this.unsubscribeSnapshot();
      this.unsubscribeSnapshot = undefined;
    }
    this.conectadoId = undefined;
    this.camposEmFoco.clear();
  }

  async listarDossiesSalvos(): Promise<DossieVivo[]>
  {
    const porId = new Map<string, DossieVivo>(
      Object.entries(lerMapaDossiesLocal()),
    );
    const raiz = await obterRaizNuvem();
    if (raiz)
    {
      try
      {
        const { fs, banco } = await firebaseServicos();
        const snap = await fs.getDocs(fs.collection(banco, 'usuarios', raiz, 'dossies'));
        for (const documento of snap.docs)
        {
          const remoto = documento.data() as DossieVivo;
          const local = porId.get(remoto.id);
          if (!local || remoto.updatedAt >= local.updatedAt)
          {
            porId.set(remoto.id, remoto);
            gravarDossieLocal(remoto);
          }
        }
      }
      catch (e)
      {
        this.estado.erro = textoDoErro(e);
      }
    }
    return [...porId.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async criarNovoDossie(opcoes: {
    titulo?: string;
    periodo?: string;
    projeto?: string;
    dataReferencia?: string;
    parametros?: ParametrosSimulacao;
    equipe?: CapacidadePessoaDossie[];
    csvTexto?: string;
    cardsSnapshot?: CardSnapshot[];
    pessoasProjeto?: Pessoa[];
    usarBaselineDevKitu?: boolean;
  } = {}): Promise<{ dossie: DossieVivo; resumoImportacao?: ResumoImportacaoAvant }>
  {
    const agora = new Date().toISOString();
    const parametros = clonar(opcoes.parametros ?? PARAMETROS_SIMULACAO_PADRAO);
    const dataReferencia = opcoes.dataReferencia ?? '2026-12-10';
    const projeto = limparTexto(opcoes.projeto) || 'DEV/KITU';
    const periodo = limparTexto(opcoes.periodo) || 'Dez/26 e Jan/27';
    const slugBase = slugDossie(projeto, periodo);
    const idsExistentes = new Set((await this.listarDossiesSalvos()).map((d) => d.id));
    let id = slugBase;
    for (let sufixo = 2; idsExistentes.has(id); sufixo++) id = `${slugBase}-${sufixo}`;

    let mapaItens: Record<string, ItemDossie> = {};
    let ordemCodigos: string[] = [];
    let resumoImportacao: ResumoImportacaoAvant | undefined;
    let historico: HistoricoDossie | undefined;

    if (opcoes.csvTexto && opcoes.csvTexto.trim())
    {
      const parsed = parseCsvAvantExpandido(opcoes.csvTexto, {
        prefixo: projeto.split('/')[0] || 'DEV',
        parametros,
        dataReferencia,
      });
      mapaItens = parsed.mapaItens;
      ordemCodigos = parsed.ordemCodigos;
      resumoImportacao = parsed.resumo;
      historico = parsed.historico;
    }
    else if (opcoes.cardsSnapshot && opcoes.cardsSnapshot.length)
    {
      const convertido = converterCardsSnapshotParaItensDossie(opcoes.cardsSnapshot, opcoes.pessoasProjeto ?? [], {
        prefixo: projeto.split('/')[0] || 'DEV',
        parametros,
        dataReferencia,
      });
      mapaItens = convertido.mapaItens;
      ordemCodigos = convertido.ordemCodigos;
      historico = convertido.historico;
    }
    else if (opcoes.usarBaselineDevKitu ?? true)
    {
      const baseline = criarItensBaselineDevKitu(parametros);
      mapaItens = baseline.mapaItens;
      ordemCodigos = baseline.ordemCodigos;
    }

    const equipeInicial: CapacidadePessoaDossie[] = opcoes.equipe?.length
      ? clonar(opcoes.equipe)
      : opcoes.pessoasProjeto?.length
        ? opcoes.pessoasProjeto.map((p) => ({
            id: p.id,
            nome: limparTexto(p.nome),
            horasSemanais: p.capacidadeHorasSemana || 40,
          }))
        : clonar(EQUIPE_PADRAO_DEV);
    const equipe = sincronizarEquipeComItens(equipeInicial, mapaItens);

    const narrativaExecutiva: NarrativaExecutivaDossie = {
      abertura: 'Documento vivo para alinhamento de entregas, capacidade da equipe e combinados de prazo.',
    };

    const dossie: DossieVivo = {
      id,
      titulo: limparTexto(opcoes.titulo) || `Dossiê Executivo ${projeto}`,
      periodo,
      projeto,
      dataReferencia,
      versaoAtual: 'v0.1',
      rotuloVersaoAtual: 'Rascunho em preparação',
      parametros,
      narrativaExecutiva,
      equipe,
      ...(historico ? { historico } : {}),
      itens: mapaItens,
      ordemCodigos,
      criadoEm: agora,
      updatedAt: agora,
      updatedBy: autorAtual(),
    };

    gravarDossieLocal(dossie);
    this.estado.ativo = clonar(dossie);
    this.estado.revisoes = [];
    this.estado.logs = [];

    const raiz = await obterRaizNuvem();
    if (raiz && !somenteLeitura())
    {
      try
      {
        const { fs, banco } = await firebaseServicos();
        await fs.setDoc(fs.doc(banco, 'usuarios', raiz, 'dossies', id), clonar(dossie));
        this.estado.sincronizadoNuvem = true;
        this.estado.origemDados = 'nuvem';
        this.estado.ultimoSalvamento = agora;
      }
      catch (e)
      {
        this.estado.erro = textoDoErro(e);
      }
    }

    return { dossie, ...(resumoImportacao ? { resumoImportacao } : {}) };
  }

  async excluirDossie(id: string): Promise<void>
  {
    if (this.conectadoId === id) this.desconectarDossie();
    removerDossieLocal(id);
    if (this.estado.ativo?.id === id)
    {
      this.estado.ativo = undefined;
      this.estado.revisoes = [];
      this.estado.logs = [];
    }

    const raiz = await obterRaizNuvem();
    if (!raiz || somenteLeitura()) return;

    try
    {
      const { fs, banco } = await firebaseServicos();
      const [revs, logs] = await Promise.all([
        fs.getDocs(fs.collection(banco, 'usuarios', raiz, 'dossies', id, 'revisions')),
        fs.getDocs(fs.collection(banco, 'usuarios', raiz, 'dossies', id, 'auditLogs')),
      ]);
      const refs = [...revs.docs.map((d) => d.ref), ...logs.docs.map((d) => d.ref), fs.doc(banco, 'usuarios', raiz, 'dossies', id)];
      for (let i = 0; i < refs.length; i += 400)
      {
        const lote = fs.writeBatch(banco);
        for (const ref of refs.slice(i, i + 400)) lote.delete(ref);
        await lote.commit();
      }
    }
    catch (e)
    {
      this.estado.erro = textoDoErro(e);
    }
  }

  async conectarDossie(dossieId: string): Promise<() => void>
  {
    this.desconectarDossie();
    // untrack: quem conecta é um $effect, e ler o dossiê aqui faria a tela reconectar a cada edição
    if (untrack(() => this.estado.ativo?.id) !== dossieId) this.estado.possuiMudancasPendentes = false;
    this.conectadoId = dossieId;
    this.estado.carregando = true;
    this.estado.erro = undefined;

    const local = lerMapaDossiesLocal()[dossieId];
    if (local)
    {
      this.estado.ativo = clonar(local);
      this.estado.origemDados = 'local';
    }
    this.estado.revisoes = lerRevisoesLocais(dossieId);
    this.estado.logs = lerLogsLocais(dossieId);

    const raiz = await obterRaizNuvem();
    if (!raiz)
    {
      this.estado.carregando = false;
      this.estado.sincronizadoNuvem = false;
      return () => this.desconectarDossie();
    }

    try
    {
      const { fs, banco } = await firebaseServicos();
      const docRef = fs.doc(banco, 'usuarios', raiz, 'dossies', dossieId);
      const unsub = fs.onSnapshot(
        docRef,
        { includeMetadataChanges: true },
        (snapshot) =>
        {
          this.estado.carregando = false;
          // Ignora eco otimista local enquanto gravacao ainda nao confirmou no servidor
          if (snapshot.metadata.hasPendingWrites) return;
          if (!snapshot.exists()) return;

          const remoto = snapshot.data() as DossieVivo;
          const ativoAtual = this.estado.ativo;

          // Edição local ainda não gravada prevalece: aplicar o servidor aqui devolveria o card ao lugar antigo
          if (ativoAtual?.id === dossieId && (this.estado.possuiMudancasPendentes || this.estado.salvando)) return;

          if (ativoAtual?.id === dossieId && this.camposEmFoco.size > 0)
          {
            const mesclado = mesclarCamposEmFoco(remoto, ativoAtual, this.camposEmFoco);
            this.estado.ativo = mesclado;
            gravarDossieLocal(mesclado);
          }
          else
          {
            this.estado.ativo = remoto;
            gravarDossieLocal(remoto);
          }
          this.estado.sincronizadoNuvem = true;
          this.estado.origemDados = 'nuvem';
        },
        (erro) =>
        {
          this.estado.carregando = false;
          this.estado.erro = textoDoErro(erro);
        },
      );

      this.unsubscribeSnapshot = unsub;
      void this.carregarRevisoes(dossieId);
      void this.carregarLogsAuditoria(dossieId);
      return () => this.desconectarDossie();
    }
    catch (e)
    {
      this.estado.carregando = false;
      this.estado.erro = textoDoErro(e);
      return () => this.desconectarDossie();
    }
  }

  private registrarLog(
    campo: CampoAuditavelDossie,
    antes: string,
    depois: string,
    opcoes: { cardId?: string; justificativa?: string } = {},
  ): void
  {
    const doc = this.estado.ativo;
    if (!doc || antes === depois) return;
    const log: LogAuditoriaDossie = {
      id: gerarUuidDossie(),
      dossieId: doc.id,
      ...(opcoes.cardId ? { cardId: opcoes.cardId } : {}),
      campo,
      antes: limparTexto(antes),
      depois: limparTexto(depois),
      ...(opcoes.justificativa ? { justificativa: limparTexto(opcoes.justificativa) } : {}),
      autor: autorAtual(),
      timestamp: new Date().toISOString(),
    };
    this.logsPendentes.push(log);
    this.estado.logs = [log, ...this.estado.logs].slice(0, 300);
    gravarLogsLocais(doc.id, [log]);
  }

  private agendarAutosave(): void
  {
    const doc = this.estado.ativo;
    if (!doc) return;
    doc.updatedAt = new Date().toISOString();
    doc.updatedBy = autorAtual();
    gravarDossieLocal(doc);
    this.estado.possuiMudancasPendentes = true;

    if (somenteLeitura() || !firebaseConfig.apiKey || nuvem.estado === 'desligada')
    {
      this.estado.possuiMudancasPendentes = false;
      this.estado.ultimoSalvamento = doc.updatedAt;
      return;
    }

    if (this.timerAutosave) clearTimeout(this.timerAutosave);
    this.timerAutosave = setTimeout(() =>
    {
      this.timerAutosave = undefined;
      void this.salvarPendenteAgora();
    }, DEBOUNCE_AUTOSAVE_MS);
  }

  async salvarPendenteAgora(): Promise<void>
  {
    if (this.timerAutosave)
    {
      clearTimeout(this.timerAutosave);
      this.timerAutosave = undefined;
    }
    const doc = this.estado.ativo;
    if (!doc) return;

    gravarDossieLocal(doc);
    const raiz = await obterRaizNuvem();
    if (!raiz || somenteLeitura())
    {
      this.estado.possuiMudancasPendentes = false;
      this.estado.ultimoSalvamento = new Date().toISOString();
      return;
    }

    const logsParaEnviar = [...this.logsPendentes];
    this.logsPendentes = [];
    this.estado.salvando = true;
    this.estado.erro = undefined;

    try
    {
      const { fs, banco } = await firebaseServicos();
      const lote = fs.writeBatch(banco);
      lote.set(fs.doc(banco, 'usuarios', raiz, 'dossies', doc.id), clonar(doc));
      for (const log of logsParaEnviar.slice(0, 350))
      {
        lote.set(fs.doc(banco, 'usuarios', raiz, 'dossies', doc.id, 'auditLogs', log.id), clonar(log));
      }
      await lote.commit();
      this.estado.sincronizadoNuvem = true;
      // Se houve nova edição durante o envio, o próximo autosave ainda está agendado
      this.estado.possuiMudancasPendentes = this.timerAutosave !== undefined;
      this.estado.ultimoSalvamento = new Date().toISOString();
    }
    catch (e)
    {
      this.logsPendentes = [...logsParaEnviar, ...this.logsPendentes];
      this.estado.erro = textoDoErro(e);
    }
    finally
    {
      this.estado.salvando = false;
    }
  }

  atualizarTituloDossie(titulo: string): void
  {
    const doc = this.estado.ativo;
    if (!doc || somenteLeitura()) return;
    const limpo = limparTexto(titulo);
    if (!limpo || limpo === doc.titulo) return;
    this.registrarLog('titulo', doc.titulo, limpo);
    doc.titulo = limpo;
    this.agendarAutosave();
  }

  atualizarParametrosSimulacao(parcial: Partial<ParametrosSimulacao>): void
  {
    const doc = this.estado.ativo;
    if (!doc || somenteLeitura()) return;
    const antes = JSON.stringify(doc.parametros);
    const novos: ParametrosSimulacao = {
      ...doc.parametros,
      ...parcial,
    };
    const depois = JSON.stringify(novos);
    if (antes === depois) return;
    this.registrarLog('parametros', antes, depois);
    doc.parametros = novos;
    const recalculado = recalcularTodosItens(doc);
    doc.itens = recalculado.itens;
    this.agendarAutosave();
  }

  atualizarDataReferencia(dataReferencia: string): void
  {
    const doc = this.estado.ativo;
    if (!doc || somenteLeitura() || !/^\d{4}-\d{2}-\d{2}$/.test(dataReferencia) || dataReferencia === doc.dataReferencia) return;
    this.registrarLog('parametros', doc.dataReferencia, dataReferencia, { justificativa: 'Data base da simulação alterada.' });
    doc.dataReferencia = dataReferencia;
    const recalculado = recalcularTodosItens(doc);
    doc.itens = recalculado.itens;
    this.agendarAutosave();
  }

  atualizarNarrativaDossie(parcial: Partial<NarrativaExecutivaDossie>): void
  {
    const doc = this.estado.ativo;
    if (!doc || somenteLeitura()) return;
    const higienizada: NarrativaExecutivaDossie = {
      ...doc.narrativaExecutiva,
      ...parcial,
      abertura: limparTexto(parcial.abertura ?? doc.narrativaExecutiva.abertura),
    };
    if (parcial.resumoCenarioEditado !== undefined)
    {
      higienizada.resumoCenarioEditado = limparTexto(parcial.resumoCenarioEditado);
    }
    if (parcial.gargalosEditados !== undefined)
    {
      higienizada.gargalosEditados = parcial.gargalosEditados.map((g) => limparTexto(g)).filter(Boolean);
    }
    if (parcial.planoAcaoEditado !== undefined)
    {
      higienizada.planoAcaoEditado = parcial.planoAcaoEditado.map((p) => limparTexto(p)).filter(Boolean);
    }
    if (parcial.observacoesGestao !== undefined)
    {
      higienizada.observacoesGestao = limparTexto(parcial.observacoesGestao);
    }
    if (parcial.diretrizesSupervisao !== undefined)
    {
      higienizada.diretrizesSupervisao = limparTexto(parcial.diretrizesSupervisao);
    }
    doc.narrativaExecutiva = higienizada;
    this.agendarAutosave();
  }

  atualizarResumoExecutivoDossie(resumo: ResumoExecutivoDossie): void
  {
    const doc = this.estado.ativo;
    if (!doc || somenteLeitura()) return;
    const higienizado: ResumoExecutivoDossie = {
      resumoDireto: limparTexto(resumo.resumoDireto).replace(/[—–]/g, '-'),
      confirmacoesGestao: resumo.confirmacoesGestao.map((linha) => limparTexto(linha).replace(/[—–]/g, '-')).filter(Boolean),
      ...(resumo.ocultarConfirmacoesPdf ? { ocultarConfirmacoesPdf: true } : {}),
      regrasOperacao: {
        protecao: resumo.regrasOperacao.protecao.map((linha) => limparTexto(linha).replace(/[—–]/g, '-')).filter(Boolean),
        suporteAlinhamento: resumo.regrasOperacao.suporteAlinhamento.map((linha) => limparTexto(linha).replace(/[—–]/g, '-')).filter(Boolean),
      },
      atualizadoManualmente: resumo.atualizadoManualmente,
    };
    const antes = JSON.stringify(doc.resumoExecutivo ?? {});
    const depois = JSON.stringify(higienizado);
    if (antes === depois) return;
    this.registrarLog('narrativa', antes, depois, { justificativa: 'Resumo executivo do dossiê atualizado.' });
    doc.resumoExecutivo = higienizado;
    this.agendarAutosave();
  }

  atualizarItemDossie(
    codigo: string,
    mudancas: MudancasItemDossie,
    justificativa?: string,
  ): void
  {
    const doc = this.estado.ativo;
    if (!doc || somenteLeitura()) return;
    const atual = doc.itens[codigo];
    if (!atual) return;

    if (mudancas.onda !== undefined && mudancas.onda !== atual.onda)
    {
      this.registrarLog('onda', atual.onda, mudancas.onda, { cardId: codigo, ...(justificativa ? { justificativa } : {}) });
    }
    if (mudancas.inicio !== undefined && mudancas.inicio !== (atual.inicio ?? ''))
    {
      this.registrarLog('inicio', atual.inicio ?? '', mudancas.inicio, { cardId: codigo, ...(justificativa ? { justificativa } : {}) });
    }
    if (mudancas.vencimento !== undefined && mudancas.vencimento !== (atual.vencimento ?? ''))
    {
      this.registrarLog('vencimento', atual.vencimento ?? '', mudancas.vencimento, { cardId: codigo, ...(justificativa ? { justificativa } : {}) });
    }
    if (mudancas.responsavel !== undefined && limparTexto(mudancas.responsavel) !== atual.responsavel)
    {
      this.registrarLog('responsavel', atual.responsavel || 'Sem responsável', limparTexto(mudancas.responsavel) || 'Sem responsável', { cardId: codigo, ...(justificativa ? { justificativa } : {}) });
    }
    if (mudancas.horasNominais !== undefined && mudancas.horasNominais !== atual.horasNominais)
    {
      this.registrarLog(
        'horasNominais',
        atual.horasNominais !== undefined ? `${atual.horasNominais}h` : 'Sem estimativa',
        mudancas.horasNominais !== undefined ? `${mudancas.horasNominais}h` : 'Sem estimativa',
        { cardId: codigo, ...(justificativa ? { justificativa } : {}) },
      );
    }
    if (mudancas.notaDecisao !== undefined && limparTexto(mudancas.notaDecisao) !== (atual.notaDecisao ?? ''))
    {
      this.registrarLog('notaDecisao', atual.notaDecisao ?? '', limparTexto(mudancas.notaDecisao), { cardId: codigo, ...(justificativa ? { justificativa } : {}) });
    }

    const mesclado = this.mesclarMudancasItem(atual, mudancas);
    doc.itens[codigo] = recalcularItemDossie(mesclado, doc.parametros, doc.dataReferencia);
    this.agendarAutosave();
  }

  private mesclarMudancasItem(atual: ItemDossie, mudancas: MudancasItemDossie): ItemDossie
  {
    const mesclado: ItemDossie = {
      ...atual,
      ...mudancas,
      ...(mudancas.horasNominais !== undefined ? { origemHoras: mudancas.origemHoras ?? 'informada' } : {}),
    };
    if (mudancas.situacao !== undefined)
    {
      mesclado.situacao = mudancas.situacao;
      mesclado.concluida = mudancas.situacao === 'concluida';
      if (mudancas.situacao === 'concluida') mesclado.statusOriginal = 'Concluído';
      else if (mudancas.situacao === 'prorrogada') mesclado.statusOriginal = 'Prorrogado';
      else if (mudancas.situacao === 'cancelada') mesclado.statusOriginal = 'Cancelado';
      else if (/conclu|cancel|prorrog/i.test(atual.statusOriginal)) mesclado.statusOriginal = 'Em andamento';
    }
    else if (mudancas.concluida === true)
    {
      mesclado.situacao = 'concluida';
      mesclado.concluida = true;
      mesclado.statusOriginal = 'Concluído';
    }
    else if (mudancas.concluida === false)
    {
      mesclado.situacao = 'ativa';
      mesclado.concluida = false;
      if (/conclu|cancel|prorrog/i.test(atual.statusOriginal)) mesclado.statusOriginal = 'Em andamento';
    }
    if (mudancas.vencimento !== undefined && atual.vencimento && atual.vencimento !== mudancas.vencimento) mesclado.vencimentoOriginal ??= atual.vencimento;
    if (mudancas.inicio === '') delete mesclado.inicio;
    if (mudancas.vencimento === '') delete mesclado.vencimento;
    if (mudancas.notaDecisao === '') delete mesclado.notaDecisao;
    if (mudancas.textoPdf === '') delete mesclado.textoPdf;
    return mesclado;
  }

  aplicarLoteItensDossie(
    mutacoes: Array<{
      codigo: string;
      mudancas: MudancasItemDossie;
    }>,
    justificativa: string,
  ): Record<string, ItemDossie>
  {
    const doc = this.estado.ativo;
    if (!doc || somenteLeitura() || !mutacoes.length) return {};

    const backupItens: Record<string, ItemDossie> = {};
    for (const mut of mutacoes)
    {
      const atual = doc.itens[mut.codigo];
      if (!atual) continue;
      backupItens[mut.codigo] = clonar(atual);
      const mesclado = this.mesclarMudancasItem(atual, mut.mudancas);
      doc.itens[mut.codigo] = recalcularItemDossie(mesclado, doc.parametros, doc.dataReferencia);
    }

    this.registrarLog(
      'lote',
      `${Object.keys(backupItens).length} item(ns) no estado anterior`,
      limparTexto(justificativa),
      { justificativa },
    );
    this.agendarAutosave();
    return backupItens;
  }

  incluirItensDossie(novos: ItemDossie[], justificativa: string): string[]
  {
    const doc = this.estado.ativo;
    const itens = novos.filter((item) => !doc?.itens[item.codigo]);
    if (!doc || somenteLeitura() || !itens.length) return [];
    for (const item of itens) doc.itens[item.codigo] = clonar(item);
    const codigos = itens.map((item) => item.codigo);
    doc.ordemCodigos = [...doc.ordemCodigos, ...codigos];
    doc.equipe = sincronizarEquipeComItens(doc.equipe, doc.itens);
    this.registrarLog('lote', 'Fora do dossiê', codigos.join(', '), { justificativa });
    this.agendarAutosave();
    return codigos;
  }

  restaurarBackupItensDossie(backupItens: Record<string, ItemDossie>, justificativa = 'Desfeita simulação em lote', incluidos: string[] = []): void
  {
    const doc = this.estado.ativo;
    if (!doc || somenteLeitura() || !(Object.keys(backupItens).length || incluidos.length)) return;
    for (const codigo of incluidos) delete doc.itens[codigo];
    doc.ordemCodigos = doc.ordemCodigos.filter((codigo) => !incluidos.includes(codigo));
    for (const [codigo, item] of Object.entries(backupItens))
    {
      // desfazer prazo ou responsável não apaga o que foi escrito depois na tarefa
      const agora = doc.itens[codigo];
      const { textoPdf: textoAntigo, ...volta } = clonar(item);
      const textoPdf = agora ? agora.textoPdf : textoAntigo;
      doc.itens[codigo] = recalcularItemDossie({ ...volta, titulo: agora?.titulo ?? volta.titulo, ...(textoPdf ? { textoPdf } : {}) }, doc.parametros, doc.dataReferencia);
    }
    this.registrarLog('lote', 'Simulação aplicada', limparTexto(justificativa), { justificativa });
    this.agendarAutosave();
  }

  importarCsvParaDossieAtivo(
    csvTexto: string,
    opcoes: { dataReferencia?: string } = {},
  ): ResumoImportacaoAvant | undefined
  {
    const doc = this.estado.ativo;
    if (!doc || somenteLeitura()) return undefined;
    const novaDataRef = opcoes.dataReferencia && /^\d{4}-\d{2}-\d{2}$/.test(opcoes.dataReferencia)
      ? opcoes.dataReferencia
      : doc.dataReferencia;

    const parsed = parseCsvAvantExpandido(csvTexto, {
      prefixo: doc.projeto.split('/')[0] || 'DEV',
      parametros: doc.parametros,
      dataReferencia: novaDataRef,
    });

    const preservados: Record<string, ItemDossie> = {};
    for (const [codigo, novo] of Object.entries(parsed.mapaItens))
    {
      const antigo = doc.itens[codigo];
      // o CSV não traz horas nem etapas das tarefas abertas: o que veio do print ou foi digitado continua
      const horasMantidas = antigo?.origemHoras === 'informada' && novo.origemHoras !== 'informada';
      preservados[codigo] = antigo
        ? recalcularItemDossie({
            ...novo,
            ...(antigo.notaDecisao ? { notaDecisao: antigo.notaDecisao } : {}),
            ...(antigo.textoPdf ? { textoPdf: antigo.textoPdf } : {}),
            ...(antigo.progressoEtapas && !novo.progressoEtapas ? { progressoEtapas: antigo.progressoEtapas, horasNominais: antigo.horasNominais!, origemHoras: antigo.origemHoras! } : {}),
            ...(horasMantidas ? { horasNominais: antigo.horasNominais!, origemHoras: 'informada' } : {}),
          }, doc.parametros, novaDataRef)
        : novo;
    }

    this.registrarLog(
      'importacao_csv',
      `${Object.keys(doc.itens).length} item(ns)`,
      `${parsed.resumo.abertosImportados} item(ns) importado(s) do CSV expandido`,
    );
    doc.dataReferencia = novaDataRef;
    doc.itens = preservados;
    if (parsed.historico) doc.historico = parsed.historico;
    doc.ordemCodigos = parsed.ordemCodigos;
    doc.equipe = sincronizarEquipeComItens(doc.equipe, preservados);
    this.agendarAutosave();
    return parsed.resumo;
  }

  async fecharDirecionamento(nota?: string): Promise<boolean>
  {
    const doc = this.estado.ativo;
    if (!doc || somenteLeitura() || doc.situacao === 'fechado') return false;
    const notaLimpa = limparTexto(nota);
    this.registrarLog('situacao', 'aberto', 'fechado', notaLimpa ? { justificativa: notaLimpa } : {});
    doc.situacao = 'fechado';
    doc.fechadoEm = new Date().toISOString();
    doc.fechadoPor = AUTORA_DOSSIE;
    if (notaLimpa) doc.notaFechamento = notaLimpa;
    this.agendarAutosave();
    await this.salvarPendenteAgora();
    return !this.estado.erro;
  }

  async reabrirDirecionamento(): Promise<boolean>
  {
    const doc = this.estado.ativo;
    if (!doc || somenteLeitura() || doc.situacao !== 'fechado') return false;
    this.registrarLog('situacao', 'fechado', 'aberto');
    doc.situacao = 'aberto';
    delete doc.fechadoEm;
    delete doc.fechadoPor;
    delete doc.notaFechamento;
    this.agendarAutosave();
    await this.salvarPendenteAgora();
    return !this.estado.erro;
  }

  async congelarRevisao(rotulo: string): Promise<RevisaoDossie | undefined>
  {
    const doc = this.estado.ativo;
    if (!doc || somenteLeitura()) return undefined;

    if (this.timerAutosave)
    {
      clearTimeout(this.timerAutosave);
      this.timerAutosave = undefined;
    }

    const ultimaRevisao = this.estado.revisoes[0];
    const numeroVersao = proximaVersao(doc.versaoAtual, this.estado.revisoes.length > 0);
    const agora = new Date().toISOString();
    const rotuloLimpo = limparTexto(rotulo) || `Revisão ${numeroVersao}`;

    doc.versaoAtual = numeroVersao;
    doc.rotuloVersaoAtual = rotuloLimpo;
    doc.updatedAt = agora;
    doc.updatedBy = autorAtual();

    const snapshotCompleto = clonar(doc);
    const mudancas = calcularMudancasEntreSnapshots(ultimaRevisao?.snapshotCompleto, snapshotCompleto);
    const textoResumoMudancas = resumirMudancasTexto(mudancas, ultimaRevisao?.numeroVersao);

    const revisao: RevisaoDossie = {
      id: gerarUuidDossie(),
      dossieId: doc.id,
      numeroVersao,
      rotulo: rotuloLimpo,
      snapshotCompleto,
      resumoMudancas: mudancas,
      textoResumoMudancas,
      criadoEm: agora,
      autor: autorAtual(),
    };

    gravarDossieLocal(snapshotCompleto);
    gravarRevisaoLocal(revisao);
    this.estado.revisoes = [revisao, ...this.estado.revisoes];

    const raiz = await obterRaizNuvem();
    if (!raiz)
    {
      this.estado.possuiMudancasPendentes = false;
      this.estado.ultimoSalvamento = agora;
      return revisao;
    }

    const logsParaEnviar = [...this.logsPendentes];
    this.logsPendentes = [];
    this.estado.salvando = true;
    this.estado.erro = undefined;

    try
    {
      const { fs, banco } = await firebaseServicos();
      const lote = fs.writeBatch(banco);
      lote.set(fs.doc(banco, 'usuarios', raiz, 'dossies', doc.id), clonar(snapshotCompleto));
      lote.set(
        fs.doc(banco, 'usuarios', raiz, 'dossies', doc.id, 'revisions', revisao.id),
        clonar(revisao),
      );
      for (const log of logsParaEnviar.slice(0, 350))
      {
        lote.set(fs.doc(banco, 'usuarios', raiz, 'dossies', doc.id, 'auditLogs', log.id), clonar(log));
      }
      await lote.commit();
      this.estado.sincronizadoNuvem = true;
      this.estado.possuiMudancasPendentes = false;
      this.estado.ultimoSalvamento = agora;
    }
    catch (e)
    {
      this.logsPendentes = [...logsParaEnviar, ...this.logsPendentes];
      this.estado.erro = textoDoErro(e);
    }
    finally
    {
      this.estado.salvando = false;
    }

    return revisao;
  }

  async carregarRevisoes(dossieId: string): Promise<RevisaoDossie[]>
  {
    const porId = new Map<string, RevisaoDossie>(
      lerRevisoesLocais(dossieId).map((r) => [r.id, r]),
    );
    const raiz = await obterRaizNuvem();
    if (raiz)
    {
      try
      {
        const { fs, banco } = await firebaseServicos();
        const snap = await fs.getDocs(fs.collection(banco, 'usuarios', raiz, 'dossies', dossieId, 'revisions'));
        for (const documento of snap.docs)
        {
          const rev = documento.data() as RevisaoDossie;
          porId.set(rev.id, rev);
          gravarRevisaoLocal(rev);
        }
      }
      catch (e)
      {
        this.estado.erro = textoDoErro(e);
      }
    }
    const lista = [...porId.values()].sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
    if (this.estado.ativo?.id === dossieId) this.estado.revisoes = lista;
    return lista;
  }

  async carregarLogsAuditoria(dossieId: string): Promise<LogAuditoriaDossie[]>
  {
    const porId = new Map<string, LogAuditoriaDossie>(
      lerLogsLocais(dossieId).map((l) => [l.id, l]),
    );
    const raiz = await obterRaizNuvem();
    if (raiz)
    {
      try
      {
        const { fs, banco } = await firebaseServicos();
        const snap = await fs.getDocs(fs.collection(banco, 'usuarios', raiz, 'dossies', dossieId, 'auditLogs'));
        for (const documento of snap.docs)
        {
          const log = documento.data() as LogAuditoriaDossie;
          porId.set(log.id, log);
        }
      }
      catch (e)
      {
        this.estado.erro = textoDoErro(e);
      }
    }
    const lista = [...porId.values()]
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 300);
    gravarLogsLocais(dossieId, lista);
    if (this.estado.ativo?.id === dossieId) this.estado.logs = lista;
    return lista;
  }

  async restaurarRevisao(revisaoId: string): Promise<boolean>
  {
    const doc = this.estado.ativo;
    if (!doc || somenteLeitura()) return false;
    const rev = this.estado.revisoes.find((r) => r.id === revisaoId);
    if (!rev) return false;

    const versaoAnterior = doc.versaoAtual;
    const { situacao: _situacao, fechadoEm: _em, fechadoPor: _por, notaFechamento: _nota, ...conteudo } = clonar(rev.snapshotCompleto);
    const restaurado = recalcularTodosItens({
      ...conteudo,
      ...(doc.situacao ? { situacao: doc.situacao } : {}),
      ...(doc.fechadoEm ? { fechadoEm: doc.fechadoEm } : {}),
      ...(doc.fechadoPor ? { fechadoPor: doc.fechadoPor } : {}),
      ...(doc.notaFechamento ? { notaFechamento: doc.notaFechamento } : {}),
      versaoAtual: doc.versaoAtual,
      rotuloVersaoAtual: `Restaurado de ${rev.numeroVersao} (${rev.rotulo})`,
      updatedAt: new Date().toISOString(),
      updatedBy: autorAtual(),
    });

    this.estado.ativo = restaurado;
    this.registrarLog(
      'restauracao',
      versaoAnterior,
      `${rev.numeroVersao}: ${rev.rotulo}`,
      { justificativa: `Restauração para a revisão ${rev.numeroVersao}` },
    );
    await this.salvarPendenteAgora();
    return true;
  }
}

export const storeDossie = new StoreDossieVivo();
