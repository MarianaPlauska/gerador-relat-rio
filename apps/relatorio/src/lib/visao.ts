import { estaConcluido, fotoDaSemana, fotoVazia, somarDias, type CardSnapshot, type Pessoa, type RegistroPainel, type Snapshot } from '@supervisao/core';
import type { Dados } from './armazenamento.ts';
import { projetoAtivo } from './minhasDemandas.ts';

const limpo = (texto: string) =>
  texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function horasDaDemanda(card: CardSnapshot): number
{
  if (typeof card.horasEstimadas === 'number' && card.horasEstimadas > 0) return card.horasEstimadas;
  return card.etapas?.reduce((soma, etapa) => soma + (etapa.horasEstimadas ?? 0), 0) ?? 0;
}

export function dataDaDemanda(card: CardSnapshot): string | undefined
{
  const data = card.vencimento || card.previsao;
  return data && /^\d{4}-\d{2}-\d{2}/.test(data) ? data.slice(0, 10) : undefined;
}

export function nomeDoDono(card: CardSnapshot, pessoas: Pessoa[]): string
{
  const id = card.responsavelEtapaAtual || card.responsaveis?.[0] || '';
  if (!id) return '';
  return pessoas.find((p) => p.id === id)?.nome ?? id;
}

export function fotosDoProjeto(dados: Dados, projeto = projetoAtivo(dados), somenteDoProjeto = false): Snapshot[]
{
  const alvo = projeto.toUpperCase();
  const doProjeto = dados.fotos.filter((f) => (f.pasta ?? dados.prefixo ?? 'DEV').toUpperCase() === alvo && (f.cards?.length ?? 0) > 0);
  if (doProjeto.length || somenteDoProjeto) return doProjeto;
  return dados.fotos.filter((f) => (f.cards?.length ?? 0) > 0);
}

// a leitura mais recente de cada demanda, para quando o Diário foi montado em partes
export function juntarLeituras(fotos: Snapshot[]): CardSnapshot[]
{
  const porCodigo = new Map<string, CardSnapshot>();
  for (const foto of fotos.toSorted((a, b) => a.data.localeCompare(b.data)))
  {
    for (const card of foto.cards ?? []) porCodigo.set(card.codigo, card);
  }
  return [...porCodigo.values()];
}

export function fotoAteSemana(dados: Dados, sexta: string): Snapshot | undefined
{
  return fotosDoProjeto(dados).filter((f) => f.data <= sexta).sort((a, b) => a.data.localeCompare(b.data)).at(-1);
}

function fotosDaPasta(dados: Dados, projeto: string): Snapshot[]
{
  const alvo = projeto.toUpperCase();
  return dados.fotos
    .filter((f) => (f.pasta ?? dados.prefixo ?? 'DEV').toUpperCase() === alvo)
    .sort((a, b) => a.data.localeCompare(b.data));
}

function registroDaPasta(dados: Dados, projeto: string, data?: string): RegistroPainel | undefined
{
  const alvo = projeto.toUpperCase();
  const lista = dados.registros.filter((r) => (r.pasta ?? dados.prefixo ?? 'DEV').toUpperCase() === alvo && (r.snapshots?.length ?? 0) > 0);
  if (data)
  {
    const mesmoDia = lista.filter((r) => r.data === data).sort((a, b) => a.criadoEm.localeCompare(b.criadoEm)).at(-1);
    if (mesmoDia) return mesmoDia;
  }
  return lista.sort((a, b) => a.data.localeCompare(b.data) || a.criadoEm.localeCompare(b.criadoEm)).at(-1);
}

function comDemandas(foto?: Snapshot): boolean
{
  return (foto?.cards?.length ?? 0) > 0;
}

// Dentro da semana; senão a última com data até a sexta; senão a última do projeto, mesmo depois da sexta.
export function leituraParaPlanejar(dados: Dados, inicio: string, fim: string, projeto: string): { foto?: Snapshot; fallback: boolean }
{
  const ordenadas = fotosDaPasta(dados, projeto);
  const dentro = ordenadas.filter((f) => f.data >= inicio && f.data <= fim);
  const ateOFim = ordenadas.filter((f) => f.data <= fim);
  const depois = ordenadas.filter((f) => f.data > fim);
  let foto = [dentro.at(-1), ateOFim.at(-1), depois.at(-1)].find(comDemandas) ?? dentro.at(-1) ?? ateOFim.at(-1) ?? depois.at(-1);
  if (!foto)
  {
    const registro = registroDaPasta(dados, projeto);
    if (registro) foto = { ...fotoVazia(registro.data), pasta: registro.pasta, cards: registro.snapshots ?? [] };
  }
  else if (!comDemandas(foto))
  {
    const registro = registroDaPasta(dados, projeto, foto.data) ?? registroDaPasta(dados, projeto);
    if (registro?.snapshots?.length) foto = { ...foto, cards: registro.snapshots };
  }
  return { foto, fallback: !!foto && (foto.data < inicio || foto.data > fim) };
}

export function abertasDaFoto(foto?: Snapshot): CardSnapshot[]
{
  return (foto?.cards ?? []).filter((c) => !estaConcluido(c));
}

export function pessoaDoCard(card: CardSnapshot, pessoas: Pessoa[]): Pessoa | undefined
{
  const id = card.responsavelEtapaAtual || card.responsaveis?.[0] || '';
  const nome = limpo(nomeDoDono(card, pessoas));
  return pessoas.find((p) => p.id === id || (nome && limpo(p.nome) === nome));
}

function ehMinha(card: CardSnapshot, pessoa: Pessoa): boolean
{
  if (card.responsavelEtapaAtual === pessoa.id || card.responsaveis?.includes(pessoa.id)) return true;
  const dono = limpo(nomeDoDono(card, [pessoa]));
  const nome = limpo(pessoa.nome);
  const primeiro = nome.split(' ')[0] ?? '';
  return !!dono && (dono === nome || dono.startsWith(primeiro) || primeiro.startsWith(dono.split(' ')[0] ?? dono));
}

export interface ContasCitadas
{
  quantidade: number;
  horas: number;
  capacidade: number;
  comDataAnterior: number;
  semData: number;
  frasePrazo: string;
  minhas: number;
  outras: number;
  semCadastro: boolean;
}

export function contasDasCitadas(cards: CardSnapshot[], dados: Dados, hoje: string, nome?: string): ContasCitadas
{
  const quantidade = cards.length;
  const horas = cards.reduce((soma, card) => soma + horasDaDemanda(card), 0);
  const donos = new Map<string, Pessoa>();
  for (const card of cards)
  {
    const pessoa = pessoaDoCard(card, dados.pessoas);
    if (pessoa) donos.set(pessoa.id, pessoa);
  }
  const capacidade = [...donos.values()].reduce((soma, pessoa) => soma + (pessoa.capacidadeHorasSemana || 0), 0);
  let comDataAnterior = 0;
  let semData = 0;
  for (const card of cards)
  {
    const data = dataDaDemanda(card);
    if (!data) semData += 1;
    else if (data < hoje) comDataAnterior += 1;
  }
  const frasePrazo = quantidade === 0
    ? ''
    : semData === quantidade
      ? 'sem data para medir prazo'
      : semData
        ? `${comDataAnterior} com data anterior a hoje, ${semData} sem data para medir prazo`
        : `${comDataAnterior} com data anterior a hoje`;
  const eu = dados.pessoas.find((p) => limpo(p.nome) === limpo(nome || dados.identificacao.elaboradoPor || '')) 
    ?? dados.pessoas.find((p) =>
    {
      const alvo = limpo(nome || dados.identificacao.elaboradoPor || '');
      const primeiro = alvo.split(' ')[0] ?? '';
      const n = limpo(p.nome);
      return !!primeiro && (n.startsWith(primeiro) || alvo.startsWith(n.split(' ')[0] ?? n));
    });
  const minhas = eu ? cards.filter((card) => ehMinha(card, eu)).length : 0;
  return {
    quantidade,
    horas,
    capacidade,
    comDataAnterior,
    semData,
    frasePrazo,
    minhas,
    outras: quantidade - minhas,
    semCadastro: !eu,
  };
}

interface Acumulado
{
  nome: string;
  horas: number;
}

function horasPorNome(foto: Snapshot, pessoas: Pessoa[]): Map<string, Acumulado>
{
  const mapa = new Map<string, Acumulado>();
  for (const card of foto.cards ?? [])
  {
    const bruto = nomeDoDono(card, pessoas).trim();
    if (!bruto) continue;
    const chave = limpo(bruto);
    const pessoa = pessoas.find((p) => p.id === bruto || limpo(p.nome) === chave);
    const atual = mapa.get(chave) ?? { nome: pessoa?.nome ?? bruto, horas: 0 };
    atual.horas += horasDaDemanda(card);
    mapa.set(chave, atual);
  }
  return mapa;
}

export interface HorasPessoa
{
  nome: string;
  anterior: number;
  atual: number;
}

export interface BaseMeta
{
  pronta: boolean;
  faltas: string[];
  repetidas: number;
  vencidas: number;
  horasPorPessoa: HorasPessoa[];
  horasRepetidas: number;
  capacidade: number;
  valor?: number;
}

export function baseDaMeta(dados: Dados, semana: string, hoje: string): BaseMeta
{
  const fotos = fotosDoProjeto(dados);
  const anterior = fotoDaSemana(fotos, somarDias(semana, -7));
  const atual = fotoDaSemana(fotos, semana);
  const vazia: BaseMeta = { pronta: false, faltas: [], repetidas: 0, vencidas: 0, horasPorPessoa: [], horasRepetidas: 0, capacidade: 0 };
  if (!anterior) vazia.faltas.push('Falta a foto salva da semana anterior.');
  if (!atual) vazia.faltas.push('Falta a foto salva desta semana.');
  if (!anterior || !atual) return vazia;

  const nomesAntes = horasPorNome(anterior, dados.pessoas);
  const nomesAgora = horasPorNome(atual, dados.pessoas);
  const chavesAntes = [...nomesAntes.keys()].sort();
  const chavesAgora = [...nomesAgora.keys()].sort();
  if (!chavesAntes.length || !chavesAgora.length) vazia.faltas.push('As duas fotos não trazem o nome de quem está com as demandas.');
  else if (chavesAntes.join('|') !== chavesAgora.join('|')) vazia.faltas.push('Os nomes das pessoas não são os mesmos nas duas semanas.');

  const codigosAntes = new Set((anterior.cards ?? []).map((c) => c.codigo));
  const repetidos = (atual.cards ?? []).filter((c) => codigosAntes.has(c.codigo));
  if (!repetidos.length) vazia.faltas.push('Nenhuma tarefa com o mesmo código aparece nas duas semanas.');
  if (vazia.faltas.length) return vazia;

  const horasPorPessoa = chavesAgora.map((chave) => ({
    nome: nomesAgora.get(chave)?.nome ?? nomesAntes.get(chave)?.nome ?? chave,
    anterior: nomesAntes.get(chave)?.horas ?? 0,
    atual: nomesAgora.get(chave)?.horas ?? 0,
  }));
  const horasRepetidas = repetidos.reduce((soma, card) => soma + horasDaDemanda(card), 0);
  const capacidade = chavesAgora.reduce((soma, chave) =>
  {
    const pessoa = dados.pessoas.find((p) => limpo(p.nome) === chave);
    return soma + (pessoa?.capacidadeHorasSemana || 0);
  }, 0);
  const vencidas = repetidos.filter((card) =>
  {
    const data = dataDaDemanda(card);
    return !!data && data < hoje;
  }).length;
  const valor = capacidade > 0 ? Math.round((horasRepetidas / capacidade) * 100) / 100 : undefined;
  return { pronta: true, faltas: [], repetidas: repetidos.length, vencidas, horasPorPessoa, horasRepetidas, capacidade, valor };
}
