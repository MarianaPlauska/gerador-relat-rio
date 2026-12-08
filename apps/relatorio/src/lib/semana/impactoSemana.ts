import { estaConcluido, type CardSnapshot, type Pessoa } from '@supervisao/core';
import type { GovernancaSemana } from '../armazenamento.ts';
import { emAndamento } from '../fluxo/motorFluxo.ts';
import { cores } from '../graficos.ts';
import { dataDaDemanda, horasDaDemanda, nomeDoDono, pessoaDoCard } from '../visao.ts';

const umaCasa = (n: number): number => Math.round(n * 10) / 10;
const normCodigo = (codigo?: string): string => (codigo ?? '').trim().toUpperCase().replace(/\s+/g, '');
const esc = (texto: string): string =>
  texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cortar = (texto: string, max: number): string =>
  texto.length > max ? `${texto.slice(0, max - 1).trimEnd()}…` : texto;

export interface ItemExcedenteImpacto
{
  codigo: string;
  titulo: string;
  responsavel: string;
  horas: number;
  motivo: string;
  impactados: { codigo: string; titulo: string }[];
  impactoTexto: string;
  resumoImpacto: string;
}

export interface NoDependencia
{
  codigo: string;
  titulo: string;
  responsavel: string;
  status: 'Concluída' | 'Atrasada' | 'Parada' | 'Em andamento' | 'Na fila';
  tom: 'ok' | 'danger' | 'warn' | 'brand' | 'neutral';
  motivoAtraso: string;
}

export interface CadeiaDependencia
{
  id: string;
  nos: NoDependencia[];
}

export interface QuadroPessoa
{
  pessoaId: string;
  nome: string;
  planejadoQtd: number;
  planejadoHoras: number;
  excedenteQtd: number;
  excedenteHoras: number;
  concluidas: number;
  emAtraso: number;
  resumoAtrasos: string;
  pctNoPrazo: number | null;
  cargaHoras: number;
  capacidadeHoras: number;
  ocupacaoPct: number;
}

export function cardEstaAtrasado(card: CardSnapshot, gov: GovernancaSemana, hoje: string): boolean
{
  if (estaConcluido(card)) return false;
  const prazo = (gov.prazoAssumido?.[card.codigo] ?? dataDaDemanda(card) ?? '').slice(0, 10);
  if (prazo && prazo < hoje) return true;
  return card.situacao === 'atrasado' || card.ritmoPainel === 'atrasado';
}

function mapaExcedenteDeslocador(gov: GovernancaSemana): Map<string, string>
{
  const deslocadoPor = new Map<string, string>();
  for (const [codigoExc, info] of Object.entries(gov.excedentePorItem ?? {}))
  {
    for (const codigoImp of info.impactados ?? [])
    {
      const chave = normCodigo(codigoImp);
      if (chave && !deslocadoPor.has(chave)) deslocadoPor.set(chave, codigoExc);
    }
  }
  return deslocadoPor;
}

function mapaBloqueadores(cards: CardSnapshot[], gov: GovernancaSemana): Map<string, string>
{
  const porNorm = new Map<string, CardSnapshot>();
  for (const card of cards) porNorm.set(normCodigo(card.codigo), card);

  const bloqueadorDe = new Map<string, string>();
  for (const [codigoCard, codigoDep] of Object.entries(gov.dependenciaPorItem ?? {}))
  {
    const depNorm = normCodigo(codigoDep);
    const cardNorm = normCodigo(codigoCard);
    if (cardNorm && depNorm && cardNorm !== depNorm) bloqueadorDe.set(cardNorm, codigoDep.trim().toUpperCase());
  }
  for (const card of cards)
  {
    const cardNorm = normCodigo(card.codigo);
    if (bloqueadorDe.has(cardNorm)) continue;
    const rel = (card.cardsRelacionados ?? [])
      .map((c) => c.trim().toUpperCase())
      .find((c) => normCodigo(c) !== cardNorm && porNorm.has(normCodigo(c)));
    if (rel) bloqueadorDe.set(cardNorm, rel);
  }
  return bloqueadorDe;
}

export function dependenciaExplicita(
  codigoCard: string,
  cards: CardSnapshot[],
  gov: GovernancaSemana,
): string
{
  const mapa = mapaBloqueadores(cards, gov);
  const dep = mapa.get(normCodigo(codigoCard));
  return dep ? `Depende de ${dep}` : '';
}

export function resolverMotivoAtraso(
  codigoCard: string,
  opcoes: {
    cards: CardSnapshot[];
    gov: GovernancaSemana;
    pessoas: Pessoa[];
  },
): string
{
  const { cards, gov, pessoas } = opcoes;
  const porNorm = new Map<string, CardSnapshot>();
  for (const c of cards) porNorm.set(normCodigo(c.codigo), c);

  const chave = normCodigo(codigoCard);
  const card = porNorm.get(chave);

  // Prioridade 1: texto preenchido manualmente em Causa / Motivo do atraso
  const manual = gov.causaPorItem?.[card?.codigo ?? codigoCard]?.trim()
    ?? Object.entries(gov.causaPorItem ?? {}).find(([k]) => normCodigo(k) === chave)?.[1]?.trim();
  if (manual) return manual;

  // Prioridade 2: se depender de outra tarefa aberta
  const bloqueadores = mapaBloqueadores(cards, gov);
  const codigoBloq = bloqueadores.get(chave);
  if (codigoBloq)
  {
    const cardBloq = porNorm.get(normCodigo(codigoBloq));
    if (!cardBloq || !estaConcluido(cardBloq))
    {
      const respBloq = cardBloq ? (nomeDoDono(cardBloq, pessoas) || 'Sem responsável') : '';
      return respBloq ? `Travada por ${codigoBloq} (${respBloq})` : `Travada por ${codigoBloq}`;
    }
  }

  // Prioridade 3: se foi deslocada por um Excedente
  const deslocador = mapaExcedenteDeslocador(gov).get(chave);
  if (deslocador) return `Deslocada pelo excedente ${deslocador}`;

  return '';
}

export function montarExcedentesImpacto(
  cardsAbertos: CardSnapshot[],
  gov: GovernancaSemana,
  pessoas: Pessoa[],
  codigosExcedente: string[],
): ItemExcedenteImpacto[]
{
  if (!codigosExcedente.length) return [];
  const setExc = new Set(codigosExcedente.map(normCodigo));
  const porNorm = new Map<string, CardSnapshot>();
  for (const card of cardsAbertos) porNorm.set(normCodigo(card.codigo), card);

  return cardsAbertos
    .filter((card) => setExc.has(normCodigo(card.codigo)))
    .map((card) =>
    {
      const info = gov.excedentePorItem?.[card.codigo]
        ?? Object.entries(gov.excedentePorItem ?? {}).find(([k]) => normCodigo(k) === normCodigo(card.codigo))?.[1];
      const motivo = info?.motivo?.trim() ?? '';
      const impactados = (info?.impactados ?? []).map((cod) =>
      {
        const alvo = porNorm.get(normCodigo(cod));
        return {
          codigo: cod.trim().toUpperCase(),
          titulo: (alvo?.titulo || alvo?.assunto || '').trim(),
        };
      });
      const impactoTexto = info?.impactoTexto?.trim() ?? '';
      const partesImpacto: string[] = [];
      if (impactados.length) partesImpacto.push(impactados.map((i) => (i.titulo ? `${i.codigo} (${i.titulo})` : i.codigo)).join(', '));
      if (impactoTexto) partesImpacto.push(impactoTexto);
      return {
        codigo: card.codigo,
        titulo: (card.titulo || card.assunto || 'Sem título').trim(),
        responsavel: nomeDoDono(card, pessoas) || 'Sem responsável',
        horas: umaCasa(horasDaDemanda(card)),
        motivo,
        impactados,
        impactoTexto,
        resumoImpacto: partesImpacto.join(' · ') || '—',
      };
    });
}

function statusDoNo(card: CardSnapshot | undefined, gov: GovernancaSemana, hoje: string): { status: NoDependencia['status']; tom: NoDependencia['tom'] }
{
  if (!card) return { status: 'Na fila', tom: 'neutral' };
  if (estaConcluido(card)) return { status: 'Concluída', tom: 'ok' };
  if (cardEstaAtrasado(card, gov, hoje)) return { status: 'Atrasada', tom: 'danger' };
  if (card.etapaAtualStatus === 'parada_na_fila' || /parad|bloquead|aguard/i.test(card.statusCard ?? '')) return { status: 'Parada', tom: 'warn' };
  if (emAndamento(card) || /andamento|execuc|desenvolv|revis|teste/i.test(card.statusCard ?? '')) return { status: 'Em andamento', tom: 'brand' };
  return { status: 'Na fila', tom: 'neutral' };
}

export function montarCadeiasDependencia(
  cards: CardSnapshot[],
  gov: GovernancaSemana,
  pessoas: Pessoa[],
  hoje: string,
): CadeiaDependencia[]
{
  const porNorm = new Map<string, CardSnapshot>();
  for (const card of cards) porNorm.set(normCodigo(card.codigo), card);

  // Aresta direcionada: bloqueador -> dependentes (bloqueador trava dependente)
  const bloqueadorDe = mapaBloqueadores(cards, gov);
  if (!bloqueadorDe.size) return [];

  const trava = new Map<string, string[]>();
  const envolvidos = new Set<string>();
  const temEntrada = new Set<string>();

  for (const [depNorm, bloqCodigo] of bloqueadorDe.entries())
  {
    const bloqNorm = normCodigo(bloqCodigo);
    if (!bloqNorm || bloqNorm === depNorm) continue;
    envolvidos.add(bloqNorm);
    envolvidos.add(depNorm);
    temEntrada.add(depNorm);
    trava.set(bloqNorm, [...(trava.get(bloqNorm) ?? []), depNorm]);
  }

  const criarNo = (norm: string): NoDependencia =>
  {
    const card = porNorm.get(norm);
    const codigo = card?.codigo ?? bloqueadorDe.get(norm) ?? norm;
    const { status, tom } = statusDoNo(card, gov, hoje);
    const motivoAtraso = resolverMotivoAtraso(codigo, { cards, gov, pessoas });
    return {
      codigo,
      titulo: (card?.titulo || card?.assunto || 'Sem título').trim(),
      responsavel: card ? (nomeDoDono(card, pessoas) || 'Sem responsável') : 'Fora da semana',
      status,
      tom,
      motivoAtraso,
    };
  };

  const cadeias: CadeiaDependencia[] = [];
  const visitadosGlobal = new Set<string>();

  const construirCaminhos = (atual: string, caminho: string[]) =>
  {
    visitadosGlobal.add(atual);
    const proximos = trava.get(atual) ?? [];
    if (!proximos.length)
    {
      if (caminho.length >= 2)
      {
        cadeias.push({
          id: caminho.join('->'),
          nos: caminho.map(criarNo),
        });
      }
      return;
    }
    for (const prox of proximos)
    {
      if (caminho.includes(prox))
      {
        if (caminho.length >= 2)
        {
          cadeias.push({ id: `${caminho.join('->')}->${prox}`, nos: caminho.map(criarNo) });
        }
        continue;
      }
      construirCaminhos(prox, [...caminho, prox]);
    }
  };

  const raizes = [...envolvidos].filter((id) => !temEntrada.has(id));
  for (const raiz of raizes) construirCaminhos(raiz, [raiz]);

  // Cobre eventuais ciclos puros onde todos os nós têm entrada
  for (const id of envolvidos)
  {
    if (!visitadosGlobal.has(id)) construirCaminhos(id, [id]);
  }

  return cadeias;
}

export function montarQuadroPessoas(
  cardsSemana: CardSnapshot[],
  gov: GovernancaSemana,
  pessoasCadastro: Pessoa[],
  hoje: string,
  codigosExcedente: string[],
): QuadroPessoa[]
{
  const ativas = pessoasCadastro.filter((p) => !p.removidaDaOrganizacao);
  const setExc = new Set(codigosExcedente.map(normCodigo));

  type Acum = {
    pessoaId: string;
    nome: string;
    capacidadeHoras: number;
    planejadoQtd: number;
    planejadoHoras: number;
    excedenteQtd: number;
    excedenteHoras: number;
    concluidas: number;
    emAtraso: number;
    totalAvaliadas: number;
    atrasosDetalhe: string[];
  };

  const mapa = new Map<string, Acum>();
  for (const p of ativas)
  {
    mapa.set(p.id, {
      pessoaId: p.id,
      nome: p.nome,
      capacidadeHoras: p.capacidadeHorasSemana ?? 40,
      planejadoQtd: 0,
      planejadoHoras: 0,
      excedenteQtd: 0,
      excedenteHoras: 0,
      concluidas: 0,
      emAtraso: 0,
      totalAvaliadas: 0,
      atrasosDetalhe: [],
    });
  }

  for (const card of cardsSemana)
  {
    const pessoa = pessoaDoCard(card, ativas);
    const nome = pessoa?.nome || nomeDoDono(card, pessoasCadastro) || 'Sem responsável';
    const chave = pessoa?.id ?? `nome:${nome.toLowerCase()}`;
    let item = mapa.get(chave);
    if (!item)
    {
      item = {
        pessoaId: chave,
        nome,
        capacidadeHoras: pessoa?.capacidadeHorasSemana ?? 0,
        planejadoQtd: 0,
        planejadoHoras: 0,
        excedenteQtd: 0,
        excedenteHoras: 0,
        concluidas: 0,
        emAtraso: 0,
        totalAvaliadas: 0,
        atrasosDetalhe: [],
      };
      mapa.set(chave, item);
    }

    const horas = umaCasa(horasDaDemanda(card));
    const concluida = estaConcluido(card);
    const atrasada = cardEstaAtrasado(card, gov, hoje);
    const ehExc = !concluida && setExc.has(normCodigo(card.codigo));

    if (concluida)
    {
      item.concluidas += 1;
      item.totalAvaliadas += 1;
    }
    else
    {
      if (ehExc)
      {
        item.excedenteQtd += 1;
        item.excedenteHoras = umaCasa(item.excedenteHoras + horas);
      }
      else
      {
        item.planejadoQtd += 1;
        item.planejadoHoras = umaCasa(item.planejadoHoras + horas);
      }
      if (atrasada)
      {
        item.emAtraso += 1;
        item.totalAvaliadas += 1;
        const motivo = resolverMotivoAtraso(card.codigo, { cards: cardsSemana, gov, pessoas: pessoasCadastro }) || 'Acima do prazo';
        item.atrasosDetalhe.push(`${card.codigo}: ${motivo}`);
      }
      else if (gov.prazoAssumido?.[card.codigo] || dataDaDemanda(card))
      {
        item.totalAvaliadas += 1;
      }
    }
  }

  return [...mapa.values()]
    .filter((p) => p.capacidadeHoras > 0 || p.planejadoQtd > 0 || p.excedenteQtd > 0 || p.concluidas > 0)
    .map((p) =>
    {
      const cargaHoras = umaCasa(p.planejadoHoras + p.excedenteHoras);
      const ocupacaoPct = p.capacidadeHoras > 0 ? Math.round((cargaHoras / p.capacidadeHoras) * 100) : 0;
      const pctNoPrazo = p.totalAvaliadas > 0
        ? Math.max(0, Math.round(((p.totalAvaliadas - p.emAtraso) / p.totalAvaliadas) * 100))
        : null;
      return {
        pessoaId: p.pessoaId,
        nome: p.nome,
        planejadoQtd: p.planejadoQtd,
        planejadoHoras: p.planejadoHoras,
        excedenteQtd: p.excedenteQtd,
        excedenteHoras: p.excedenteHoras,
        concluidas: p.concluidas,
        emAtraso: p.emAtraso,
        resumoAtrasos: p.atrasosDetalhe.join(' · '),
        pctNoPrazo,
        cargaHoras,
        capacidadeHoras: p.capacidadeHoras,
        ocupacaoPct,
      };
    })
    .sort((a, b) => b.emAtraso - a.emAtraso || b.cargaHoras - a.cargaHoras || a.nome.localeCompare(b.nome, 'pt-BR'));
}

// SVG limpo para PDFs (pdf.ts e pdfEspelho.ts): desenha blocos conectados por setas "trava"
export function svgMapaDependencias(cadeias: CadeiaDependencia[], largura = 440): string
{
  if (!cadeias.length) return '';
  const padX = 6;
  const padY = 8;
  const setaW = 54;
  const alturaNo = 56;
  const gapLinha = 16;

  const corTom = (tom: NoDependencia['tom']): string =>
  {
    if (tom === 'danger') return cores.vermelho;
    if (tom === 'warn') return cores.amarelo;
    if (tom === 'ok' || tom === 'brand') return cores.verde;
    return cores.suave;
  };

  let yAtual = padY;
  const elementos: string[] = [];

  for (const cadeia of cadeias.slice(0, 8))
  {
    const nos = cadeia.nos.slice(0, 3);
    const n = nos.length;
    const disponivel = largura - padX * 2 - setaW * Math.max(0, n - 1);
    const noW = Math.max(110, Math.floor(disponivel / Math.max(1, n)));
    let x = padX;

    for (let i = 0; i < n; i++)
    {
      const no = nos[i]!;
      const corBorda = no.tom === 'danger' ? cores.vermelho : no.tom === 'warn' ? cores.amarelo : cores.grade;
      const corStatus = corTom(no.tom);
      const primeiroNome = no.responsavel.split(' ')[0] ?? no.responsavel;
      const tituloCurto = cortar(no.titulo, n >= 3 ? 18 : 26);
      const motivoCurto = no.motivoAtraso ? cortar(no.motivoAtraso, n >= 3 ? 22 : 32) : '';

      elementos.push(
        `<rect x="${x}" y="${yAtual}" width="${noW}" height="${alturaNo}" rx="4" fill="${cores.papel}" stroke="${corBorda}" stroke-width="0.9"/>`,
        `<text x="${x + 7}" y="${yAtual + 13}" font-family="Maquina, monospace" font-size="8" font-weight="700" fill="${cores.tinta}">${esc(no.codigo)}</text>`,
        `<text x="${x + noW - 7}" y="${yAtual + 13}" text-anchor="end" font-family="Texto, sans-serif" font-size="7.5" font-weight="600" fill="${corStatus}">${esc(no.status)}</text>`,
        `<text x="${x + 7}" y="${yAtual + 26}" font-family="Texto, sans-serif" font-size="8" fill="${cores.tinta}">${esc(tituloCurto)}</text>`,
        `<text x="${x + 7}" y="${yAtual + 38}" font-family="Texto, sans-serif" font-size="7.2" fill="${cores.suave}">${esc(primeiroNome)}</text>`,
      );
      if (motivoCurto)
      {
        elementos.push(
          `<text x="${x + 7}" y="${yAtual + 49}" font-family="Texto, sans-serif" font-size="7" fill="${corStatus}">${esc(motivoCurto)}</text>`,
        );
      }

      if (i < n - 1)
      {
        const sx1 = x + noW + 4;
        const sx2 = x + noW + setaW - 6;
        const sy = yAtual + Math.round(alturaNo / 2);
        const sm = Math.round((sx1 + sx2) / 2);
        elementos.push(
          `<line x1="${sx1}" y1="${sy}" x2="${sx2}" y2="${sy}" stroke="${cores.suave}" stroke-width="1"/>`,
          `<polygon points="${sx2},${sy - 3} ${sx2 + 5},${sy} ${sx2},${sy + 3}" fill="${cores.suave}"/>`,
          `<text x="${sm}" y="${sy - 5}" text-anchor="middle" font-family="Texto, sans-serif" font-size="7" fill="${cores.suave}">trava</text>`,
        );
      }

      x += noW + setaW;
    }

    yAtual += alturaNo + gapLinha;
  }

  const alturaTotal = Math.max(alturaNo + padY * 2, yAtual - gapLinha + padY);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${alturaTotal}" viewBox="0 0 ${largura} ${alturaTotal}">${elementos.join('')}</svg>`;
}
