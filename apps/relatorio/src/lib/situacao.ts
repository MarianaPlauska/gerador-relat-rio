import type { CardSnapshot } from '@supervisao/core';
import type { Dados, NotasRelatorio } from './armazenamento.ts';
import { limparGlifo } from './textosExecutivo.ts';
import { dataMedia, semaforoDoRelatorio, sinaisDaSituacao, type Contexto } from './semana.ts';

export const NOMES_SITUACAO = { verde: 'No caminho', amarelo: 'Atenção', vermelho: 'Em risco' } as const;

export function formatarEmissao(iso?: string): string
{
  if (!iso) return new Date().toLocaleDateString('pt-BR');
  const [ano, mes, dia] = iso.split('-').map(Number);
  if (!ano || !mes || !dia) return iso;
  return new Date(ano, mes - 1, dia).toLocaleDateString('pt-BR');
}

function num(n: number): string
{
  return n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
}

function lista(itens: string[]): string
{
  if (itens.length <= 1) return itens[0] ?? '';
  if (itens.length === 2) return `${itens[0]} e ${itens[1]}`;
  return `${itens.slice(0, -1).join(', ')} e ${itens.at(-1)}`;
}

function primeiroNome(nome: string): string
{
  return nome.split(' ')[0] || nome;
}

function frenteDe(c: CardSnapshot): string | undefined
{
  const bruto = c.titulo || c.assunto || '';
  const partes = bruto.split(/\s*(?:>|›)\s*/).map((s) => s.trim()).filter((s) => s.length > 1 && s.length <= 32);
  const ultima = partes.length >= 2 ? partes.at(-1) : undefined;
  if (ultima && !/^\d+$/.test(ultima)) return ultima.replace(/\.$/, '');
  if (c.sistema && c.sistema.length <= 32) return c.sistema;
  return undefined;
}

function textoGerado(dados: Dados, ctx: Contexto, notas: NotasRelatorio): { texto: string; fatos: string }
{
  const sinais = sinaisDaSituacao(ctx, notas);
  const nome = (id?: string) => dados.pessoas.find((p) => p.id === id)?.nome ?? id ?? 'Sem responsável';
  const dono = (c: CardSnapshot) => c.responsavelEtapaAtual ?? c.responsaveis[0];
  const ativas = sinais.abertas.length;
  const citadas = sinais.criticas.slice(0, 3).map((c) => c.codigo);
  const criticaTexto = sinais.criticas.length === 0
    ? ''
    : sinais.criticas.length === 1
      ? `, sendo 1 crítica (${lista(citadas)})`
      : sinais.criticas.length <= 3
        ? `, sendo ${sinais.criticas.length} críticas (${lista(citadas)})`
        : `, sendo ${sinais.criticas.length} críticas, entre elas ${lista(citadas)}`;
  const saude = ativas === 0
    ? 'Nenhuma demanda aberta nesta leitura.'
    : sinais.acompanhamento.length === 0
      ? `${ativas} ${ativas === 1 ? 'demanda ativa, no ritmo' : 'demandas ativas, todas no ritmo'}.${ctx.atual.foto?.totais.dentroDoPrazoPct !== undefined ? ` Prazo em ${num(ctx.atual.foto.totais.dentroDoPrazoPct)}%${ctx.meta !== undefined ? `, na meta de ${num(ctx.meta)}%` : ''}.` : ''}`
      : `${ativas} ${ativas === 1 ? 'demanda ativa' : 'demandas ativas'}: ${sinais.noRitmo.length} no ritmo e ${sinais.acompanhamento.length} em acompanhamento próximo${criticaTexto}.`;

  const porPessoa = new Map<string, { nome: string; horas: number; capacidade: number }>();
  for (const card of sinais.abertas)
  {
    const id = dono(card);
    if (!id) continue;
    const pessoa = dados.pessoas.find((p) => p.id === id);
    const atual = porPessoa.get(id) ?? { nome: primeiroNome(nome(id)), horas: 0, capacidade: pessoa?.capacidadeHorasSemana || 40 };
    atual.horas += card.horasEstimadas ?? 0;
    porPessoa.set(id, atual);
  }
  const cargas = [...porPessoa.values()]
    .filter((p) => p.horas > 0)
    .map((p) => ({ ...p, pct: Math.round((p.horas / (p.capacidade || 1)) * 100) }))
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 2);
  const porFrente = new Map<string, number>();
  for (const card of sinais.abertas)
  {
    const frente = frenteDe(card);
    if (!frente) continue;
    porFrente.set(frente, (porFrente.get(frente) ?? 0) + (card.horasEstimadas ?? 0));
  }
  const frentes = [...porFrente.entries()].filter(([, horas]) => horas > 0).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([frente]) => frente);
  const carga = cargas.length
    ? `A carga concentra em ${lista(cargas.map((p) => `${p.nome} (${num(p.horas)}h de ${num(p.capacidade)}h, ${p.pct}%)`))}${frentes.length ? `, sobretudo em ${lista(frentes)}` : ''}.`
    : 'Sem horas estimadas por pessoa nesta leitura.';

  const porData = new Map<string, string[]>();
  for (const card of sinais.em48)
  {
    const quando = dataMedia(card.vencimento ?? card.previsao);
    const chave = quando === '-' ? 'sem data' : quando;
    porData.set(chave, [...(porData.get(chave) ?? []), card.codigo]);
  }
  const janelas = [...porData.entries()].map(([data, ids]) => data === 'sem data' ? lista(ids) : `${lista(ids)} em ${data}`);
  const criticasFora = sinais.criticas.filter((c) => !sinais.em48.some((e) => e.codigo === c.codigo)).slice(0, 3).map((c) => c.codigo);
  const foco = janelas.length
    ? `Atenção imediata: ${lista(janelas)}${criticasFora.length ? `. Prioridade crítica também em ${lista(criticasFora)}` : ''}.`
    : criticasFora.length
      ? `Prioridade crítica ou atraso em ${lista(criticasFora)}. Nenhum outro prazo ate 48h.`
      : 'Nenhum prazo ate 48h nem prioridade crítica nesta leitura.';

  const bullets = [saude, carga, foco].map((linha) => `- ${limparGlifo(linha)}`);
  const fatos = [
    `Situação: ${sinais.cor ? NOMES_SITUACAO[sinais.cor] : 'não definida'}`,
    `Ativas: ${ativas}. No ritmo: ${sinais.noRitmo.length}. Acompanhamento: ${sinais.acompanhamento.length}. Críticas: ${sinais.criticas.map((c) => c.codigo).join(', ') || 'nenhuma'}.`,
    `Prazo ate 48h: ${sinais.em48.map((c) => c.codigo).join(', ') || 'nenhum'}.`,
    ...bullets,
  ].join('\n');
  return { texto: bullets.join('\n'), fatos };
}

const textoVelho = (texto: string) => /Ritmo no painel:/.test(texto);

export function explicarSituacao(dados: Dados, ctx: Contexto, notas: NotasRelatorio): { nome: string; texto: string; fatos: string }
{
  const cor = semaforoDoRelatorio(ctx, notas);
  const gerado = textoGerado(dados, ctx, notas);
  const salvo = notas.porqueSituacao;
  const usarSalvo = salvo !== undefined && !textoVelho(salvo);
  return {
    nome: cor ? NOMES_SITUACAO[cor] : '',
    texto: usarSalvo ? limparGlifo(salvo) : gerado.texto,
    fatos: gerado.fatos,
  };
}
