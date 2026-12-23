import { estaConcluido, segundaDaSemana, type CardSnapshot, type Pessoa, type Snapshot } from '@supervisao/core';
import { dataDaDemanda, nomeDoDono } from './visao.ts';

export type CausaFila = 'seguranca tecnica' | 'espera externa' | 'acumulo interno';

export const ROTULO_CAUSA: Record<CausaFila, string> = {
  'seguranca tecnica': 'Segurança técnica',
  'espera externa': 'Espera externa',
  'acumulo interno': 'Acúmulo interno',
};

export interface DuplicataFila
{
  codigos: [string, string];
  motivo: 'descricao cita o outro codigo' | 'mesmo titulo da mesma pessoa';
}

export interface PessoaFila
{
  nome: string;
  total: number;
  emAndamento: number;
  paradas: number;
  criticaAlta: number;
  notaUrgencia?: number;
  esperaMedia?: number;
  maiorEspera?: number;
}

export interface CompromissoFila
{
  codigo: string;
  titulo: string;
  dono: string;
  prazo?: string;
  dependencia?: string;
  causa?: CausaFila;
  atrasoDias?: number;
}

export interface AuditoriaFila
{
  corte: string;
  filaBruta: number;
  filaReal: number;
  duplicatas: DuplicataFila[];
  aberturasDepoisDoCorte: string[];
  semDataDeAbertura: number;
  esperaMedia?: number;
  maiorEspera?: number;
  maiorEsperaCodigo?: string;
  lacunaHoras: boolean;
  horasPreenchidas: number;
  conclusoesPreenchidas: number;
  pessoas: PessoaFila[];
  temAnterior: boolean;
  entraram: string[];
  sairam: string[];
  criticaAltaAntes?: number;
  criticaAltaAgora: number;
  compromissos: CompromissoFila[];
}

const limpo = (texto: string) =>
  texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const umaCasa = (n: number) => Math.round(n * 10) / 10;

const aberturaDe = (card: CardSnapshot) =>
  card.abertura && /^\d{4}-\d{2}-\d{2}/.test(card.abertura) ? card.abertura.slice(0, 10) : undefined;

const diasEntre = (de: string, ate: string) =>
  Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);

function textoDoCard(card: CardSnapshot): string
{
  return [card.descricaoCompleta, card.titulo, card.assunto, card.comentario, card.porque].filter(Boolean).join('\n');
}

function notaDe(card: CardSnapshot): number | undefined
{
  const prioridade = limpo(card.prioridadeCard ?? '');
  if (/critica/.test(prioridade)) return 4;
  if (/\balta\b/.test(prioridade)) return 3;
  if (/normal|media/.test(prioridade)) return 2;
  if (/baixa/.test(prioridade)) return 1;
  return undefined;
}

function situacaoDe(card: CardSnapshot): 'andamento' | 'parada' | 'outra'
{
  if (card.etapaAtualStatus === 'parada_na_fila') return 'parada';
  if (card.etapaAtualStatus === 'rodando') return 'andamento';
  const status = limpo(card.statusCard ?? '');
  if (/parad|bloquead|aguardando/.test(status)) return 'parada';
  if (/andamento|execu|fazendo/.test(status)) return 'andamento';
  return 'outra';
}

function causaDe(texto: string): CausaFila | undefined
{
  const t = limpo(texto);
  const seguranca = /seguranca|vulnerab|autentic|criptograf|certificad|incidente tecnico|falha tecnica/.test(t);
  const externa = /espera externa|aguardando cliente|aguardando o cliente|aguardando terceiro|aguardando fornecedor|depende do cliente|depende de terceiro|depende do fornecedor|retorno do cliente|homologacao do cliente/.test(t);
  const interno = /acumulo interno|acumulad|fila interna|sem capacidade interna|sobrecarga interna/.test(t);
  const marcas = [seguranca, externa, interno].filter(Boolean).length;
  if (marcas !== 1) return undefined;
  if (seguranca) return 'seguranca tecnica';
  if (externa) return 'espera externa';
  return 'acumulo interno';
}

function dependenciaDe(card: CardSnapshot, concluidas: Set<string>): string | undefined
{
  const relacionados = (card.cardsRelacionados ?? []).map((c) => c.trim()).filter((c) => c && !concluidas.has(c));
  if (relacionados.length) return `depende de ${relacionados.slice(0, 3).join(', ')}${relacionados.length > 3 ? ` e mais ${relacionados.length - 3}` : ''}`;
  const texto = textoDoCard(card).replace(/\s+/g, ' ').trim();
  const depende = texto.match(/depende d[eoa]\s+([^.]{3,80})/i);
  if (depende?.[1]) return `depende de ${depende[1].trim()}`;
  const aguarda = texto.match(/aguardando\s+([^.]{3,80})/i);
  if (aguarda?.[1]) return `aguardando ${aguarda[1].trim()}`;
  if (/bloquead|bloqueio/i.test(texto)) return 'bloqueio citado na descrição';
  return undefined;
}

function media(valores: number[]): number | undefined
{
  if (!valores.length) return undefined;
  return umaCasa(valores.reduce((soma, valor) => soma + valor, 0) / valores.length);
}

interface Grupo
{
  representantes: CardSnapshot[];
  duplicatas: DuplicataFila[];
}

function agrupar(abertas: CardSnapshot[], pessoas: Pessoa[], corte: string): Grupo
{
  const pai = abertas.map((_, i) => i);
  const achar = (i: number): number => (pai[i] === i ? i : (pai[i] = achar(pai[i]!)));
  const unir = (i: number, j: number) =>
  {
    const a = achar(i);
    const b = achar(j);
    if (a !== b) pai[a] = b;
  };
  const vistas = new Set<string>();
  const duplicatas: DuplicataFila[] = [];
  const marcar = (i: number, j: number, motivo: DuplicataFila['motivo']) =>
  {
    const codigos = [abertas[i]!.codigo, abertas[j]!.codigo].sort() as [string, string];
    const chave = `${codigos.join('|')}|${motivo}`;
    if (achar(i) === achar(j) || vistas.has(chave)) return;
    vistas.add(chave);
    duplicatas.push({ codigos, motivo });
    unir(i, j);
  };
  const porCodigo = new Map(abertas.map((card, i) => [card.codigo.toUpperCase(), i]));
  abertas.forEach((card, i) =>
  {
    const texto = textoDoCard(card).toUpperCase();
    for (const achado of texto.matchAll(/\b[A-Z][A-Z0-9]*-\d+\b/g))
    {
      const j = porCodigo.get(achado[0]);
      if (j !== undefined && j !== i) marcar(i, j, 'descricao cita o outro codigo');
    }
  });
  const porTitulo = new Map<string, number>();
  abertas.forEach((card, i) =>
  {
    const titulo = limpo(card.titulo || card.assunto || '');
    const dono = limpo(nomeDoDono(card, pessoas));
    if (!titulo || !dono) return;
    const chave = `${dono}|${titulo}`;
    const anterior = porTitulo.get(chave);
    if (anterior === undefined) porTitulo.set(chave, i);
    else marcar(anterior, i, 'mesmo titulo da mesma pessoa');
  });
  const grupos = new Map<number, CardSnapshot[]>();
  abertas.forEach((card, i) =>
  {
    const raiz = achar(i);
    grupos.set(raiz, [...(grupos.get(raiz) ?? []), card]);
  });
  const representantes = [...grupos.values()].map((grupo) =>
  {
    const comData = grupo.filter((card) =>
    {
      const abertura = aberturaDe(card);
      return !!abertura && abertura <= corte;
    });
    const base = comData.length ? comData : grupo;
    return [...base].sort((a, b) => (aberturaDe(a) ?? '9999-99-99').localeCompare(aberturaDe(b) ?? '9999-99-99') || a.codigo.localeCompare(b.codigo))[0]!;
  });
  return { representantes, duplicatas };
}

function pessoasDe(representantes: CardSnapshot[], pessoas: Pessoa[], corte: string): PessoaFila[]
{
  const grupos = new Map<string, { nome: string; cards: CardSnapshot[] }>();
  for (const card of representantes)
  {
    const bruto = nomeDoDono(card, pessoas).trim();
    const nome = bruto || 'Sem responsável';
    const chave = limpo(nome) || 'sem responsavel';
    const atual = grupos.get(chave) ?? { nome, cards: [] };
    atual.cards.push(card);
    grupos.set(chave, atual);
  }
  return [...grupos.values()]
    .map((grupo) =>
    {
      const esperas = grupo.cards.flatMap((card) =>
      {
        const abertura = aberturaDe(card);
        if (!abertura || abertura > corte) return [];
        return [diasEntre(abertura, corte)];
      });
      const notas = grupo.cards.flatMap((card) =>
      {
        const nota = notaDe(card);
        return nota === undefined ? [] : [nota];
      });
      const pessoa: PessoaFila = {
        nome: grupo.nome,
        total: grupo.cards.length,
        emAndamento: grupo.cards.filter((card) => situacaoDe(card) === 'andamento').length,
        paradas: grupo.cards.filter((card) => situacaoDe(card) === 'parada').length,
        criticaAlta: grupo.cards.filter((card) => (notaDe(card) ?? 0) >= 3).length,
      };
      const urgencia = media(notas);
      const espera = media(esperas);
      if (urgencia !== undefined) pessoa.notaUrgencia = urgencia;
      if (espera !== undefined) pessoa.esperaMedia = espera;
      if (esperas.length) pessoa.maiorEspera = Math.max(...esperas);
      return pessoa;
    })
    .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, 'pt'));
}

function compromissosDe(representantes: CardSnapshot[], pessoas: Pessoa[], corte: string, concluidas: Set<string>): CompromissoFila[]
{
  return representantes.flatMap((card) =>
  {
    const prazo = dataDaDemanda(card);
    const dependencia = dependenciaDe(card, concluidas);
    if (!prazo && !dependencia) return [];
    const texto = textoDoCard(card);
    const causa = causaDe(texto);
    const compromisso: CompromissoFila = {
      codigo: card.codigo,
      titulo: (card.titulo || card.assunto || '').replace(/\s+/g, ' ').trim(),
      dono: nomeDoDono(card, pessoas).trim(),
    };
    if (prazo) compromisso.prazo = prazo;
    if (dependencia) compromisso.dependencia = dependencia;
    if (causa) compromisso.causa = causa;
    if (prazo && prazo < corte)
    {
      const atraso = diasEntre(prazo, corte);
      if (atraso > 0) compromisso.atrasoDias = atraso;
    }
    return [compromisso];
  });
}

export function auditarFila(cards: CardSnapshot[], anterior: CardSnapshot[] | undefined, corte: string, pessoas: Pessoa[]): AuditoriaFila
{
  const dataCorte = /^\d{4}-\d{2}-\d{2}/.test(corte) ? corte.slice(0, 10) : '9999-12-31';
  const abertas = cards.filter((card) => !estaConcluido(card));
  const grupo = agrupar(abertas, pessoas, dataCorte);
  const esperas = grupo.representantes.flatMap((card) =>
  {
    const abertura = aberturaDe(card);
    if (!abertura || abertura > dataCorte) return [];
    return [{ codigo: card.codigo, dias: diasEntre(abertura, dataCorte) }];
  });
  const maior = esperas.reduce<{ codigo: string; dias: number } | undefined>((melhor, atual) => (!melhor || atual.dias > melhor.dias ? atual : melhor), undefined);
  const abertasAntes = (anterior ?? []).filter((card) => !estaConcluido(card));
  const antes = new Set(abertasAntes.map((card) => card.codigo));
  const agora = new Set(abertas.map((card) => card.codigo));
  const horasPreenchidas = cards.filter((card) => typeof card.horasAteConcluir === 'number' && card.horasAteConcluir > 0).length;
  const conclusoesPreenchidas = cards.filter((card) => !!card.concluidoEm).length;
  const criticaAltaAgora = grupo.representantes.filter((card) => (notaDe(card) ?? 0) >= 3).length;
  const auditoria: AuditoriaFila = {
    corte: dataCorte,
    filaBruta: abertas.length,
    filaReal: grupo.representantes.length,
    duplicatas: grupo.duplicatas,
    aberturasDepoisDoCorte: abertas.flatMap((card) =>
    {
      const abertura = aberturaDe(card);
      return abertura && abertura > dataCorte ? [card.codigo] : [];
    }),
    semDataDeAbertura: grupo.representantes.filter((card) => !aberturaDe(card)).length,
    lacunaHoras: cards.length > 0 && horasPreenchidas === 0 && conclusoesPreenchidas === 0,
    horasPreenchidas,
    conclusoesPreenchidas,
    pessoas: pessoasDe(grupo.representantes, pessoas, dataCorte),
    temAnterior: anterior !== undefined,
    entraram: [...agora].filter((codigo) => !antes.has(codigo)).sort(),
    sairam: [...antes].filter((codigo) => !agora.has(codigo)).sort(),
    criticaAltaAgora,
    compromissos: compromissosDe(grupo.representantes, pessoas, dataCorte, new Set(cards.filter(estaConcluido).map((card) => card.codigo))),
  };
  const espera = media(esperas.map((item) => item.dias));
  if (espera !== undefined) auditoria.esperaMedia = espera;
  if (maior)
  {
    auditoria.maiorEspera = maior.dias;
    auditoria.maiorEsperaCodigo = maior.codigo;
  }
  if (anterior !== undefined)
  {
    const anteriorAgrupado = agrupar(abertasAntes, pessoas, dataCorte);
    auditoria.criticaAltaAntes = anteriorAgrupado.representantes.filter((card) => (notaDe(card) ?? 0) >= 3).length;
  }
  return auditoria;
}

const n = (valor: number) => valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

const contagem = (valor: number, um: string, varios: string) => `${n(valor)} ${valor === 1 ? um : varios}`;

export function frasesDaAuditoria(auditoria: AuditoriaFila): string[]
{
  const frases = [`Fila bruta: ${n(auditoria.filaBruta)}. Fila real: ${n(auditoria.filaReal)}.`];
  if (auditoria.aberturasDepoisDoCorte.length)
    frases.push(`${contagem(auditoria.aberturasDepoisDoCorte.length, 'abertura posterior ao corte ficou', 'aberturas posteriores ao corte ficaram')} fora da média de espera.`);
  if (auditoria.esperaMedia !== undefined && auditoria.maiorEspera !== undefined)
    frases.push(`Espera média, só com abertura até o corte: ${n(auditoria.esperaMedia)} dias. Maior espera: ${n(auditoria.maiorEspera)} dias.`);
  if (auditoria.semDataDeAbertura)
    frases.push(`${contagem(auditoria.semDataDeAbertura, 'demanda sem data de abertura fica', 'demandas sem data de abertura ficam')} fora da média.`);
  if (auditoria.lacunaHoras)
    frases.push('Horas e conclusão vieram vazias neste lote. Nenhuma hora realizada foi calculada.');
  return frases;
}

export function leituraDaEquipe(auditoria: AuditoriaFila): string
{
  if (!auditoria.pessoas.length) return '';
  const pessoas = auditoria.pessoas.length === 1 ? '1 pessoa' : `${n(auditoria.pessoas.length)} pessoas`;
  const maior = [...auditoria.pessoas].filter((pessoa) => pessoa.maiorEspera !== undefined).sort((a, b) => (b.maiorEspera ?? 0) - (a.maiorEspera ?? 0))[0];
  const espera = maior?.maiorEspera !== undefined ? ` ${maior.nome} tem a maior espera, ${n(maior.maiorEspera)} dias.` : '';
  return `A tabela reúne ${pessoas} da fila real.${espera}`;
}

export function leituraDaEvolucao(auditoria: AuditoriaFila): string
{
  if (!auditoria.temAnterior) return '';
  const foco = auditoria.criticaAltaAntes !== undefined
    ? ` Crítica e alta: ${n(auditoria.criticaAltaAntes)} na foto anterior, ${n(auditoria.criticaAltaAgora)} nesta.`
    : '';
  return `Entraram ${n(auditoria.entraram.length)}. Saíram ${n(auditoria.sairam.length)}.${foco}`;
}

export function textoDoPlano(entrada: { conclusao?: string; citadas?: string[]; causas?: string[]; decisoes?: string; proximosPassos?: string }): string
{
  const partes: string[] = [];
  const encerrar = [...new Set(entrada.causas ?? [])].filter(Boolean);
  if (encerrar.length) partes.push(`Encerrar: ${encerrar.join(', ')}.`);
  const base = `${entrada.conclusao ?? ''}\n${entrada.decisoes ?? ''}`;
  const transferir = (entrada.citadas ?? []).filter((codigo) =>
  {
    const seguro = codigo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`transfer\\w*[^\\n]{0,80}${seguro}|${seguro}[^\\n]{0,80}transfer`, 'i').test(base);
  });
  if (transferir.length) partes.push(`Transferir: ${transferir.join(', ')}.`);
  const regra = (entrada.proximosPassos ?? '').replace(/\s+/g, ' ').trim();
  if (regra) partes.push(regra);
  return partes.join(' ');
}

export function temaCitaNumero(tema: string, auditoria: AuditoriaFila): boolean
{
  const candidatos = [
    auditoria.filaBruta,
    auditoria.filaReal,
    auditoria.esperaMedia,
    auditoria.maiorEspera,
    auditoria.semDataDeAbertura,
    auditoria.aberturasDepoisDoCorte.length,
    auditoria.entraram.length,
    auditoria.sairam.length,
    auditoria.criticaAltaAgora,
    auditoria.criticaAltaAntes,
  ].filter((valor): valor is number => typeof valor === 'number' && valor !== 0);
  return candidatos.some((valor) =>
  {
    const formas = [String(valor), valor.toLocaleString('pt-BR')];
    return formas.some((forma) => new RegExp(`(?<!\\d)${forma.replace(/[.]/g, '\\.')}(?!\\d)`).test(tema));
  });
}

export function semanasComLeitura(fotos: Pick<Snapshot, 'data' | 'cards'>[], ate: string): number
{
  return new Set(fotos.filter((foto) => foto.data <= ate && (foto.cards?.length ?? 0) > 0).map((foto) => segundaDaSemana(foto.data))).size;
}
