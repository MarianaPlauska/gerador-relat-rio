import { extrairCodigos, normalizarPtBr, tokenizarPtBr } from '../correlacao/motorCorrelacao.ts';
import {
  PESO_PRIORIDADE,
  agendarEmJaneiroDossie,
  calcularCargaComMudancas,
  classificarComplexidade,
  classificarNivelEntrega,
  classificarPrioridade,
  mesmoResponsavelDossie,
  montarPreviaReorganizacao,
  type PlanoReorganizacao,
} from './agenteDecisao.ts';
import {
  EQUIPE_PADRAO_DEV,
  ROTULOS_COMPLEXIDADE,
  ROTULOS_NIVEL_ENTREGA,
  ROTULOS_PRIORIDADE,
  type DossieVivo,
  type ItemDossie,
  type MudancasItemDossie,
  type NivelComplexidade,
} from './typesDossie.ts';

export type AcaoDiretriz = 'manter_dezembro' | 'mover_janeiro' | 'pausar' | 'espera' | 'passar_para' | 'tirar_de';

export interface DiretrizInterpretada
{
  trecho: string;
  acao: AcaoDiretriz | 'nao_entendida';
  codigos: string[];
  termos: string[];
  filtros: string[];
  pessoaDestino?: string;
  pessoaOrigem?: string;
  afetados: string[];
}

export interface ResultadoDiretrizes
{
  diretrizes: DiretrizInterpretada[];
  avisos: string[];
  plano: PlanoReorganizacao;
}

type DossieBase = Pick<DossieVivo, 'itens' | 'parametros' | 'equipe' | 'dataReferencia'>;

const ROTULO_ACAO: Record<AcaoDiretriz, string> = {
  manter_dezembro: 'manter em dezembro',
  mover_janeiro: 'mover para janeiro',
  pausar: 'pausar',
  espera: 'colocar em espera',
  passar_para: 'passar para',
  tirar_de: 'tirar de',
};

const VERBOS = 'manter|mantem|priorizar|prioriza|segurar|garantir|fixar|mover|mova|jogar|joga|adiar|empurrar|postergar|passar|passa|transferir|repassar|atribuir|mandar|dar|tirar|retirar|aliviar|desafogar|reduzir|pausar|pausa|congelar|suspender|colocar|deixar|deixa';

const PALAVRAS_COMANDO = new Set([
  ...VERBOS.split('|'),
  'janeiro', 'dezembro', 'espera', 'resto', 'restante', 'demais', 'outras', 'outros', 'todas', 'todos', 'toda', 'todo',
  'simples', 'simple', 'facil', 'faceis', 'rapida', 'rapidas', 'baixa', 'baixas', 'media', 'medias', 'medio',
  'complexa', 'complexas', 'complexo', 'complexidade', 'dificil', 'alta', 'altas', 'critica', 'criticas', 'critico',
  'compromisso', 'compromissos', 'prioridade', 'prioridades', 'douglas', 'mariana', 'rodrigo', 'pro', 'pra',
  'aguardar', 'bloqueada', 'bloqueadas', 'futura', 'futuras', 'sobrecarga', 'carga', 'ele', 'ela', 'dele', 'dela',
  'entrega', 'entregas', 'coisa', 'coisas', 'quem', 'folga', 'jan', 'dez',
]);

function raiz(token: string): string
{
  const singular = token.length > 4 && token.endsWith('s') ? token.slice(0, -1) : token;
  return singular.slice(0, 6);
}

const RAIZES_COMANDO = new Set([...PALAVRAS_COMANDO].map(raiz));

function termosDoTexto(texto: string): string[]
{
  return tokenizarPtBr(texto).map(raiz);
}

function documentoDoCard(item: ItemDossie): string
{
  return [
    item.codigo,
    item.titulo,
    item.modulo,
    item.responsavel,
    ROTULOS_PRIORIDADE[classificarPrioridade(item)],
    ROTULOS_COMPLEXIDADE[classificarComplexidade(item)],
    ROTULOS_NIVEL_ENTREGA[classificarNivelEntrega(item)],
  ].join(' ');
}

// TF-IDF com similaridade de cosseno entre os termos de um trecho e cada card
export function pontuarCardsPorTermos(itens: ItemDossie[], termos: string[]): Map<string, number>
{
  const docs = itens.map((item) => ({ codigo: item.codigo, termos: termosDoTexto(documentoDoCard(item)) }));
  const df = new Map<string, number>();
  for (const d of docs) for (const t of new Set(d.termos)) df.set(t, (df.get(t) ?? 0) + 1);
  const idf = (t: string): number => Math.log((docs.length + 1) / ((df.get(t) ?? 0) + 1)) + 1;
  const vetor = (lista: string[]): Map<string, number> =>
  {
    const v = new Map<string, number>();
    for (const t of lista) if (df.has(t)) v.set(t, (v.get(t) ?? 0) + 1);
    for (const [t, tf] of v) v.set(t, tf * idf(t));
    return v;
  };
  const norma = (v: Map<string, number>): number => Math.sqrt([...v.values()].reduce((s, x) => s + x * x, 0));

  const consulta = vetor(termos);
  const nConsulta = norma(consulta);
  const scores = new Map<string, number>();
  if (nConsulta === 0) return scores;
  for (const d of docs)
  {
    const vd = vetor(d.termos);
    let produto = 0;
    for (const [t, peso] of consulta) produto += peso * (vd.get(t) ?? 0);
    const s = produto / (nConsulta * (norma(vd) || 1));
    if (s > 0) scores.set(d.codigo, s);
  }
  return scores;
}

function dividirTrechos(texto: string): string[]
{
  return texto
    .split(new RegExp(`[.;\\n,]+|\\s+e\\s+(?=(?:${VERBOS})\\b)`, 'i'))
    .map((t) => t.trim())
    .filter((t) => t.length > 2);
}

function pessoaNoTrecho(norm: string, padrao: RegExp): string | undefined
{
  return norm.match(padrao)?.[1];
}

function filtroComplexidade(norm: string): NivelComplexidade | undefined
{
  if (/complex\w*\s+alta|alta\s+complex|\bcomplexa|\bcomplexo|\bdificil|\bpesada/.test(norm)) return 'alta';
  if (/complex\w*\s+media|media\s+complex|\bmedias?\b/.test(norm)) return 'media';
  if (/\bsimples|\bfaceis?\b|\brapidas?\b|complex\w*\s+baixa|baixa\s+complex/.test(norm)) return 'baixa';
  return undefined;
}

function filtroPrioridade(norm: string): 'critica' | 'alta' | 'p2' | undefined
{
  if (/critic|compromisso|dez\s*26/.test(norm)) return 'critica';
  if (/prioridade\s+alta|alta\s+prioridade/.test(norm)) return 'alta';
  if (/\bp2\b|prioridade\s*2|futuras?\b/.test(norm)) return 'p2';
  return undefined;
}

function detectarAcao(norm: string, destino: string | undefined, origem: string | undefined): AcaoDiretriz | undefined
{
  if (destino) return 'passar_para';
  if (/\b(pausar|pausa|congelar|suspender)/.test(norm)) return 'pausar';
  if (/\bespera\b|\baguardar|\bbloquead/.test(norm)) return 'espera';
  if (/\bjaneiro\b|\bjan\b|\badiar|\bpostergar|\bempurrar/.test(norm)) return 'mover_janeiro';
  if (/\b(manter|mantem|priorizar|prioriza|segurar|garantir|fixar)\b|\bdezembro\b/.test(norm)) return 'manter_dezembro';
  if (origem && /\b(tirar|retirar|aliviar|desafogar|reduzir)\b/.test(norm)) return 'tirar_de';
  return undefined;
}

export function interpretarDiretrizes(texto: string, dossie: DossieBase): ResultadoDiretrizes
{
  const parametros = dossie.parametros;
  const equipe = dossie.equipe?.length ? dossie.equipe : EQUIPE_PADRAO_DEV;
  const itens = Object.values(dossie.itens);
  const porCodigo = new Map(itens.map((i) => [i.codigo, i]));
  const ano = Number((dossie.dataReferencia || '2026-12-10').slice(0, 4));

  const mudancas = new Map<string, MudancasItemDossie>();
  const motivos = new Map<string, string>();
  const travados = new Set<string>();
  const tocados = new Set<string>();
  const avisos: string[] = [];
  const diretrizes: DiretrizInterpretada[] = [];

  const nomeCompleto = (primeiro: string): string =>
    equipe.find((p) => mesmoResponsavelDossie(p.nome, primeiro))?.nome ?? primeiro;
  const estado = (item: ItemDossie): ItemDossie => ({ ...item, ...mudancas.get(item.codigo) });
  const mudar = (item: ItemDossie, parcial: MudancasItemDossie, trecho: string, termos: string[]): void =>
  {
    mudancas.set(item.codigo, { ...mudancas.get(item.codigo), ...parcial, notaDecisao: `Diretriz da supervisão: "${trecho}".` });
    motivos.set(item.codigo, termos.length ? `"${trecho}" (termos: ${termos.join(', ')})` : `"${trecho}"`);
    tocados.add(item.codigo);
  };

  for (const trecho of dividirTrechos(texto))
  {
    const norm = normalizarPtBr(trecho);
    const destino = pessoaNoTrecho(norm, /\b(?:pra|pro|para|ao|com)\s+(?:o\s+|a\s+)?(douglas|mariana|rodrigo)\b/);
    const origem = pessoaNoTrecho(norm, /\b(?:do|da|de|tirar|aliviar|desafogar)\s+(?:o\s+|a\s+)?(douglas|mariana|rodrigo)\b/);
    const acao = detectarAcao(norm, destino, origem);
    const codigos = extrairCodigos(trecho).filter((c) => porCodigo.has(c));
    const termosLivres = [...new Set(termosDoTexto(trecho.replace(/\b[A-Z]{2,6}-\d+\b/gi, ' ')))]
      .filter((t) => !RAIZES_COMANDO.has(t));
    const complexidade = filtroComplexidade(norm);
    const prioridade = filtroPrioridade(norm);
    const resto = /\b(resto|restante|demais|outras|outros)\b/.test(norm);

    const filtros: string[] = [];
    if (complexidade) filtros.push(`complexidade ${ROTULOS_COMPLEXIDADE[complexidade].toLowerCase()}`);
    if (prioridade) filtros.push(prioridade === 'p2' ? 'itens futuros (P2)' : `prioridade ${prioridade === 'critica' ? 'crítica ou compromisso' : 'alta'}`);
    if (origem && acao !== 'tirar_de') filtros.push(`de ${nomeCompleto(origem).split(' ')[0]}`);

    const registro: DiretrizInterpretada = {
      trecho,
      acao: acao ?? 'nao_entendida',
      codigos,
      termos: termosLivres,
      filtros,
      ...(destino ? { pessoaDestino: nomeCompleto(destino) } : {}),
      ...(origem ? { pessoaOrigem: nomeCompleto(origem) } : {}),
      afetados: [],
    };
    diretrizes.push(registro);
    if (!acao)
    {
      avisos.push(`Não identifiquei a ação em "${trecho}". Use verbos como manter, mover para janeiro, pausar, passar para ou tirar de.`);
      continue;
    }

    const ativo = (i: ItemDossie): boolean => i.onda === 'dezembro' || i.onda === 'estabilizacao' || i.onda === 'janeiro';
    let base = itens.map(estado).filter((i) =>
    {
      if (acao === 'mover_janeiro') return i.onda === 'dezembro' || i.onda === 'estabilizacao';
      if (acao === 'pausar') return i.onda !== 'pausado_p2';
      if (acao === 'espera') return i.onda !== 'espera';
      if (acao === 'passar_para') return ativo(i) && !mesmoResponsavelDossie(i.responsavel, destino!);
      if (acao === 'tirar_de') return ativo(i) && i.onda !== 'janeiro';
      return true;
    });
    if (origem) base = base.filter((i) => mesmoResponsavelDossie(i.responsavel, origem));
    if (complexidade) base = base.filter((i) => classificarComplexidade(i) === complexidade);
    if (prioridade === 'critica') base = base.filter((i) => classificarPrioridade(i) === 'critica');
    if (prioridade === 'alta') base = base.filter((i) => classificarPrioridade(i) === 'alta');
    if (prioridade === 'p2') base = base.filter((i) => Boolean(i.vazamentoP2) || PESO_PRIORIDADE[classificarPrioridade(i)] <= 1);

    let alvos: ItemDossie[];
    let porTermo = false;
    if (codigos.length)
    {
      alvos = codigos.map((c) => estado(porCodigo.get(c)!));
    }
    else if (termosLivres.length && !resto)
    {
      const scores = pontuarCardsPorTermos(itens, termosLivres);
      const candidatos = base.filter((i) => (scores.get(i.codigo) ?? 0) >= 0.15);
      const maior = Math.max(0, ...candidatos.map((i) => scores.get(i.codigo)!));
      alvos = candidatos.filter((i) => scores.get(i.codigo)! >= maior * 0.6);
      porTermo = alvos.length > 0;
      if (!alvos.length) avisos.push(`Nenhum card corresponde aos termos de "${trecho}".`);
    }
    else if (resto)
    {
      alvos = base.filter((i) => !tocados.has(i.codigo));
    }
    else if (complexidade || prioridade || origem)
    {
      alvos = base;
    }
    else
    {
      avisos.push(`Em "${trecho}" faltou dizer quais cards (código, assunto, pessoa ou complexidade).`);
      continue;
    }

    const explicito = codigos.length > 0 || porTermo;
    // Critica ou compromisso so sai do lugar quando o codigo e citado ou o trecho pede criticas
    const protegeCriticas = acao !== 'manter_dezembro' && acao !== 'passar_para' && !codigos.length && prioridade !== 'critica';
    alvos = alvos
      .filter((i) => !travados.has(i.codigo) || acao === 'manter_dezembro')
      .sort((a, b) => PESO_PRIORIDADE[classificarPrioridade(a)] - PESO_PRIORIDADE[classificarPrioridade(b)]
        || (b.horasNominais ?? 0) - (a.horasNominais ?? 0));

    for (const item of alvos)
    {
      if (protegeCriticas && classificarPrioridade(item) === 'critica')
      {
        avisos.push(`${item.codigo} ficou onde está: é crítica ou compromisso de dezembro. Cite o código para mover.`);
        continue;
      }

      if (acao === 'manter_dezembro')
      {
        travados.add(item.codigo);
        tocados.add(item.codigo);
        if (item.onda !== 'dezembro' && item.onda !== 'estabilizacao') mudar(item, { onda: 'dezembro' }, trecho, termosLivres);
      }
      else if (acao === 'mover_janeiro') mudar(item, { onda: 'janeiro' }, trecho, termosLivres);
      else if (acao === 'pausar') mudar(item, { onda: 'pausado_p2' }, trecho, termosLivres);
      else if (acao === 'espera') mudar(item, { onda: 'espera' }, trecho, termosLivres);
      else if (acao === 'passar_para')
      {
        const nomeDestino = nomeCompleto(destino!);
        if (!explicito)
        {
          const cargaDestino = calcularCargaComMudancas(dossie, mudancas).find((p) => mesmoResponsavelDossie(p.nome, nomeDestino));
          const horas = (item.horasNominais ?? 0) * parametros.fatorMargem;
          if (cargaDestino && cargaDestino.horasProjetadasAtivas + horas > cargaDestino.capacidadeSaudavelHoras * 1.1)
          {
            avisos.push(`${item.codigo} não foi para ${nomeDestino.split(' ')[0]}: passaria do limite de horas.`);
            continue;
          }
        }
        mudar(item, { responsavel: nomeDestino }, trecho, termosLivres);
      }
      else
      {
        const carga = calcularCargaComMudancas(dossie, mudancas);
        const origemCarga = carga.find((p) => mesmoResponsavelDossie(p.nome, origem!));
        if (!explicito && origemCarga && origemCarga.horasProjetadasAtivas <= origemCarga.capacidadeSaudavelHoras) break;
        const livre = carga
          .filter((p) => !mesmoResponsavelDossie(p.nome, origem!))
          .sort((a, b) => a.percentualUso - b.percentualUso)[0];
        if (livre) mudar(item, { responsavel: livre.nome }, trecho, termosLivres);
      }
      if (acao === 'manter_dezembro' || mudancas.has(item.codigo)) registro.afetados.push(item.codigo);
    }
  }

  const paraJaneiro = [...mudancas]
    .filter(([codigo, m]) => m.onda === 'janeiro' && (!porCodigo.get(codigo)!.vencimento || porCodigo.get(codigo)!.vencimento! <= `${ano}-12-31`))
    .map(([codigo]) => ({ ...porCodigo.get(codigo)!, ...mudancas.get(codigo) }));
  for (const [codigo, datas] of agendarEmJaneiroDossie(dossie, paraJaneiro))
  {
    mudancas.set(codigo, { ...mudancas.get(codigo), ...datas });
  }

  const plano = montarPreviaReorganizacao(dossie, 'diretrizes', mudancas, motivos);
  return { diretrizes, avisos: [...new Set(avisos)], plano };
}

export function descreverDiretriz(d: DiretrizInterpretada): string
{
  if (d.acao === 'nao_entendida') return `"${d.trecho}": ação não reconhecida`;
  const pessoa = d.acao === 'passar_para' ? ` ${d.pessoaDestino?.split(' ')[0] ?? ''}` : d.acao === 'tirar_de' ? ` ${d.pessoaOrigem?.split(' ')[0] ?? ''}` : '';
  const alvo = [...d.codigos, ...d.filtros, ...(d.termos.length ? [`termos: ${d.termos.join(', ')}`] : [])].join(' · ');
  return `${ROTULO_ACAO[d.acao]}${pessoa}${alvo ? ` (${alvo})` : ''}: ${d.afetados.length} ${d.afetados.length === 1 ? 'card' : 'cards'}`;
}
