import { classificarPrioridade } from './agenteDecisao.ts';
import { cargaPorPessoaNaJanela, horasProjetadas, janelasDasOndas, resumirOndas, rotulosDasOndas, ondaExecutivaDoItem } from './pdfVetorial/ondas.ts';
import { periodoDoDossie } from './periodoDossie.ts';
import { formatarDataBrDossie } from './parserAvantExpandido.ts';
import { itemCanceladoOuProrrogado, itemForaDaCargaAtiva, type DossieVivo, type ItemDossie, type ResumoExecutivoDossie } from './typesDossie.ts';
import { gerarParecerAgente } from './agenteDecisao.ts';

export interface LinhaResumoExecutivo
{
  codigo: string;
  entrega: string;
  responsavel: string;
  esforco: number;
  situacao: string;
  motivo: string;
}

export interface PessoaResumoExecutivo
{
  nome: string;
  horas: number;
  capacidadeUtil: number;
  capacidadeTotal: number;
  ocupacaoPct: number;
  sobrecarregada: boolean;
}

export interface DadosResumoExecutivo
{
  projeto: string;
  titulo: string;
  janela: string;
  dataReferencia: string;
  chancePct: number;
  entregasJanela: number;
  ocupacaoPct: number;
  frentesSimultaneas: number;
  decisoesGestao: number;
  reservaSuportePct: number;
  resumo: ResumoExecutivoDossie;
  pessoas: PessoaResumoExecutivo[];
  fechaAgora: LinhaResumoExecutivo[];
  proximasOndas: Array<{ onda: string; janela: string; itens: LinhaResumoExecutivo[] }>;
}

const semTracos = (texto: string) => texto.replace(/[—–]/g, '-').replace(/\s+/g, ' ').trim();
const rotuloResponsavel = (item: ItemDossie) => item.responsavel?.trim() || 'Sem responsável';

function motivoDoItem(item: ItemDossie, dossie: DossieVivo): string
{
  if (item.bloqueioExterno) return `Aguardando terceiro: ${item.bloqueioExterno}`;
  if (item.compromissoDezembro) return `Compromisso confirmado para ${periodoDoDossie(dossie).atual}`;
  if (item.motivoAlocacao) return item.motivoAlocacao;
  if (item.onda === 'pausado_p2') return 'Pausada até a próxima janela';
  if (item.onda === 'espera') return 'Aguardando desbloqueio externo';
  const prioridade = classificarPrioridade(item);
  if (prioridade === 'critica' || prioridade === 'alta') return `Prioridade ${prioridade}`;
  return item.notaDecisao || 'Sequência definida pela capacidade disponível';
}

function linha(item: ItemDossie, dossie: DossieVivo): LinhaResumoExecutivo
{
  return {
    codigo: item.codigo,
    entrega: semTracos(item.titulo || item.modulo || item.codigo),
    responsavel: rotuloResponsavel(item),
    esforco: horasProjetadas(item, dossie),
    situacao: item.bloqueioExterno ? 'Bloqueada' : item.onda === 'pausado_p2' ? 'Pausada' : 'Planejada',
    motivo: semTracos(motivoDoItem(item, dossie)),
  };
}

export function gerarResumoExecutivoPadrao(
  dossie: DossieVivo,
  analiseAnotacoes?: { alertas?: Array<{ tipo?: string; texto: string; codigos?: string[] }> },
): ResumoExecutivoDossie
{
  const parecer = gerarParecerAgente(dossie);
  const ondas = resumirOndas(dossie);
  const atual = ondas[0]!;
  const ocupacao = parecer.equipe.filter((pessoa) => pessoa.capacidadeSaudavelHoras > 0);
  const acima = ocupacao.filter((pessoa) => pessoa.horasProjetadasAtivas > pessoa.capacidadeSaudavelHoras);
  const ocupacaoPct = ocupacao.length
    ? Math.round(ocupacao.reduce((soma, pessoa) => soma + pessoa.percentualUso, 0) / ocupacao.length)
    : 0;
  const resumoDireto = semTracos(
    `${atual.itens.length} entregas na janela atual, com limite seguro de ${parecer.dezembro.limiteSeguroEntregas} e ${parecer.dezembro.chanceCumprimentoPct}% de chance de conclusão. ${acima.length ? `${acima.length} pessoa(s) excedem a capacidade disponível.` : 'A equipe está dentro da capacidade disponível.'} Reserva de suporte: ${dossie.parametros.reservaSuportePct}%.`,
  );

  const confirmacoes = new Set<string>();
  for (const item of Object.values(dossie.itens))
  {
    if (itemForaDaCargaAtiva(item)) continue;
    if (item.compromissoDezembro) confirmacoes.add(`${item.codigo}: confirmar compromisso de ${periodoDoDossie(dossie).atual} e data de entrega.`);
    if (item.bloqueioExterno) confirmacoes.add(`${item.codigo}: confirmar responsável externo e data limite do bloqueio.`);
    if (item.horasNominais && item.horasNominais >= 16 && !item.compromissoDezembro)
    {
      confirmacoes.add(`${item.codigo}: confirmar se a entrega completa cabe na janela ou se deve ser dividida.`);
    }
  }
  for (const alerta of analiseAnotacoes?.alertas ?? [])
  {
    const codigos = alerta.codigos?.length ? ` (${alerta.codigos.join(', ')})` : '';
    confirmacoes.add(semTracos(`${alerta.texto}${codigos}`));
  }
  if (!confirmacoes.size) confirmacoes.add('Confirmar prioridades e prazos com a gestão antes de congelar a versão.');

  return {
    resumoDireto,
    confirmacoesGestao: [...confirmacoes].slice(0, 8).map(semTracos),
    regrasOperacao: {
      protecao: [
        `Manter cada pessoa em até 100% da capacidade útil da janela (${dossie.parametros.reservaSuportePct}% reservado para suporte).`,
        `Limitar frentes simultâneas a ${dossie.parametros.limiteSimultaneasPorPessoa} por pessoa.`,
        'Mover excedentes para a próxima janela somente após confirmar prazo e dependências.',
      ],
      suporteAlinhamento: [
        'Registrar chamados urgentes e impacto antes de alterar a sequência planejada.',
        'Sinalizar bloqueio externo e responsável pelo desbloqueio assim que identificado.',
      ],
    },
    atualizadoManualmente: false,
  };
}

export function montarDadosResumoExecutivo(
  dossie: DossieVivo,
  resumo = dossie.resumoExecutivo ?? gerarResumoExecutivoPadrao(dossie),
): DadosResumoExecutivo
{
  const parecer = gerarParecerAgente(dossie);
  const janelas = janelasDasOndas(dossie);
  const ondas = resumirOndas(dossie);
  const capacidade = cargaPorPessoaNaJanela(dossie);
  const pessoas = capacidade.pessoas.map((pessoa) => ({
    nome: pessoa.nome,
    horas: pessoa.horas,
    capacidadeUtil: pessoa.capacidadePlanejavel,
    capacidadeTotal: pessoa.capacidadeTotal,
    ocupacaoPct: pessoa.capacidadePlanejavel > 0 ? Math.round((pessoa.horas / pessoa.capacidadePlanejavel) * 100) : 0,
    sobrecarregada: pessoa.capacidadePlanejavel > 0 && pessoa.horas > pessoa.capacidadePlanejavel,
  }));
  const totalCapacidade = pessoas.reduce((soma, pessoa) => soma + pessoa.capacidadeUtil, 0);
  const totalHoras = pessoas.reduce((soma, pessoa) => soma + pessoa.horas, 0);
  const mapaJanelas: Record<string, string> = {
    VIRADA: `${formatarDataBrDossie(janelas.VIRADA.inicio)} a ${formatarDataBrDossie(janelas.VIRADA.fim)}`,
    MEIO_JAN: `${formatarDataBrDossie(janelas.MEIO_JAN.inicio)} a ${formatarDataBrDossie(janelas.MEIO_JAN.fim)}`,
    Q1: `${formatarDataBrDossie(janelas.Q1.inicio)} a ${formatarDataBrDossie(janelas.Q1.fim)}`,
  };
  const todasOndas = new Map(ondas.map((onda) => [onda.onda, onda]));
  const proximasOndas = (['VIRADA', 'MEIO_JAN', 'Q1'] as const).map((id) => ({
    onda: rotulosDasOndas(dossie)[id],
    janela: mapaJanelas[id] ?? 'Sem janela definida',
    itens: (todasOndas.get(id)?.itens ?? []).filter((item) => item.onda !== 'espera' && item.onda !== 'pausado_p2').map((item) => linha(item, dossie)),
  }));
  const fora = Object.values(dossie.itens).filter((item) => !itemCanceladoOuProrrogado(item) && (item.onda === 'espera' || item.onda === 'pausado_p2'));
  const espera = fora.filter((item) => item.onda === 'espera').map((item) => linha(item, dossie));
  const pausa = fora.filter((item) => item.onda === 'pausado_p2').map((item) => linha(item, dossie));
  if (espera.length) proximasOndas.push({ onda: 'Em espera', janela: 'Sem data', itens: espera });
  if (pausa.length) proximasOndas.push({ onda: 'Pausa', janela: 'Sem data', itens: pausa });
  const dataJanela = `${formatarDataBrDossie(janelas.DEZ.inicio)} a ${formatarDataBrDossie(janelas.DEZ.fim)}`;
  const fechaAhora = ondas[0]!.itens.map((item) => linha(item, dossie));
  return {
    projeto: dossie.projeto,
    titulo: dossie.titulo,
    janela: dataJanela,
    dataReferencia: dossie.dataReferencia,
    chancePct: parecer.dezembro.chanceCumprimentoPct,
    entregasJanela: fechaAhora.length,
    ocupacaoPct: totalCapacidade > 0 ? Math.round((totalHoras / totalCapacidade) * 100) : 0,
    frentesSimultaneas: parecer.fila.tarefasSimultaneasAtual,
    decisoesGestao: resumo.confirmacoesGestao.length,
    reservaSuportePct: dossie.parametros.reservaSuportePct,
    resumo,
    pessoas,
    fechaAgora: fechaAhora,
    proximasOndas,
  };
}

export function motivoAlocacaoExecutivo(item: ItemDossie, dossie: DossieVivo): string
{
  return semTracos(motivoDoItem(item, dossie));
}

export function ondaExecutivaExecutivo(item: ItemDossie, dossie: DossieVivo): string
{
  return rotulosDasOndas(dossie)[ondaExecutivaDoItem(item, janelasDasOndas(dossie))];
}
