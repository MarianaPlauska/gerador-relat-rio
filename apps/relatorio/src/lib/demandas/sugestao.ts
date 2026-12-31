import { definicoesPadrao, ehDiaUtil, estaConcluido, pessoasDoProjeto, segundaDaSemana, semAcento, somarDias } from '@supervisao/core';
import { estimarHorasContextuaisDossie } from '../dossie/parserAvantExpandido.ts';
import { categoriaDoTipo, configDe, slePorTipo, sugerirPrazoSLE, type CategoriaTipo, type MapaSle } from '../fluxo/motorFluxo.ts';
import { fotoDoProjeto } from '../minhasDemandas.ts';
import { ddmm, organizarSemana, type PessoaPlano } from '../semana/organizarSemana.ts';
import { pessoaDoCard } from '../visao.ts';
import type { DadosOrbis } from './crudDemandas.ts';
import { medianaMedida } from './etapas.ts';

// Prazo, horas e responsável sugeridos para um pedido novo. Só conta, e cada sugestão traz o motivo.
// O prazo é o mais tarde entre o tempo que 85% das parecidas levam e a primeira semana com horas livres.

export interface PreparoSugestao
{
  hoje: string;
  semana: string;
  sle: MapaSle;
  pessoas: Map<string, PessoaPlano>;
  equipes: Map<string, { ids: string[]; sistemas: Map<string, Set<string>> }>;
  medianas: Partial<Record<CategoriaTipo, { horas: number; n: number }>>;
}

export interface PedidoParaSugerir
{
  titulo: string;
  descricao?: string | undefined;
  projeto: string;
  modulo?: string | undefined;
  prioridade?: string | undefined;
  responsavel?: string | undefined;
  horas?: number | undefined;
  // data já escolhida: a sugestão confere se ela cabe
  prazo?: string | undefined;
}

export interface Sugestao
{
  modulo: string;
  prioridade: string;
  horas: number;
  horasPorque: string;
  responsavel: string;
  responsavelPorque: string;
  prazo: string;
  prazoPorque: string;
  // a data não cabe na agenda de quem vai fazer
  alerta: string;
  // data escrita no próprio pedido
  citado: string;
}

export const PRIORIDADES = ['Crítica', 'Alta', 'Normal', 'Baixa'];
const PARTE_MINIMA = 2;
const horasBr = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}h`;
const primeiro = (nome: string) => nome.split(' ')[0] ?? nome;
const plano1 = (texto: string) => semAcento(texto).toLowerCase();

export function prepararSugestoes(dados: DadosOrbis, agora: string): PreparoSugestao
{
  const hoje = agora.slice(0, 10);
  const semana = segundaDaSemana(hoje);
  const projetos = [...new Set(dados.fotos.map((f) => (f.pasta ?? dados.prefixo ?? 'DEV').toUpperCase()))];
  const plano = organizarSemana(dados, { projetos, semana, hoje, permitirTroca: false });
  const equipes: PreparoSugestao['equipes'] = new Map();
  for (const projeto of projetos)
  {
    const cards = fotoDoProjeto(dados, projeto)?.cards ?? [];
    const sistemas = new Map<string, Set<string>>();
    for (const card of cards)
    {
      const dono = card.sistema && pessoaDoCard(card, dados.pessoas);
      if (card.sistema) sistemas.set(card.sistema, dono ? (sistemas.get(card.sistema) ?? new Set()).add(dono.id) : sistemas.get(card.sistema) ?? new Set());
    }
    equipes.set(projeto, { ids: pessoasDoProjeto(dados.pessoas, cards.filter((c) => !estaConcluido(c)), projeto).map((p) => p.id), sistemas });
  }
  const medianas: PreparoSugestao['medianas'] = {};
  for (const categoria of ['suporte', 'sistema', 'outros'] as const)
  {
    const medida = medianaMedida(dados, categoria, agora);
    if (medida) medianas[categoria] = medida;
  }
  return { hoje, semana, sle: slePorTipo(dados.fotos, configDe(dados.fluxo)), pessoas: new Map(plano.pessoas.map((p) => [p.id, p])), equipes, medianas };
}

// "até 15/01", "prazo: 15/01/2027": a data que a própria pessoa pediu
export function dataCitada(texto: string, hoje: string): string
{
  const achado = /(?:at[eé]|prazo|entrega\w*|para o dia|para dia|vence\w*|limite)[^\d\n]{0,20}(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/i.exec(texto);
  if (!achado) return '';
  const [, dia, mes, ano] = achado;
  const montar = (a: number) => `${a}-${mes!.padStart(2, '0')}-${dia!.padStart(2, '0')}`;
  const atual = Number(hoje.slice(0, 4));
  let data = montar(ano ? Number(ano.length === 2 ? `20${ano}` : ano) : atual);
  if (!ano && data < somarDias(hoje, -60)) data = montar(atual + 1);
  const valida = new Date(`${data}T00:00:00Z`);
  return !Number.isNaN(valida.getTime()) && valida.toISOString().slice(0, 10) === data ? data : '';
}

// semana (0 é a atual) em que a tarefa termina se entrar no fim da fila; indefinido se não couber em doze semanas
function semanaLivre(pessoa: PessoaPlano, horas: number, suporte: boolean): number | undefined
{
  const livres = pessoa.vagas.map((v) => v.livre + (suporte ? v.reserva : 0));
  const inteira = livres.findIndex((h) => h + 0.01 >= horas);
  if (inteira >= 0) return inteira;
  let falta = horas;
  for (let k = 0; k < livres.length; k++)
  {
    if (livres[k]! >= PARTE_MINIMA) falta -= livres[k]!;
    if (falta <= 0.01) return k;
  }
  return undefined;
}

function fimDaSemana(segunda: string): string
{
  let dia = somarDias(segunda, 4);
  while (dia > segunda && !ehDiaUtil(dia, definicoesPadrao.feriados)) dia = somarDias(dia, -1);
  return dia;
}

const nomeDaSemana = (semana: string, k: number) => (k === 0 ? 'nesta semana' : `na semana de ${ddmm(somarDias(semana, 7 * k))}`);

export function sugerir(preparo: PreparoSugestao, pedido: PedidoParaSugerir): Sugestao
{
  const { hoje, semana, sle } = preparo;
  const texto = `${pedido.titulo}\n${pedido.descricao ?? ''}`;
  const equipe = preparo.equipes.get(pedido.projeto.toUpperCase());
  const modulo = pedido.modulo ?? [...(equipe?.sistemas.keys() ?? [])].sort((a, b) => b.length - a.length).find((m) => plano1(texto).includes(plano1(m))) ?? '';
  const prioridade = pedido.prioridade ?? (/\burgent|\burg[eê]ncia|fora do ar|parad[oa]s?\b|cr[ií]tic/i.test(texto) ? 'Alta' : 'Normal');
  const categoria = categoriaDoTipo(modulo);
  const suporte = categoria === 'suporte';

  const medida = preparo.medianas[categoria];
  const horas = pedido.horas ?? medida?.horas
    ?? Math.max(0.5, Math.round(estimarHorasContextuaisDossie({ modulo, prioridade, titulo: pedido.titulo, ...(pedido.descricao ? { descricao: pedido.descricao } : {}) }) * 2) / 2);
  const horasPorque = pedido.horas !== undefined ? ''
    : medida ? `Metade das ${medida.n} parecidas que você mediu levou até isso`
      : 'Estimativa pelo tipo e pelo texto. Fica mais precisa com três tarefas medidas';

  const candidatos = (equipe?.ids ?? [...preparo.pessoas.keys()]).flatMap((id) => preparo.pessoas.get(id) ?? []);
  let responsavel = pedido.responsavel ?? '';
  let responsavelPorque = '';
  if (pedido.responsavel === undefined && candidatos.length)
  {
    const conhecem = candidatos.filter((p) => equipe?.sistemas.get(modulo)?.has(p.id));
    const melhor = (conhecem.length ? conhecem : candidatos)
      .map((p) => ({ p, k: semanaLivre(p, horas, suporte) ?? 99 }))
      .sort((a, b) => a.k - b.k || b.p.vagas[a.k]?.livre! - a.p.vagas[a.k]?.livre! || a.p.nome.localeCompare(b.p.nome))[0]!;
    responsavel = melhor.p.id;
    const vaga = melhor.k < 99 ? `tem horas livres ${nomeDaSemana(semana, melhor.k)}` : 'mesmo assim está sem horas livres';
    responsavelPorque = conhecem.length ? `Já trabalha em ${modulo} e ${vaga}` : `É quem ${melhor.k < 99 ? vaga : 'tem menos tarefas, mas está sem horas livres'}`;
  }

  const pessoa = responsavel ? preparo.pessoas.get(responsavel) : undefined;
  const dias = sle[categoria].p85Dias;
  const peloRitmo = sugerirPrazoSLE(modulo, hoje, sle);
  const ritmo = sle[categoria].fonte === 'historico'
    ? `85% das tarefas parecidas terminam em até ${dias} dias úteis`
    : `Padrão de ${dias} dias úteis, até haver mais histórico deste tipo`;
  const urgente = /cr[ií]tic|urgent|alta/i.test(prioridade);

  let prazo = peloRitmo;
  let prazoPorque = ritmo;
  let alerta = '';
  if (pessoa)
  {
    const k = semanaLivre(pessoa, horas, suporte);
    const fim = k === undefined ? undefined : fimDaSemana(somarDias(semana, 7 * k));
    const alvo = pedido.prazo || (urgente ? peloRitmo : '');
    if (alvo && (fim === undefined || (k! > 0 && somarDias(semana, 7 * k!) > alvo))) alerta = `${primeiro(pessoa.nome)} não tem ${horasBr(horas)} livres até ${ddmm(alvo)}. Para cumprir, outra tarefa precisa ser adiada`;
    if (!urgente && fim === undefined)
    {
      prazo = '';
      prazoPorque = '';
      alerta ||= `${primeiro(pessoa.nome)} não tem ${horasBr(horas)} livres nas próximas 12 semanas. Escolha outra pessoa ou adie`;
    }
    else if (!urgente && fim! > peloRitmo && k! > 0)
    {
      prazo = fim!;
      prazoPorque = `${primeiro(pessoa.nome)} só tem ${horasBr(horas)} livres ${nomeDaSemana(semana, k!)}`;
    }
  }
  return { modulo, prioridade, horas, horasPorque, responsavel, responsavelPorque, prazo, prazoPorque, alerta, citado: dataCitada(texto, hoje) };
}
