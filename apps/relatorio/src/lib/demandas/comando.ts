import type { Dados } from '../armazenamento.ts';
import { camposAtuais, mudancas, type Mudanca } from './assistente.ts';
import { comentarDemanda, criarDemanda, editarDemanda, type CamposDemanda, type DadosOrbis } from './crudDemandas.ts';

export type Destino = string;

export type Acao =
  | { tipo: 'atualizarCard'; codigo: string; etapa: string | null; status: string | null; prazo: string | null; responsavel: string | null }
  | { tipo: 'criarCard'; titulo: string; modulo: string | null; prioridade: string | null; prazo: string | null; responsavel: string | null }
  | { tipo: 'comentar'; codigo: string; texto: string }
  | { tipo: 'rascunhoTeams'; para: Destino; texto: string }
  | { tipo: 'rascunhoEmail'; para: Destino; assunto: string; corpo: string }
  | { tipo: 'cobranca'; para: Destino; codigos: string[]; texto: string };

export interface AcaoCard
{
  acao: Extract<Acao, { tipo: 'atualizarCard' | 'criarCard' | 'comentar' }>;
  titulo: string;
  lista: Mudanca[];
  depois?: CamposDemanda;
  marcada: boolean;
}

export interface Rascunho
{
  canal: 'teams' | 'email';
  chave: string;
  nome: string;
  titulo: string;
  // o que a linha recolhida mostra ao lado do nome
  resumo?: string;
  assunto?: string;
  texto: string;
}

// P1, P2... foram montados pela ordem de dados.pessoas em snapshotCopiloto
export function pessoaDoApelido(dados: Dados, apelido: string | null)
{
  const n = Number(/^P(\d+)$/.exec(apelido ?? '')?.[1] ?? 0);
  return n ? dados.pessoas[n - 1] : undefined;
}

export function desapelidar(dados: Dados, texto: string): string
{
  return texto.replace(/\bP(\d+)\b/g, (todo, n: string) => dados.pessoas[Number(n) - 1]?.nome.split(' ')[0] ?? todo);
}

function destinatario(dados: Dados, para: Destino): { chave: string; nome: string }
{
  const p = pessoaDoApelido(dados, para);
  if (p) return { chave: p.id, nome: p.nome };
  return { chave: para, nome: para === 'diretoria' ? 'Diretoria' : 'Gestor' };
}

const comNomes = (dados: Dados, c?: CamposDemanda) => (c ? { ...c, responsavel: dados.pessoas.find((p) => p.id === c.responsavel)?.nome ?? c.responsavel } : undefined);

export function preparar(dados: DadosOrbis, acoes: Acao[], projeto: string): { cards: AcaoCard[]; rascunhos: Rascunho[] }
{
  const cards: AcaoCard[] = [];
  const rascunhos: Rascunho[] = [];
  for (const acao of acoes)
  {
    if (acao.tipo === 'atualizarCard')
    {
      const antes = camposAtuais(dados, acao.codigo, projeto);
      if (!antes) continue;
      const depois: CamposDemanda = {
        ...antes,
        ...(acao.etapa ? { etapaAtual: acao.etapa } : {}),
        ...(acao.status ? { status: acao.status } : {}),
        ...(acao.prazo ? { prazo: acao.prazo } : {}),
        ...(acao.responsavel ? { responsavel: pessoaDoApelido(dados, acao.responsavel)?.id ?? antes.responsavel } : {}),
      };
      const lista = mudancas(comNomes(dados, antes), comNomes(dados, depois)!);
      if (lista.length) cards.push({ acao, titulo: `Atualizar ${acao.codigo}`, lista, depois, marcada: true });
    }
    else if (acao.tipo === 'criarCard')
    {
      const depois: CamposDemanda = {
        titulo: acao.titulo,
        modulo: acao.modulo ?? undefined,
        prioridade: acao.prioridade ?? undefined,
        prazo: acao.prazo ?? undefined,
        responsavel: pessoaDoApelido(dados, acao.responsavel)?.id,
      };
      cards.push({ acao, titulo: 'Nova demanda', lista: mudancas(undefined, comNomes(dados, depois)!), depois, marcada: true });
    }
    else if (acao.tipo === 'comentar')
    {
      const texto = desapelidar(dados, acao.texto);
      cards.push({ acao: { ...acao, texto }, titulo: `Nota em ${acao.codigo}`, lista: [{ campo: 'Nota', antes: '', depois: texto }], marcada: true });
    }
    else
    {
      const { chave, nome } = destinatario(dados, acao.para);
      if (acao.tipo === 'rascunhoEmail') rascunhos.push({ canal: 'email', chave, nome, titulo: `E-mail para ${nome}`, assunto: desapelidar(dados, acao.assunto), texto: desapelidar(dados, acao.corpo) });
      else rascunhos.push({
        canal: 'teams',
        chave,
        nome,
        titulo: acao.tipo === 'cobranca' ? `Cobrança para ${nome}${acao.codigos.length ? ` (${acao.codigos.join(', ')})` : ''}` : `Teams para ${nome}`,
        texto: desapelidar(dados, acao.texto),
      });
    }
  }
  return { cards, rascunhos };
}

// só o que foi marcado vira gravação; o resto não acontece
export function aplicar(dados: DadosOrbis, cards: AcaoCard[], por: string, em: string, projeto: string): string[]
{
  const feitos: string[] = [];
  for (const { acao, depois, marcada } of cards)
  {
    if (!marcada) continue;
    if (acao.tipo === 'atualizarCard' && depois) feitos.push(editarDemanda(dados, acao.codigo, depois, por, em, projeto).codigo);
    else if (acao.tipo === 'criarCard' && depois) feitos.push(criarDemanda(dados, depois, por, em, projeto).codigo);
    else if (acao.tipo === 'comentar')
    {
      comentarDemanda(dados, acao.codigo, acao.texto, por, em);
      feitos.push(acao.codigo);
    }
  }
  return [...new Set(feitos)];
}

export const linkTeams = (email: string, texto: string) =>
  `https://teams.microsoft.com/l/chat/0/0?users=${encodeURIComponent(email)}&message=${encodeURIComponent(texto)}`;

export const linkOutlook = (email: string, assunto: string, corpo: string) =>
  `https://outlook.office.com/mail/deeplink/compose?to=${encodeURIComponent(email)}&subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
