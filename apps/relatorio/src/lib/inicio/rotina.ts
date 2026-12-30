import { estaConcluido, somarDias, type CardSnapshot } from '@supervisao/core';
import type { Dados } from '../armazenamento.ts';
import type { Rascunho } from '../demandas/comando.ts';
import { fotoDoProjeto } from '../minhasDemandas.ts';
import { chaveDoRelatorio } from '../modelos.ts';
import { textoTeams } from '../saidas.ts';
import { contextoDoRelatorio, periodoDaSemana } from '../semana.ts';

export type DiaRotina = 'segunda' | 'quarta' | 'sexta';

export function diaDaRotina(hoje: string): DiaRotina | undefined
{
  const dia = new Date(`${hoje}T12:00:00Z`).getUTCDay();
  return dia === 1 ? 'segunda' : dia === 3 ? 'quarta' : dia === 5 ? 'sexta' : undefined;
}

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const primeiroNome = (nome: string) => nome.split(' ')[0] ?? nome;
const donoDe = (c: CardSnapshot) => c.responsavelEtapaAtual ?? c.responsaveis[0];
const linha = (c: CardSnapshot, motivo?: string) => `- ${c.codigo} ${c.titulo ?? ''}`.trimEnd() + (motivo ? `: ${motivo}` : '');

function motivoCobranca(c: CardSnapshot, hoje: string): string | undefined
{
  if (c.vencimento && c.vencimento < hoje) return `vencido desde ${ddmm(c.vencimento)}`;
  if (c.vencimento && c.vencimento <= somarDias(hoje, 2)) return `vence ${ddmm(c.vencimento)}`;
  if (c.ritmoPainel === 'atrasado') return 'atrasado no ritmo';
  if (c.ritmoPainel === 'em_risco') return 'em risco no ritmo';
  if (c.etapaAtualStatus === 'parada_na_fila') return 'parado na fila';
  return undefined;
}

function resumoDaCobranca(cards: CardSnapshot[], hoje: string): string
{
  const vencidos = cards.filter((c) => c.vencimento && c.vencimento < hoje).length;
  return [
    `${cards.length} ${cards.length === 1 ? 'item' : 'itens'}`,
    vencidos && `${vencidos} ${vencidos === 1 ? 'vencido' : 'vencidos'}`,
  ].filter(Boolean).join(', ');
}

// quarta: uma mensagem por pessoa, só com o que vence, venceu, está em risco ou parado
export function cobrancas(dados: Dados, projeto: string, hoje: string): Rascunho[]
{
  const abertas = (fotoDoProjeto(dados, projeto)?.cards ?? []).filter((c) => !estaConcluido(c));
  return dados.pessoas
    .filter((p) => !p.removidaDaOrganizacao)
    .flatMap((p): Rascunho[] =>
    {
      const itens = abertas
        .filter((c) => donoDe(c) === p.id)
        .map((c) => ({ c, motivo: motivoCobranca(c, hoje) }))
        .filter((i): i is { c: CardSnapshot; motivo: string } => !!i.motivo);
      if (!itens.length) return [];
      const texto = [`Oi, ${primeiroNome(p.nome)}. Como estão estes itens?`, ...itens.map((i) => linha(i.c, i.motivo)), 'Se algo travou, me diz o que falta que eu ajudo a destravar.'].join('\n');
      return [{ canal: 'teams', chave: p.id, nome: p.nome, titulo: `Cobrança para ${p.nome} (${itens.length})`, resumo: resumoDaCobranca(itens.map((i) => i.c), hoje), texto }];
    });
}

// segunda: e-mail ao gestor com o que vence na semana, por pessoa, e o que já venceu
export function planoDeSegunda(dados: Dados, projeto: string, semana: string): Rascunho | undefined
{
  const sexta = somarDias(semana, 4);
  const abertas = (fotoDoProjeto(dados, projeto)?.cards ?? []).filter((c) => !estaConcluido(c));
  const daSemana = abertas.filter((c) => c.vencimento && c.vencimento >= semana && c.vencimento <= sexta);
  const vencidas = abertas.filter((c) => c.vencimento && c.vencimento < semana);
  if (!daSemana.length && !vencidas.length) return undefined;
  const nome = (id?: string) => dados.pessoas.find((p) => p.id === id)?.nome ?? 'Sem responsável';
  const grupos = new Map<string, CardSnapshot[]>();
  for (const c of daSemana.sort((a, b) => (a.vencimento ?? '').localeCompare(b.vencimento ?? ''))) grupos.set(nome(donoDe(c)), [...(grupos.get(nome(donoDe(c))) ?? []), c]);
  const corpo = [
    'Olá,',
    '',
    `Estas são as entregas previstas para a semana de ${ddmm(semana)} a ${ddmm(sexta)} em ${projeto}:`,
    ...[...grupos].flatMap(([pessoa, cards]) => ['', pessoa, ...cards.map((c) => linha(c, `prazo ${ddmm(c.vencimento!)}`))]),
    ...(vencidas.length ? ['', `Já vencidas e em tratamento: ${vencidas.map((c) => c.codigo).join(', ')}.`] : []),
    '',
    'Mariana Coutinho',
  ].join('\n');
  return { canal: 'email', chave: 'gestor', nome: 'Gestor', titulo: 'E-mail do plano da semana', assunto: `Plano da semana ${ddmm(semana)} ${projeto}`, texto: corpo };
}

// sexta: a mesma mensagem de Teams do relatório semanal
export function fechamentoDeSexta(dados: Dados, projeto: string, semana: string): Rascunho | undefined
{
  const periodo = periodoDaSemana(semana);
  const texto = textoTeams(dados, contextoDoRelatorio(dados, periodo, projeto), dados.relatorios[chaveDoRelatorio(periodo)] ?? {}).trim();
  return texto ? { canal: 'teams', chave: 'gestor', nome: 'Gestor', titulo: 'Teams do fechamento da semana', texto } : undefined;
}

export function rotinaDoDia(dados: Dados, projeto: string, hoje: string, semana: string): Rascunho[]
{
  const dia = diaDaRotina(hoje);
  if (dia === 'segunda') return [planoDeSegunda(dados, projeto, semana)].filter((r): r is Rascunho => !!r);
  if (dia === 'quarta') return cobrancas(dados, projeto, hoje);
  if (dia === 'sexta')
  {
    try
    {
      return [fechamentoDeSexta(dados, projeto, semana)].filter((r): r is Rascunho => !!r);
    }
    catch
    {
      return [];
    }
  }
  return [];
}
