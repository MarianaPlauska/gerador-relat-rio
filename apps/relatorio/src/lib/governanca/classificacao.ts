import { estaConcluido, type CardSnapshot, type Pessoa, type Snapshot } from '@supervisao/core';
import type { Dados } from '../armazenamento.ts';
import { dataCurta } from '../semana.ts';
import { dataDaDemanda, fotosDoProjeto, horasDaDemanda, nomeDoDono, pessoaDoCard } from '../visao.ts';

export type CategoriaDemanda = 'suporte' | 'ajustes' | 'sistema';

export const NOMES_CATEGORIA_SEMANA: Record<CategoriaDemanda, string> = {
  suporte: 'Suporte',
  ajustes: 'Ajustes',
  sistema: 'Sistema',
};

const ORDEM_CATEGORIA: Record<CategoriaDemanda, number> = {
  suporte: 0,
  ajustes: 1,
  sistema: 2,
};

const norm = (texto?: string): string =>
  (texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const umaCasa = (n: number): number => Math.round(n * 10) / 10;

export function classificarDemanda(card: CardSnapshot): CategoriaDemanda
{
  const sistema = norm(card.sistema);
  if (/suporte|atendimento|chamado|incidente|sustentacao/.test(sistema)) return 'suporte';
  if (/ajuste|correcao|corrigir|fix|bug|melhoria|hotfix|refactor|refator/.test(sistema)) return 'ajustes';

  const texto = norm([card.titulo, card.assunto, card.etapaAtual].filter(Boolean).join(' '));
  if (/ajuste|ajustar|correcao|corrigir|\bfix\b|\bbug\b|melhoria|hotfix|acertar|acerto/.test(texto)) return 'ajustes';
  if (/suporte|chamado|atendimento|incidente/.test(texto)) return 'suporte';

  return 'sistema';
}

export interface ResumoPessoaCategoria
{
  pessoaId: string;
  nome: string;
  capacidade: number;
  horasSuporte: number;
  horasAjustes: number;
  horasSistema: number;
  horasAlocadas: number;
  tempoHabilRestante: number;
  qtdSuporte: number;
  qtdAjustes: number;
  qtdSistema: number;
  totalDemandas: number;
}

export interface DemandaClassificada
{
  codigo: string;
  titulo: string;
  categoria: CategoriaDemanda;
  categoriaLabel: string;
  responsavel: string;
  prioridade: string;
  status: string;
  horas: number;
  prazoIso?: string | undefined;
  prazo: string;
  sistema: string;
}

export interface MovimentacaoItem
{
  tipo: 'inclusao' | 'saida';
  tipoLabel: string;
  codigo: string;
  titulo: string;
  categoria: CategoriaDemanda;
  categoriaLabel: string;
  responsavel: string;
  prioridade: string;
  horas: number;
  prazo: string;
  detalhe: string;
}

export interface AnaliseSemanaCategoria
{
  pessoas: ResumoPessoaCategoria[];
  totais: {
    capacidade: number;
    horasSuporte: number;
    horasAjustes: number;
    horasSistema: number;
    horasAlocadas: number;
    tempoHabilRestante: number;
    qtdSuporte: number;
    qtdAjustes: number;
    qtdSistema: number;
    totalDemandas: number;
  };
  demandas: DemandaClassificada[];
  temBaseAnterior: boolean;
  inclusoes: MovimentacaoItem[];
  exclusoes: MovimentacaoItem[];
  movimentacoes: MovimentacaoItem[];
}

export function fotoAnteriorDoProjeto(dados: Dados, fotoAtual: Snapshot | undefined, projeto: string): Snapshot | undefined
{
  if (!fotoAtual) return undefined;
  return fotosDoProjeto(dados, projeto, true)
    .filter((f) => f.data < fotoAtual.data)
    .sort((a, b) => a.data.localeCompare(b.data))
    .at(-1);
}

export function analisarSemanaPorCategoria(
  cardsAtuais: CardSnapshot[],
  cardsAnteriores: CardSnapshot[] | undefined,
  pessoasCadastro: Pessoa[],
): AnaliseSemanaCategoria
{
  const ativas = pessoasCadastro.filter((p) => !p.removidaDaOrganizacao);
  const abertas = cardsAtuais.filter((c) => !estaConcluido(c));

  const mapaPessoas = new Map<string, ResumoPessoaCategoria>();
  for (const p of ativas)
  {
    mapaPessoas.set(p.id, {
      pessoaId: p.id,
      nome: p.nome,
      capacidade: p.capacidadeHorasSemana ?? 40,
      horasSuporte: 0,
      horasAjustes: 0,
      horasSistema: 0,
      horasAlocadas: 0,
      tempoHabilRestante: p.capacidadeHorasSemana ?? 40,
      qtdSuporte: 0,
      qtdAjustes: 0,
      qtdSistema: 0,
      totalDemandas: 0,
    });
  }

  const demandas: DemandaClassificada[] = [];

  for (const card of abertas)
  {
    const categoria = classificarDemanda(card);
    const horas = umaCasa(horasDaDemanda(card));
    const pessoa = pessoaDoCard(card, ativas);
    const responsavelNome = pessoa?.nome || nomeDoDono(card, pessoasCadastro) || 'Sem responsável';
    const chavePessoa = pessoa?.id ?? (responsavelNome === 'Sem responsável' ? '__sem_responsavel__' : `nome:${norm(responsavelNome)}`);

    let resumo = mapaPessoas.get(chavePessoa);
    if (!resumo)
    {
      resumo = {
        pessoaId: chavePessoa,
        nome: responsavelNome,
        capacidade: pessoa?.capacidadeHorasSemana ?? 0,
        horasSuporte: 0,
        horasAjustes: 0,
        horasSistema: 0,
        horasAlocadas: 0,
        tempoHabilRestante: pessoa?.capacidadeHorasSemana ?? 0,
        qtdSuporte: 0,
        qtdAjustes: 0,
        qtdSistema: 0,
        totalDemandas: 0,
      };
      mapaPessoas.set(chavePessoa, resumo);
    }

    if (categoria === 'suporte')
    {
      resumo.horasSuporte = umaCasa(resumo.horasSuporte + horas);
      resumo.qtdSuporte += 1;
    }
    else if (categoria === 'ajustes')
    {
      resumo.horasAjustes = umaCasa(resumo.horasAjustes + horas);
      resumo.qtdAjustes += 1;
    }
    else
    {
      resumo.horasSistema = umaCasa(resumo.horasSistema + horas);
      resumo.qtdSistema += 1;
    }
    resumo.totalDemandas += 1;

    const prazoIso = dataDaDemanda(card);
    demandas.push({
      codigo: card.codigo,
      titulo: (card.titulo || card.assunto || 'Sem título').trim(),
      categoria,
      categoriaLabel: NOMES_CATEGORIA_SEMANA[categoria],
      responsavel: responsavelNome,
      prioridade: card.prioridadeCard || '-',
      status: card.statusCard || 'Aberta',
      horas,
      prazoIso,
      prazo: prazoIso ? dataCurta(prazoIso) : '-',
      sistema: card.sistema || '-',
    });
  }

  const pessoas = [...mapaPessoas.values()]
    .map((p) =>
    {
      const horasAlocadas = umaCasa(p.horasSuporte + p.horasAjustes + p.horasSistema);
      return {
        ...p,
        horasAlocadas,
        tempoHabilRestante: umaCasa(p.capacidade - horasAlocadas),
      };
    })
    .filter((p) => p.capacidade > 0 || p.totalDemandas > 0)
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  demandas.sort(
    (a, b) =>
      ORDEM_CATEGORIA[a.categoria] - ORDEM_CATEGORIA[b.categoria]
      || a.responsavel.localeCompare(b.responsavel, 'pt-BR')
      || (a.prazoIso ?? '9999').localeCompare(b.prazoIso ?? '9999')
      || a.codigo.localeCompare(b.codigo),
  );

  const totais = pessoas.reduce(
    (acc, p) => ({
      capacidade: umaCasa(acc.capacidade + p.capacidade),
      horasSuporte: umaCasa(acc.horasSuporte + p.horasSuporte),
      horasAjustes: umaCasa(acc.horasAjustes + p.horasAjustes),
      horasSistema: umaCasa(acc.horasSistema + p.horasSistema),
      horasAlocadas: umaCasa(acc.horasAlocadas + p.horasAlocadas),
      tempoHabilRestante: umaCasa(acc.tempoHabilRestante + p.tempoHabilRestante),
      qtdSuporte: acc.qtdSuporte + p.qtdSuporte,
      qtdAjustes: acc.qtdAjustes + p.qtdAjustes,
      qtdSistema: acc.qtdSistema + p.qtdSistema,
      totalDemandas: acc.totalDemandas + p.totalDemandas,
    }),
    {
      capacidade: 0,
      horasSuporte: 0,
      horasAjustes: 0,
      horasSistema: 0,
      horasAlocadas: 0,
      tempoHabilRestante: 0,
      qtdSuporte: 0,
      qtdAjustes: 0,
      qtdSistema: 0,
      totalDemandas: 0,
    },
  );

  const criarMovimento = (card: CardSnapshot, tipo: 'inclusao' | 'saida', detalhe: string): MovimentacaoItem =>
  {
    const categoria = classificarDemanda(card);
    const pessoa = pessoaDoCard(card, ativas);
    const responsavel = pessoa?.nome || nomeDoDono(card, pessoasCadastro) || 'Sem responsável';
    const prazoIso = dataDaDemanda(card);
    return {
      tipo,
      tipoLabel: tipo === 'inclusao' ? 'Inclusão' : 'Exclusão / Saída',
      codigo: card.codigo,
      titulo: (card.titulo || card.assunto || 'Sem título').trim(),
      categoria,
      categoriaLabel: NOMES_CATEGORIA_SEMANA[categoria],
      responsavel,
      prioridade: card.prioridadeCard || '-',
      horas: umaCasa(horasDaDemanda(card)),
      prazo: prazoIso ? dataCurta(prazoIso) : '-',
      detalhe,
    };
  };

  const inclusoes: MovimentacaoItem[] = [];
  const exclusoes: MovimentacaoItem[] = [];
  const temBaseAnterior = Array.isArray(cardsAnteriores);

  if (cardsAnteriores)
  {
    const abertasAntes = new Map<string, CardSnapshot>();
    for (const c of cardsAnteriores)
    {
      if (!estaConcluido(c)) abertasAntes.set(c.codigo, c);
    }
    const abertasAgora = new Map<string, CardSnapshot>();
    const atuaisPorCodigo = new Map<string, CardSnapshot>();
    for (const c of cardsAtuais)
    {
      atuaisPorCodigo.set(c.codigo, c);
      if (!estaConcluido(c)) abertasAgora.set(c.codigo, c);
    }

    for (const [codigo, card] of abertasAgora)
    {
      if (!abertasAntes.has(codigo)) inclusoes.push(criarMovimento(card, 'inclusao', 'Entrou na semana'));
    }
    for (const [codigo, cardAntes] of abertasAntes)
    {
      if (!abertasAgora.has(codigo))
      {
        const atual = atuaisPorCodigo.get(codigo);
        const detalhe = atual && estaConcluido(atual) ? 'Concluído' : 'Saiu da fila';
        exclusoes.push(criarMovimento(atual ?? cardAntes, 'saida', detalhe));
      }
    }
  }
  else
  {
    for (const c of cardsAtuais)
    {
      if (estaConcluido(c)) exclusoes.push(criarMovimento(c, 'saida', 'Concluído na leitura'));
    }
  }

  inclusoes.sort((a, b) => a.responsavel.localeCompare(b.responsavel, 'pt-BR') || a.codigo.localeCompare(b.codigo));
  exclusoes.sort((a, b) => a.detalhe.localeCompare(b.detalhe, 'pt-BR') || a.responsavel.localeCompare(b.responsavel, 'pt-BR') || a.codigo.localeCompare(b.codigo));

  return {
    pessoas,
    totais,
    demandas,
    temBaseAnterior,
    inclusoes,
    exclusoes,
    movimentacoes: [...inclusoes, ...exclusoes],
  };
}
