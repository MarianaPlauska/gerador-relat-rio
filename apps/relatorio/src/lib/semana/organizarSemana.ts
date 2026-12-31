import { definicoesPadrao, ehDiaUtil, estaConcluido, normalCdf, pessoasDoProjeto, somarDias, type CardSnapshot, type Pessoa, type Snapshot } from '@supervisao/core';
import type { Dados } from '../armazenamento.ts';
import type { Rascunho } from '../demandas/comando.ts';
import type { DadosOrbis } from '../demandas/crudDemandas.ts';
import { tituloLimpoDemanda } from '../dossie/guiaDossie.ts';
import { estimarHorasContextuaisDossie } from '../dossie/parserAvantExpandido.ts';
import { categoriaDoTipo, configDe } from '../fluxo/motorFluxo.ts';
import { horasDaDemanda, pessoaDoCard } from '../visao.ts';
import { ehCritico } from './acordos.ts';
import { foraDoPlano } from '../demandas/entrada.ts';
import { desfazerMudanca, foraDaSemana, moverParaSemana, type Desfazer } from './checklistSemana.ts';

// Propõe a semana de cada pessoa: o que cabe, o que passa para outra pessoa e o que vai para as próximas semanas.
// Só conta, sem IA. Nada é gravado antes de aplicarPlano.

// em 85% dos casos a tarefa leva até 1,8 vez o previsto, a mesma margem do dossiê
export const FATOR_P85 = 1.8;
const DISPERSAO = Math.log(FATOR_P85) / 1.0364;
const SEMANAS_A_FRENTE = 12;
const SEMANAS_DE_RITMO = 8;
const MINIMO_DE_OBSERVACOES = 20;
// menos do que isso não vale abrir uma tarefa grande no fim da semana
const PARTE_MINIMA = 2;

export interface TarefaPlano
{
  codigo: string;
  titulo: string;
  sistema: string;
  projeto: string;
  prazo?: string;
  diasVencida: number;
  horas: number;
  horasEstimadas: boolean;
  motivo: string;
  agora?: boolean;
  chancePct?: number;
  // tarefa maior que uma semana: horas que sobram para depois
  sobra?: number;
  veioDe?: { id: string; nome: string };
}

export interface SaidaPlano extends TarefaPlano
{
  semana?: string;
  passaDoPrazo: boolean;
}

export interface PessoaPlano
{
  id: string;
  nome: string;
  capacidade: number;
  reserva: number;
  usadas: number;
  chanceTudoPct?: number;
  nesta: TarefaPlano[];
  depois: SaidaPlano[];
  espera: TarefaPlano[];
  // o que sobra em cada semana depois da proposta: a primeira é a planejada
  vagas: { livre: number; reserva: number }[];
}

export interface RitmoPlano
{
  abertas: number;
  porSemana?: number;
  semanasParaZerar?: number;
  // de uma leitura para a seguinte, cerca de uma semana depois
  transicao?: { observacoes: number; emDiaParaAtraso: number; atrasadaParaConcluida: number };
}

export interface PlanoSemana
{
  semana: string;
  sexta: string;
  hoje: string;
  diasUteis: number;
  bufferPct: number;
  pessoas: PessoaPlano[];
  semDono: TarefaPlano[];
  total: number;
  ritmo: RitmoPlano;
}

export interface OpcoesPlano
{
  projetos: string[];
  semana: string;
  hoje: string;
  permitirTroca?: boolean;
  // escolhas dela por cima da proposta
  manter?: string[];
  adiar?: string[];
}

const umaCasa = (n: number) => Math.round(n * 10) / 10;
const pastaDe = (dados: Dados, foto: Snapshot) => (foto.pasta ?? dados.prefixo ?? 'DEV').toUpperCase();
export const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const feriados = definicoesPadrao.feriados;

function fotosDe(dados: Dados, projeto: string): Snapshot[]
{
  return dados.fotos
    .filter((f) => pastaDe(dados, f) === projeto.toUpperCase() && (f.cards?.length ?? 0) > 0)
    .sort((a, b) => a.data.localeCompare(b.data));
}

export const fotoDaProposta = (dados: Dados, projeto: string, sexta: string): Snapshot | undefined => fotosDe(dados, projeto).filter((f) => f.data <= sexta).at(-1);

function diasDaPessoa(pessoa: Pessoa, de: string, ate: string): number
{
  let dias = 0;
  for (let dia = de; dia <= ate; dia = somarDias(dia, 1))
  {
    if (ehDiaUtil(dia, feriados) && !(pessoa.ausencias ?? []).some((a) => a.de <= dia && dia <= a.ate)) dias += 1;
  }
  return dias;
}

// chance de a carga caber na capacidade, com a variação normal das estimativas
export function chanceDeCaber(carga: number, capacidade: number): number
{
  if (carga <= 0) return 99;
  if (capacidade <= 0) return 1;
  return Math.min(99, Math.max(1, Math.round(normalCdf(Math.log(capacidade / carga) / DISPERSAO) * 100)));
}

interface Vaga
{
  livre: number;
  reserva: number;
}

// suporte usa primeiro a reserva da semana; o resto só entra no que está livre
function ocupar(vaga: Vaga, horas: number, usaReserva: boolean): boolean
{
  const daReserva = usaReserva ? Math.min(horas, vaga.reserva) : 0;
  if (horas - daReserva > vaga.livre + 0.01) return false;
  vaga.reserva -= daReserva;
  vaga.livre -= horas - daReserva;
  return true;
}

// a primeira semana à frente com vaga; tarefa maior que uma semana ocupa as semanas seguidas a partir dela
function ocuparDepois(vagas: Vaga[], horas: number, semanaCheia: number, suporte: boolean): number
{
  if (horas <= semanaCheia) return vagas.findIndex((vaga, i) => i > 0 && ocupar(vaga, horas, suporte));
  const primeira = vagas.findIndex((vaga, i) => i > 0 && vaga.livre >= PARTE_MINIMA);
  let falta = horas;
  for (let i = primeira; i > 0 && i < vagas.length && falta > 0; i++)
  {
    const parte = Math.min(falta, vagas[i]!.livre);
    vagas[i]!.livre -= parte;
    falta -= parte;
  }
  return primeira;
}

const comecou = (card: CardSnapshot) => card.etapaAtualStatus === 'rodando' || /andamento/i.test(card.statusCard ?? '');

function montarTarefa(card: CardSnapshot, projeto: string, prazo: string, hoje: string): TarefaPlano
{
  const feito = card.etapasTotal && card.etapasConcluidas !== undefined ? card.etapasConcluidas / card.etapasTotal : 0;
  const informadas = horasDaDemanda(card);
  const inteira = informadas || estimarHorasContextuaisDossie({ modulo: card.sistema ?? '', prioridade: card.prioridadeCard ?? '', titulo: card.titulo ?? '', ...(card.descricaoCompleta ? { descricao: card.descricaoCompleta } : {}) });
  const vencida = !!prazo && prazo < hoje;
  const motivo = [
    vencida ? `Venceu em ${ddmm(prazo)}` : prazo ? `Prazo ${ddmm(prazo)}` : 'Sem prazo',
    ehCritico(card) ? 'crítica' : /alta/i.test(card.prioridadeCard ?? '') ? 'prioridade alta' : '',
    comecou(card) ? 'já começou' : '',
  ].filter(Boolean).join(', ');
  return {
    codigo: card.codigo,
    titulo: tituloLimpoDemanda(card.titulo?.trim() || card.codigo).replace(/\s*[—–]\s*/g, ' - '),
    sistema: card.sistema ?? '',
    projeto,
    ...(prazo ? { prazo } : {}),
    diasVencida: vencida ? Math.round((Date.parse(hoje) - Date.parse(prazo)) / 86_400_000) : 0,
    horas: Math.max(0.5, Math.round(inteira * Math.max(0.2, 1 - feito) * 2) / 2),
    horasEstimadas: !informadas,
    motivo,
  };
}

interface Candidata
{
  tarefa: TarefaPlano;
  dono?: Pessoa;
  ordem: number;
  peso: number;
  urgente: boolean;
  suporte: boolean;
}

export function calcularRitmo(dados: Dados, projetos: string[], abertas: number, hoje: string): RitmoPlano
{
  const desde = somarDias(hoje, -7 * SEMANAS_DE_RITMO);
  const grupos = projetos.map((p) => fotosDe(dados, p));
  const entregues = new Set(grupos.flat().flatMap((f) => f.cards).filter((c) => estaConcluido(c) && c.concluidoEm && c.concluidoEm > desde && c.concluidoEm <= hoje).map((c) => c.codigo));
  const porSemana = entregues.size / SEMANAS_DE_RITMO;

  const conta = { emDia: 0, emDiaAtraso: 0, atrasada: 0, atrasadaFechou: 0 };
  for (const fotos of grupos)
  {
    for (const foto of fotos)
    {
      const seguinte = fotos.find((f) => f.data >= somarDias(foto.data, 5) && f.data <= somarDias(foto.data, 10));
      if (!seguinte) continue;
      const depois = new Map(seguinte.cards.map((c) => [c.codigo, c]));
      for (const card of foto.cards)
      {
        const prazo = card.vencimento ?? card.previsao;
        const outro = depois.get(card.codigo);
        if (estaConcluido(card) || !prazo || !outro) continue;
        const fechou = estaConcluido(outro);
        if (prazo < foto.data)
        {
          conta.atrasada += 1;
          if (fechou) conta.atrasadaFechou += 1;
        }
        else
        {
          conta.emDia += 1;
          if (!fechou && (outro.vencimento ?? outro.previsao ?? prazo) < seguinte.data) conta.emDiaAtraso += 1;
        }
      }
    }
  }
  const observacoes = conta.emDia + conta.atrasada;
  return {
    abertas,
    ...(porSemana > 0 ? { porSemana: umaCasa(porSemana), semanasParaZerar: umaCasa(abertas / porSemana) } : {}),
    ...(observacoes >= MINIMO_DE_OBSERVACOES && conta.emDia && conta.atrasada
      ? { transicao: { observacoes, emDiaParaAtraso: Math.round((conta.emDiaAtraso / conta.emDia) * 100), atrasadaParaConcluida: Math.round((conta.atrasadaFechou / conta.atrasada) * 100) } }
      : {}),
  };
}

export function organizarSemana(dados: DadosOrbis, opcoes: OpcoesPlano): PlanoSemana
{
  const { semana, hoje, permitirTroca = true } = opcoes;
  const projetos = opcoes.projetos.map((p) => p.toUpperCase());
  const manter = new Set(opcoes.manter);
  const adiar = new Set(opcoes.adiar);
  const sexta = somarDias(semana, 4);
  const inicio = hoje > semana ? hoje : semana;
  const gov = dados.governancaSemanal?.[semana] ?? {};
  const config = configDe(dados.fluxo);
  const semPlano = foraDoPlano(dados, sexta);

  const equipe = new Map<string, Pessoa>();
  const abertas: { card: CardSnapshot; projeto: string }[] = [];
  // já foram para outra semana: não entram na proposta, mas ocupam a vaga de lá
  const marcadas: { card: CardSnapshot; projeto: string }[] = [];
  const sistemasDe = new Map<string, Set<string>>();
  for (const projeto of projetos)
  {
    const cards = fotoDaProposta(dados, projeto, sexta)?.cards ?? [];
    for (const pessoa of pessoasDoProjeto(dados.pessoas, cards.filter((c) => !estaConcluido(c)), projeto)) equipe.set(pessoa.id, pessoa);
    for (const card of cards)
    {
      const dono = pessoaDoCard(card, dados.pessoas);
      if (dono && card.sistema) sistemasDe.set(dono.id, (sistemasDe.get(dono.id) ?? new Set()).add(card.sistema));
      if (!estaConcluido(card) && !/cancel/i.test(card.statusCard ?? '') && !semPlano.has(card.codigo)) (foraDaSemana(gov, card.codigo) ? marcadas : abertas).push({ card, projeto });
    }
  }
  const pessoas = [...equipe.values()];

  const capacidades = new Map<string, number>();
  const semanasCheias = new Map<string, number>();
  const vagas = new Map<string, Vaga[]>();
  for (const p of pessoas)
  {
    const porDia = (p.capacidadeHorasSemana || 40) / 5;
    const buffer = (config.bufferPorPessoa[p.id] ?? config.bufferPct) / 100;
    semanasCheias.set(p.id, 5 * porDia * (1 - buffer));
    const extras = (gov.intercorrencias ?? []).filter((i) => i.pessoa === p.nome).reduce((s, i) => s + (i.horas || 0), 0);
    vagas.set(p.id, Array.from({ length: SEMANAS_A_FRENTE + 1 }, (_, k) =>
    {
      const segunda = somarDias(semana, 7 * k);
      const horas = Math.max(0, porDia * diasDaPessoa(p, k ? segunda : inicio, somarDias(segunda, 4)) - (k ? 0 : extras));
      if (!k) capacidades.set(p.id, umaCasa(horas));
      return { livre: horas * (1 - buffer), reserva: horas * buffer };
    }));
  }

  for (const { card, projeto } of marcadas)
  {
    const dono = pessoaDoCard(card, pessoas);
    const prazo = gov.prazoAssumido?.[card.codigo] ?? '';
    const vaga = dono && prazo > sexta ? vagas.get(dono.id)?.[Math.floor((Date.parse(prazo) - Date.parse(semana)) / 604_800_000)] : undefined;
    if (vaga) vaga.livre = Math.max(0, vaga.livre - montarTarefa(card, projeto, prazo, hoje).horas);
  }

  const candidatas: Candidata[] = [];
  const espera = new Map<string, TarefaPlano[]>();
  const semDono: TarefaPlano[] = [];
  for (const { card, projeto } of abertas)
  {
    const dono = pessoaDoCard(card, pessoas);
    const prazo = (gov.prazoAssumido?.[card.codigo] || card.vencimento || card.previsao || '').slice(0, 10);
    const nestaSemana = !!prazo && prazo <= sexta;
    const critica = ehCritico(card);
    const alta = /alta/i.test(card.prioridadeCard ?? '');
    const tarefa = montarTarefa(card, projeto, prazo, hoje);
    if ((card.comQuem && card.comQuem !== 'com_a_gente') || /aguardando/i.test(card.statusCard ?? ''))
    {
      if (dono) espera.set(dono.id, [...(espera.get(dono.id) ?? []), tarefa]);
      else semDono.push(tarefa);
      continue;
    }
    candidatas.push({
      tarefa,
      ...(dono ? { dono } : {}),
      ordem: manter.has(card.codigo) ? -1 : critica && nestaSemana ? 0 : comecou(card) ? 1 : nestaSemana ? 2 : critica || alta ? 3 : prazo ? 4 : 5,
      peso: critica ? 0 : alta ? 1 : 2,
      urgente: nestaSemana || critica,
      suporte: categoriaDoTipo(card.sistema) === 'suporte',
    });
  }
  candidatas.sort((a, b) => a.ordem - b.ordem
    || (a.tarefa.prazo ?? '9999').localeCompare(b.tarefa.prazo ?? '9999')
    || a.peso - b.peso
    || a.tarefa.horas - b.tarefa.horas
    || a.tarefa.codigo.localeCompare(b.tarefa.codigo));

  const posicao = new Map(candidatas.map((c, i) => [c.tarefa.codigo, i]));

  const nesta = new Map<string, TarefaPlano[]>(pessoas.map((p) => [p.id, []]));
  const depois = new Map<string, SaidaPlano[]>(pessoas.map((p) => [p.id, []]));
  const sobraram: Candidata[] = [];
  for (const c of candidatas)
  {
    const vaga = c.dono && vagas.get(c.dono.id)![0]!;
    if (!vaga || !c.dono || adiar.has(c.tarefa.codigo))
    {
      sobraram.push(c);
      continue;
    }
    // o que ela mandou manter pode usar a reserva, mas nunca passa da capacidade
    if (ocupar(vaga, c.tarefa.horas, c.suporte || manter.has(c.tarefa.codigo)))
    {
      nesta.get(c.dono.id)!.push(c.tarefa);
      continue;
    }
    const semanaCheia = semanasCheias.get(c.dono.id)!;
    const parte = Math.floor(vaga.livre * 2) / 2;
    if (c.tarefa.horas > semanaCheia && parte >= PARTE_MINIMA)
    {
      vaga.livre -= parte;
      ocuparDepois(vagas.get(c.dono.id)!, c.tarefa.horas - parte, semanaCheia, false);
      nesta.get(c.dono.id)!.push({ ...c.tarefa, horas: parte, sobra: c.tarefa.horas - parte, motivo: `${c.tarefa.motivo}, maior que uma semana` });
      continue;
    }
    sobraram.push(c);
  }

  for (const c of sobraram)
  {
    const adiada = adiar.has(c.tarefa.codigo);
    if (!adiada && (!c.dono || (permitirTroca && c.urgente)))
    {
      const colega = pessoas
        .filter((p) => p.id !== c.dono?.id && (!c.tarefa.sistema || sistemasDe.get(p.id)?.has(c.tarefa.sistema)))
        .sort((a, b) => vagas.get(b.id)![0]!.livre - vagas.get(a.id)![0]!.livre || a.nome.localeCompare(b.nome))[0];
      if (colega && ocupar(vagas.get(colega.id)![0]!, c.tarefa.horas, false))
      {
        nesta.get(colega.id)!.push({ ...c.tarefa, veioDe: c.dono ? { id: c.dono.id, nome: c.dono.nome } : { id: '', nome: 'sem responsável' } });
        continue;
      }
    }
    if (!c.dono)
    {
      semDono.push(c.tarefa);
      continue;
    }
    const k = ocuparDepois(vagas.get(c.dono.id)!, c.tarefa.horas, semanasCheias.get(c.dono.id)!, c.suporte);
    const destino = k > 0 ? somarDias(semana, 7 * k) : undefined;
    depois.get(c.dono.id)!.push({ ...c.tarefa, ...(destino ? { semana: destino } : {}), passaDoPrazo: !!c.tarefa.prazo && (!destino || somarDias(destino, 4) > c.tarefa.prazo) });
  }

  const planos = pessoas.map((p): PessoaPlano =>
  {
    const capacidade = capacidades.get(p.id)!;
    const porDia = (p.capacidadeHorasSemana || 40) / 5;
    let carga = 0;
    const lista = nesta.get(p.id)!.toSorted((a, b) => posicao.get(a.codigo)! - posicao.get(b.codigo)!).map((t, i): TarefaPlano =>
    {
      carga += t.horas;
      const ate = t.prazo && t.prazo >= inicio && t.prazo < sexta ? Math.min(capacidade, porDia * diasDaPessoa(p, inicio, t.prazo)) : capacidade;
      return { ...t, ...(i < config.wipMax ? { agora: true } : {}), ...(t.sobra ? {} : { chancePct: chanceDeCaber(carga, ate) }) };
    });
    const buffer = config.bufferPorPessoa[p.id] ?? config.bufferPct;
    return {
      id: p.id,
      nome: p.nome,
      capacidade,
      reserva: umaCasa((capacidade * buffer) / 100),
      usadas: umaCasa(carga),
      ...(lista.length ? { chanceTudoPct: chanceDeCaber(carga, capacidade) } : {}),
      nesta: lista,
      depois: depois.get(p.id)!,
      espera: espera.get(p.id) ?? [],
      vagas: vagas.get(p.id)!,
    };
  }).filter((p) => p.nesta.length || p.depois.length || p.espera.length || p.capacidade > 0)
    .sort((a, b) => b.nesta.length + b.depois.length - a.nesta.length - a.depois.length || a.nome.localeCompare(b.nome));

  return {
    semana,
    sexta,
    hoje,
    diasUteis: diasDaPessoa({ id: '', nome: '', capacidadeHorasSemana: 40 }, inicio, sexta),
    bufferPct: config.bufferPct,
    pessoas: planos,
    semDono,
    total: abertas.length,
    ritmo: calcularRitmo(dados, projetos, abertas.length, hoje),
  };
}

export interface ResumoPlano
{
  cabem: number;
  depois: number;
  trocas: number;
  vencidas: number;
}

export function resumirPlano(plano: PlanoSemana): ResumoPlano
{
  const todas = plano.pessoas.flatMap((p) => [...p.nesta, ...p.depois, ...p.espera]);
  return {
    cabem: plano.pessoas.reduce((s, p) => s + p.nesta.length, 0),
    depois: plano.pessoas.reduce((s, p) => s + p.depois.length, 0),
    trocas: plano.pessoas.reduce((s, p) => s + p.nesta.filter((t) => t.veioDe).length, 0),
    vencidas: [...todas, ...plano.semDono].filter((t) => t.diasVencida > 0).length,
  };
}

// troca o dono do card na leitura usada e nas mais novas; devolve quem era para o desfazer
function trocarDono(dados: Dados, projeto: string, sexta: string, codigo: string, dono: { responsavelEtapaAtual?: string | undefined; responsaveis: string[] }): typeof dono | undefined
{
  const base = fotoDaProposta(dados, projeto, sexta);
  const antes = base?.cards.find((c) => c.codigo === codigo);
  if (!base || !antes) return undefined;
  dados.fotos = dados.fotos.map((f) => (pastaDe(dados, f) === projeto && f.data >= base.data && f.cards?.some((c) => c.codigo === codigo)
    ? { ...f, cards: f.cards.map((c) =>
      {
        if (c.codigo !== codigo) return c;
        const { responsavelEtapaAtual: _antigo, ...resto } = c;
        return { ...resto, responsaveis: dono.responsaveis, ...(dono.responsavelEtapaAtual ? { responsavelEtapaAtual: dono.responsavelEtapaAtual } : {}) };
      }) }
    : f));
  return { responsavelEtapaAtual: antes.responsavelEtapaAtual, responsaveis: antes.responsaveis };
}

// grava a proposta e devolve como voltar atrás, sobre os dados do momento do desfazer
export function aplicarPlano(dados: DadosOrbis, plano: PlanoSemana, por: string, em: string): (dados: DadosOrbis) => void
{
  const copias: Desfazer[] = [];
  const porSemana = new Map<string, string[]>();
  for (const t of plano.pessoas.flatMap((p) => p.depois)) if (t.semana) porSemana.set(t.semana, [...(porSemana.get(t.semana) ?? []), t.codigo]);
  for (const [destino, codigos] of porSemana) copias.push(moverParaSemana(dados, plano.semana, destino, codigos, em));

  const donos: { projeto: string; codigo: string; antes: NonNullable<ReturnType<typeof trocarDono>> }[] = [];
  for (const p of plano.pessoas)
  {
    for (const t of p.nesta)
    {
      if (!t.veioDe) continue;
      const antes = trocarDono(dados, t.projeto, plano.sexta, t.codigo, { responsavelEtapaAtual: p.id, responsaveis: [p.id] });
      if (!antes) continue;
      donos.push({ projeto: t.projeto, codigo: t.codigo, antes });
      dados.transicoes = [...(dados.transicoes ?? []), { codigo: t.codigo, campo: 'responsavel', de: t.veioDe.id, para: p.id, em, por }];
    }
  }
  return (atuais) =>
  {
    for (const copia of copias.toReversed()) desfazerMudanca(atuais, copia);
    for (const d of donos) trocarDono(atuais, d.projeto, plano.sexta, d.codigo, d.antes);
    const trocados = new Set(donos.map((d) => d.codigo));
    atuais.transicoes = (atuais.transicoes ?? []).filter((t) => !(t.campo === 'responsavel' && t.em === em && trocados.has(t.codigo)));
  };
}

const primeiroNome = (nome: string) => nome.split(' ')[0] ?? nome;
const curto = (titulo: string) => (titulo.length > 90 ? `${titulo.slice(0, 87).trimEnd()}...` : titulo);
const horasBr = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}h`;

function mensagemDaPessoa(plano: PlanoSemana, p: PessoaPlano): string
{
  const linha = (t: TarefaPlano) => `- ${t.codigo} ${curto(t.titulo)} (${t.diasVencida ? `venceu em ${ddmm(t.prazo!)}` : t.prazo ? `prazo ${ddmm(t.prazo)}` : 'sem prazo'}, ${horasBr(t.horas)})${t.veioDe?.id ? `, passa de ${primeiroNome(t.veioDe.nome)} para você` : ''}`;
  const agora = p.nesta.filter((t) => t.agora);
  const sequencia = p.nesta.filter((t) => !t.agora);
  const vencidas = p.nesta.filter((t) => t.diasVencida);
  const outraData = p.depois.filter((t) => t.semana);
  return [
    `Oi, ${primeiroNome(p.nome)}. Esta é a sua semana de ${ddmm(plano.semana)} a ${ddmm(plano.sexta)}.`,
    ...(agora.length ? ['', 'Comece por:', ...agora.map(linha)] : []),
    ...(sequencia.length ? ['', 'Na sequência:', ...sequencia.map(linha)] : []),
    ...(p.espera.length ? ['', 'Cobrar retorno de quem está com:', ...p.espera.map((t) => `- ${t.codigo} ${curto(t.titulo)}`)] : []),
    ...(outraData.length ? ['', `Não precisa mexer agora: ${outraData.map((t) => `${t.codigo} (semana de ${ddmm(t.semana!)})`).join(', ')}.`] : []),
    ...(vencidas.length ? ['', `${vencidas.length === 1 ? 'Uma tarefa já passou' : `${vencidas.length} tarefas já passaram`} do prazo. Me diz hoje o que falta para fechar e se algo travou.`] : ['', 'Se algo travar, me avisa no mesmo dia.']),
  ].join('\n');
}

export function mensagensDoPlano(plano: PlanoSemana, eu?: string): Rascunho[]
{
  const equipe = plano.pessoas.filter((p) => p.id !== eu && (p.nesta.length || p.espera.length));
  const comTarefa = plano.pessoas.filter((p) => p.nesta.length);
  if (!comTarefa.length) return [];
  const vencidas = plano.pessoas.flatMap((p) => [...p.nesta, ...p.depois].filter((t) => t.diasVencida).map((t) => ({ t, nome: p.nome })));
  const novasDatas = plano.pessoas.flatMap((p) => p.depois.filter((t) => t.passaDoPrazo));
  const gestor = [
    'Olá,',
    '',
    `Este é o plano da equipe para a semana de ${ddmm(plano.semana)} a ${ddmm(plano.sexta)}.`,
    ...comTarefa.flatMap((p) => ['', `${p.nome}, ${horasBr(p.usadas)} de ${horasBr(p.capacidade)}:`, ...p.nesta.map((t) => `- ${t.codigo} ${curto(t.titulo)}`)]),
    ...(vencidas.length ? ['', 'Tarefas que já passaram do prazo:', ...vencidas.map(({ t, nome }) => `- ${t.codigo} com ${primeiroNome(nome)}, venceu em ${ddmm(t.prazo!)}`)] : []),
    ...(novasDatas.length ? ['', 'Precisam de nova data, porque não cabem antes do prazo:', ...novasDatas.map((t) => `- ${t.codigo}${t.semana ? `, cabe na semana de ${ddmm(t.semana)}` : ', sem vaga nas próximas 12 semanas'}`)] : []),
    '',
    'Mariana Coutinho',
  ].join('\n');
  return [
    ...equipe.map((p): Rascunho => ({
      canal: 'teams',
      chave: p.id,
      nome: p.nome,
      titulo: `Semana de ${p.nome}`,
      resumo: [`${p.nesta.length} ${p.nesta.length === 1 ? 'tarefa' : 'tarefas'}`, ...(p.nesta.some((t) => t.diasVencida) ? [`${p.nesta.filter((t) => t.diasVencida).length} fora do prazo`] : [])].join(', '),
      texto: mensagemDaPessoa(plano, p),
    })),
    { canal: 'email', chave: 'gestor', nome: 'Gestor', titulo: 'E-mail do plano para a gestão', assunto: `Plano da semana ${ddmm(plano.semana)} a ${ddmm(plano.sexta)}`, texto: gestor },
  ];
}
