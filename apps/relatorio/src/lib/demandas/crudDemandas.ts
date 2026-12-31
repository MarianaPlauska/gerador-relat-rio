import { fotoVazia, type CardSnapshot, type Snapshot } from '@supervisao/core';
import type { Dados } from '../armazenamento.ts';
import { fotoDoProjeto } from '../minhasDemandas.ts';
import type { PedidoEntrada } from './entrada.ts';
import type { EtapaOrbis } from './etapas.ts';

export type Complexidade = 1 | 2 | 3;

// o que o CardSnapshot não guarda e o AVANT guardava
export interface ExtrasDemanda
{
  tipo?: string | undefined;
  dependeDe?: string[] | undefined;
  criteriosAceite?: string[] | undefined;
  prUrl?: string | undefined;
  criadaEm?: string | undefined;
  criadaPor?: string | undefined;
  notas?: NotaDemanda[] | undefined;
}

export interface NotaDemanda
{
  texto: string;
  em: string;
  por: string;
  // PR ou entrega que voltou: conta como retrabalho
  retrabalho?: boolean | undefined;
}

export type CampoHistorico =
  | 'etapa' | 'status' | 'titulo' | 'descricao' | 'modulo' | 'tipo' | 'responsavel' | 'prioridade'
  | 'complexidade' | 'horas' | 'prazo' | 'dependencias' | 'criterios' | 'pr';

export interface Transicao
{
  codigo: string;
  campo: CampoHistorico;
  de: string;
  para: string;
  em: string;
  por: string;
}

// campos novos e opcionais: sobem para a nuvem junto com o resto de Dados, sem mexer no formato antigo
export type DadosOrbis = Dados & {
  demandasExtras?: Record<string, ExtrasDemanda>;
  transicoes?: Transicao[];
  // e-mail por id da pessoa, e as chaves "gestor" e "diretoria", para abrir o rascunho no Teams ou no Outlook
  contatos?: Record<string, string>;
  // código de cada card criado no Orbis e a pasta dele; a importação do AVANT não pode apagá-los
  nativas?: Record<string, string>;
  // caixa de entrada: pedidos de qualquer origem e o que foi decidido sobre cada um
  entrada?: PedidoEntrada[];
  // etapas com início e fim marcados no Orbis, por código; ficam fora da foto para a importação não apagar
  etapasOrbis?: Record<string, EtapaOrbis[]>;
};

// enquanto o AVANT for importado, card criado no Orbis usa ORB-001 para não colidir com o DEV-XXX dele.
// Quando o AVANT sair, trocar para false: o código volta a seguir o prefixo do projeto.
export const AVANT_EM_PARALELO = true;
export const prefixoNativo = (pasta: string) => (AVANT_EM_PARALELO ? 'ORB' : pasta);

export interface CamposDemanda
{
  titulo: string;
  descricao?: string | undefined;
  modulo?: string | undefined;
  tipo?: string | undefined;
  responsavel?: string | undefined;
  prioridade?: string | undefined;
  complexidade?: Complexidade | undefined;
  horasNominais?: number | undefined;
  prazo?: string | undefined;
  dependeDe?: string[] | undefined;
  criteriosAceite?: string[] | undefined;
  prUrl?: string | undefined;
  etapaAtual?: string | undefined;
  status?: string | undefined;
}

const projetoDe = (dados: Dados, projeto?: string) => (projeto || dados.prefixo || 'DEV').toUpperCase();
const pastaDe = (dados: Dados, f: Snapshot) => (f.pasta ?? dados.prefixo ?? 'DEV').toUpperCase();

export function proximoCodigo(dados: Dados, projeto?: string): string
{
  const pref = projetoDe(dados, projeto);
  const padrao = new RegExp(`^${pref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(\\d+)$`, 'i');
  let maior = 0;
  for (const f of dados.fotos)
  {
    for (const c of f.cards ?? [])
    {
      const n = Number(padrao.exec(c.codigo.trim())?.[1] ?? 0);
      if (n > maior) maior = n;
    }
  }
  return `${pref}-${String(maior + 1).padStart(3, '0')}`;
}

export function buscarDemanda(dados: Dados, codigo: string, projeto?: string): CardSnapshot | undefined
{
  return fotoDoProjeto(dados, projetoDe(dados, projeto))?.cards.find((c) => c.codigo === codigo);
}

function paraCard(codigo: string, campos: CamposDemanda, base?: CardSnapshot): CardSnapshot
{
  const card: CardSnapshot = { ...(base ?? { codigo, responsaveis: [], origens: ['card'] }) };
  card.codigo = codigo;
  card.titulo = campos.titulo.trim();
  card.descricaoCompleta = campos.descricao?.trim() || undefined;
  card.sistema = campos.modulo?.trim() || undefined;
  card.prioridadeCard = campos.prioridade?.trim() || undefined;
  card.horasEstimadas = campos.horasNominais;
  card.origemHoras = campos.horasNominais !== undefined ? 'manual' : card.origemHoras;
  card.vencimento = campos.prazo || undefined;
  card.cardsRelacionados = campos.dependeDe?.length ? campos.dependeDe : undefined;
  card.etapaAtual = campos.etapaAtual?.trim() || undefined;
  card.statusCard = campos.status?.trim() || undefined;
  if (campos.complexidade) card.criticidade = campos.complexidade;
  else delete card.criticidade;
  if (campos.responsavel)
  {
    card.responsavelEtapaAtual = campos.responsavel;
    card.responsaveis = [campos.responsavel, ...card.responsaveis.filter((r) => r !== campos.responsavel)];
  }
  else
  {
    delete card.responsavelEtapaAtual;
    card.responsaveis = [];
  }
  return card;
}

function registrar(dados: DadosOrbis, codigo: string, antes: CardSnapshot | undefined, depois: CardSnapshot, por: string, em: string): void
{
  const novas: Transicao[] = [];
  if ((antes?.etapaAtual ?? '') !== (depois.etapaAtual ?? '')) novas.push({ codigo, campo: 'etapa', de: antes?.etapaAtual ?? '', para: depois.etapaAtual ?? '', em, por });
  if ((antes?.statusCard ?? '') !== (depois.statusCard ?? '')) novas.push({ codigo, campo: 'status', de: antes?.statusCard ?? '', para: depois.statusCard ?? '', em, por });
  if (novas.length) dados.transicoes = [...(dados.transicoes ?? []), ...novas];
}

const texto = (v: string | number | undefined) => String(v ?? '').trim();
const COMPARADOS: [CampoHistorico, (c: CamposDemanda) => string][] = [
  ['titulo', (c) => texto(c.titulo)],
  ['modulo', (c) => texto(c.modulo)],
  ['tipo', (c) => texto(c.tipo)],
  ['responsavel', (c) => texto(c.responsavel)],
  ['prioridade', (c) => texto(c.prioridade)],
  ['complexidade', (c) => texto(c.complexidade)],
  ['horas', (c) => texto(c.horasNominais)],
  ['prazo', (c) => texto(c.prazo)],
  ['dependencias', (c) => (c.dependeDe ?? []).join(', ')],
  ['pr', (c) => texto(c.prUrl)],
];

// texto longo não vai para o histórico: basta saber quem mudou e quando
function registrarEdicao(dados: DadosOrbis, codigo: string, antes: CamposDemanda, depois: CamposDemanda, por: string, em: string): void
{
  const novas: Transicao[] = COMPARADOS
    .map(([campo, ler]): Transicao => ({ codigo, campo, de: ler(antes), para: ler(depois), em, por }))
    .filter((t) => t.de !== t.para);
  if (texto(antes.descricao) !== texto(depois.descricao)) novas.push({ codigo, campo: 'descricao', de: '', para: '', em, por });
  if ((antes.criteriosAceite ?? []).join('\n') !== (depois.criteriosAceite ?? []).join('\n')) novas.push({ codigo, campo: 'criterios', de: '', para: '', em, por });
  if (novas.length) dados.transicoes = [...(dados.transicoes ?? []), ...novas];
}

function guardarExtras(dados: DadosOrbis, codigo: string, campos: CamposDemanda, inicio?: Pick<ExtrasDemanda, 'criadaEm' | 'criadaPor'>): void
{
  const atual = dados.demandasExtras?.[codigo] ?? {};
  dados.demandasExtras = {
    ...dados.demandasExtras,
    [codigo]: {
      ...atual,
      ...inicio,
      tipo: campos.tipo?.trim() || undefined,
      dependeDe: campos.dependeDe?.length ? campos.dependeDe : undefined,
      criteriosAceite: campos.criteriosAceite?.length ? campos.criteriosAceite : undefined,
      prUrl: campos.prUrl?.trim() || undefined,
    },
  };
}

// o card novo entra na foto mais recente do projeto; sem foto, nasce uma de hoje
export function criarDemanda(dados: DadosOrbis, campos: CamposDemanda, por: string, em: string, projeto?: string): CardSnapshot
{
  const pasta = projetoDe(dados, projeto);
  const codigo = proximoCodigo(dados, prefixoNativo(pasta));
  const card = paraCard(codigo, { status: 'Novo', ...campos });
  dados.nativas = { ...dados.nativas, [codigo]: pasta };
  const foto = fotoDoProjeto(dados, pasta) ?? dados.fotos.filter((f) => pastaDe(dados, f) === pasta).at(-1);
  if (foto) dados.fotos = dados.fotos.map((f) => (f === foto ? { ...f, cards: [...f.cards, card] } : f));
  else dados.fotos = [...dados.fotos, { ...fotoVazia(em.slice(0, 10)), pasta, cards: [card] }].sort((a, b) => a.data.localeCompare(b.data));
  guardarExtras(dados, codigo, campos, { criadaEm: em, criadaPor: por });
  registrar(dados, codigo, undefined, card, por, em);
  return card;
}

export function editarDemanda(dados: DadosOrbis, codigo: string, campos: CamposDemanda, por: string, em: string, projeto?: string): CardSnapshot
{
  const pasta = projetoDe(dados, projeto);
  const foto = fotoDoProjeto(dados, pasta);
  const antes = foto?.cards.find((c) => c.codigo === codigo);
  if (!foto || !antes) throw new Error(`${codigo} não está na foto mais recente de ${pasta}.`);
  const camposAntes = camposDe(antes, dados.demandasExtras?.[codigo]);
  const depois = paraCard(codigo, campos, antes);
  dados.fotos = dados.fotos.map((f) => (f === foto ? { ...f, cards: f.cards.map((c) => (c.codigo === codigo ? depois : c)) } : f));
  guardarExtras(dados, codigo, campos);
  registrar(dados, codigo, antes, depois, por, em);
  registrarEdicao(dados, codigo, camposAntes, camposDe(depois, dados.demandasExtras?.[codigo]), por, em);
  return depois;
}

export function camposDe(card: CardSnapshot, extras?: ExtrasDemanda): CamposDemanda
{
  return {
    titulo: card.titulo ?? '',
    descricao: card.descricaoCompleta,
    modulo: card.sistema,
    tipo: extras?.tipo,
    responsavel: card.responsavelEtapaAtual ?? card.responsaveis[0],
    prioridade: card.prioridadeCard,
    complexidade: card.criticidade,
    horasNominais: card.horasEstimadas,
    prazo: card.vencimento,
    dependeDe: extras?.dependeDe ?? card.cardsRelacionados,
    criteriosAceite: extras?.criteriosAceite,
    prUrl: extras?.prUrl,
    etapaAtual: card.etapaAtual,
    status: card.statusCard,
  };
}

// retrabalho marca o card como reaberto: é o que a taxa Beta-Binomial de retrabalho já conta
export function comentarDemanda(dados: DadosOrbis, codigo: string, texto: string, por: string, em: string, retrabalho = false, projeto?: string): NotaDemanda
{
  const nota: NotaDemanda = { texto: texto.trim(), em, por, ...(retrabalho ? { retrabalho } : {}) };
  const atual = dados.demandasExtras?.[codigo] ?? {};
  dados.demandasExtras = { ...dados.demandasExtras, [codigo]: { ...atual, notas: [...(atual.notas ?? []), nota] } };
  const foto = retrabalho ? fotoDoProjeto(dados, projetoDe(dados, projeto)) : undefined;
  if (foto?.cards.some((c) => c.codigo === codigo))
    dados.fotos = dados.fotos.map((f) => (f === foto ? { ...f, cards: f.cards.map((c) => (c.codigo === codigo ? { ...c, reaberto: true } : c)) } : f));
  return nota;
}

// uma foto nova do AVANT não traz os cards do Orbis: copia a última versão de cada um para a foto mais recente da pasta.
// Devolve true só se mudou algo, para quem chama salvar de novo sem entrar em laço.
export function garantirNativas(dados: DadosOrbis): boolean
{
  let mudou = false;
  for (const [codigo, pasta] of Object.entries(dados.nativas ?? {}))
  {
    const atual = fotoDoProjeto(dados, pasta);
    if (!atual || atual.cards.some((c) => c.codigo === codigo)) continue;
    const ultima = dados.fotos
      .filter((f) => f !== atual && pastaDe(dados, f) === pasta && f.data <= atual.data)
      .sort((a, b) => a.data.localeCompare(b.data))
      .reverse()
      .flatMap((f) => f.cards.filter((c) => c.codigo === codigo))[0];
    if (!ultima) continue;
    dados.fotos = dados.fotos.map((f) => (f === atual ? { ...f, cards: [...f.cards, ultima] } : f));
    mudou = true;
  }
  return mudou;
}

export const transicoesDe = (dados: DadosOrbis, codigo: string): Transicao[] =>
  (dados.transicoes ?? []).filter((t) => t.codigo === codigo).sort((a, b) => b.em.localeCompare(a.em));
