import { cabeAoResponsavel, classificarPrioridade, mesmoResponsavelDossie } from './agenteDecisao.ts';
import { tituloLimpoDemanda, veioDaReuniao } from './guiaDossie.ts';
import { calendarioDe, descreverDiaNaoUtilBrRj, formatarDataBrDossie, somarDiasIsoDossie } from './parserAvantExpandido.ts';
import {
  horasProjetadas,
  janelasDasOndas,
  ondaExecutivaDoItem,
  ORDEM_ONDAS_EXECUTIVAS,
  primeiroNome,
  resumirOndas,
  rotulosDasOndas,
  terceiroDoItem,
  type DossiePdf,
  type OndaExecutiva,
} from './pdfVetorial/ondas.ts';
import { nomeDoMes, periodoDoDossie } from './periodoDossie.ts';
import { ehParaTodos, itemForaDaCargaAtiva, type DossieVivo, type ItemDossie } from './typesDossie.ts';

export type DossieAnalise = DossiePdf & Pick<DossieVivo, 'historico'>;

export interface ContaTempo
{
  inicio: string;
  fim: string;
  diasCalendario: number;
  fimDeSemana: number;
  folgas: number;
  diasUteis: number;
  porMes: Array<{ mes: string; dias: number }>;
  reservaPct: number;
  diasLivres: number;
}

export interface Motivo
{
  titulo: string;
  texto: string;
}

export interface PessoaPeriodo
{
  nome: string;
  horasPeriodo: number;
  horasLivres: number;
  horasAbertas: number;
  abertas: number;
  criticasAltas: number;
  entregues?: number;
  horasComum?: number;
  horasSeguras?: number;
}

export interface GrupoDecisao
{
  id: string;
  fazer: string;
  janela: string;
  prazo: string;
  motivo: string;
  pessoas: Array<{ nome: string; tarefas: Array<{ codigo: string; titulo: string; prazo: string }> }>;
}

export interface AnalisePeriodo
{
  conta: ContaTempo;
  precisaMexer: boolean;
  motivos: Motivo[];
  equipe: PessoaPeriodo[];
  grupos: GrupoDecisao[];
  parteA: { titulo: string; linhas: string[] };
  parteB: { titulo: string; linhas: string[] };
}

export const fmtHoras = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const ddmm = (iso: string) => formatarDataBrDossie(iso).slice(0, 5);
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const lista = (itens: string[]) => (itens.length < 2 ? itens.join('') : `${itens.slice(0, -1).join(', ')} e ${itens.at(-1)}`);
const codigos = (itens: ItemDossie[], quantos = 4) => lista(itens.slice(0, quantos).map((i) => i.codigo));
const urgente = (i: ItemDossie) => ['critica', 'alta'].includes(classificarPrioridade(i));
const parada = (i: ItemDossie) => i.onda === 'espera' || i.onda === 'pausado_p2';
const quemResponde = (i: ItemDossie) => { const nome = terceiroDoItem(i); return nome && nome !== 'terceiro' ? nome : undefined; };
const prazoDeOrigem = (i: ItemDossie) => i.vencimentoOriginal ?? i.vencimento;

export function contarTempo(dossie: Pick<DossieAnalise, 'dataReferencia' | 'parametros'>): ContaTempo
{
  const inicio = dossie.dataReferencia.slice(0, 10);
  const fim = periodoDoDossie(dossie).limite;
  const calendario = calendarioDe(dossie.parametros);
  const conta: ContaTempo = { inicio, fim, diasCalendario: 0, fimDeSemana: 0, folgas: 0, diasUteis: 0, porMes: [], reservaPct: dossie.parametros.reservaSuportePct, diasLivres: 0 };
  for (let dia = inicio; dia <= fim; dia = somarDiasIsoDossie(dia, 1))
  {
    const motivo = descreverDiaNaoUtilBrRj(dia, calendario);
    const mes = dia.slice(0, 7);
    if (conta.porMes.at(-1)?.mes !== mes) conta.porMes.push({ mes, dias: 0 });
    conta.diasCalendario += 1;
    if (motivo === 'Sábado' || motivo === 'Domingo') conta.fimDeSemana += 1;
    else if (motivo) conta.folgas += 1;
    else
    {
      conta.diasUteis += 1;
      conta.porMes.at(-1)!.dias += 1;
    }
  }
  conta.diasLivres = Math.round(conta.diasUteis * (1 - conta.reservaPct / 100));
  return conta;
}

export function ultimoDiaUtilAte(fim: string, inicio: string, dossie: Pick<DossieAnalise, 'parametros'>): string
{
  const calendario = calendarioDe(dossie.parametros);
  let dia = fim;
  while (dia > inicio && descreverDiaNaoUtilBrRj(dia, calendario)) dia = somarDiasIsoDossie(dia, -1);
  return dia;
}

export function primeiroDiaUtilDesde(inicio: string, dossie: Pick<DossieAnalise, 'parametros'>): string
{
  const calendario = calendarioDe(dossie.parametros);
  let dia = inicio;
  while (descreverDiaNaoUtilBrRj(dia, calendario)) dia = somarDiasIsoDossie(dia, 1);
  return dia;
}

function equipeNoPeriodo(dossie: DossieAnalise, abertas: ItemDossie[], conta: ContaTempo): PessoaPeriodo[]
{
  return dossie.equipe.map((pessoa) =>
  {
    const dela = abertas.filter((i) => cabeAoResponsavel(i.responsavel, pessoa.nome));
    const passado = dossie.historico?.pessoas.find((p) => mesmoResponsavelDossie(p.nome, pessoa.nome));
    const horasPeriodo = Math.round((pessoa.horasSemanais / 5) * conta.diasUteis * 10) / 10;
    return {
      nome: pessoa.nome,
      horasPeriodo,
      horasLivres: Math.round(horasPeriodo * (1 - conta.reservaPct / 100) * 10) / 10,
      horasAbertas: Math.round(dela.filter((i) => !parada(i)).reduce((soma, i) => soma + horasProjetadas(i, dossie), 0) * 10) / 10,
      abertas: dela.length,
      criticasAltas: dela.filter(urgente).length,
      ...(dossie.historico ? { entregues: passado?.entregues ?? 0 } : {}),
      ...(passado?.horasComum !== undefined ? { horasComum: passado.horasComum } : {}),
      ...(passado?.horasSeguras !== undefined ? { horasSeguras: passado.horasSeguras } : {}),
    };
  });
}

function porPessoa(itens: ItemDossie[], equipe: DossieAnalise['equipe'], prazoDe: (item: ItemDossie) => string): GrupoDecisao['pessoas']
{
  const ordem = (nome: string) => { const i = equipe.findIndex((p) => mesmoResponsavelDossie(p.nome, nome)); return i < 0 ? equipe.length : i; };
  const mapa = new Map<string, GrupoDecisao['pessoas'][number]['tarefas']>();
  for (const i of itens)
  {
    const nome = ehParaTodos(i.responsavel) ? 'Todos' : i.responsavel.trim() || 'Sem responsável';
    mapa.set(nome, [...(mapa.get(nome) ?? []), { codigo: i.codigo, titulo: tituloLimpoDemanda(i.titulo), prazo: prazoDe(i) }]);
  }
  return [...mapa].map(([nome, tarefas]) => ({ nome, tarefas })).sort((a, b) => ordem(a.nome) - ordem(b.nome));
}

function agruparDecisoes(dossie: DossieAnalise, abertas: ItemDossie[]): GrupoDecisao[]
{
  const janelas = janelasDasOndas(dossie);
  const rotulos = rotulosDasOndas(dossie);
  const periodo = periodoDoDossie(dossie);
  const agora = janelas.DEZ;
  const resumos = ondasEmAberto(dossie);
  const ocupacaoAgora = resumos[0]!.ocupacaoPct;
  const excesso = (onda: OndaExecutiva) =>
  {
    const r = resumos.find((x) => x.onda === onda)!;
    const esperando = r.itens.filter((i) => i.onda === 'espera').length;
    return r.ocupacaoPct > 100 && `Não cabe tudo: ${r.itens.length} tarefas${esperando ? ` (${esperando} à espera de resposta)` : ''} somam ${fmtHoras(r.horas)}h para ${fmtHoras(r.capacidadeHoras)}h livres. A equipe costuma fechar ${r.tetoSeguro} nesse tempo. Escolher quais ficam e passar o resto para a frente.`;
  };
  const grupos: GrupoDecisao[] = [];
  const dataMarcada = (i: ItemDossie) => (!i.vencimento ? 'Sem data' : `${i.vencimento < dossie.dataReferencia ? 'Venceu ' : ''}${ddmm(i.vencimento)}`);
  // data fora da janela não vale mais: o limite passa a ser o fim dela
  const prazoNa = (onda: OndaExecutiva) => (i: ItemDossie) =>
  {
    const { inicio, fim } = janelas[onda];
    return i.vencimento && i.vencimento <= fim && (onda === 'DEZ' || i.vencimento >= inicio) ? dataMarcada(i) : `Até ${ddmm(fim)}`;
  };
  const prazoARemarcar = (i: ItemDossie) => (i.vencimento && i.vencimento <= agora.fim ? `Era ${ddmm(i.vencimento)}` : dataMarcada(i));
  const incluir = (id: string, fazer: string, janela: string, itens: ItemDossie[], prazo: string, prazoDe: (item: ItemDossie) => string, frases: Array<string | false>) =>
  {
    const daGestao = itens.filter((i) => veioDaReuniao(i.notaDecisao));
    if (daGestao.length) frases.push(`${daGestao.length === itens.length ? 'Conforme' : `${codigos(daGestao)} conforme`} alinhamento da gestão.`);
    if (itens.length) grupos.push({ id, fazer, janela, prazo, motivo: frases.filter(Boolean).join(' '), pessoas: porPessoa(itens, dossie.equipe, prazoDe) });
  };
  const faixa = (onda: OndaExecutiva, itens: ItemDossie[]) =>
  {
    const { inicio, fim } = janelas[onda];
    const datas = itens.map((i) => (i.vencimento && i.vencimento >= inicio && i.vencimento <= fim ? i.vencimento : fim)).sort();
    const de = ddmm(onda === 'DEZ' ? dossie.dataReferencia : inicio);
    const ate = ddmm(datas.at(-1)!);
    return de === ate ? ate : `${de} a ${ate}`;
  };
  const externas = (itens: ItemDossie[]) => itens.filter((i) => i.bloqueioExterno);
  const cobrar = (itens: ItemDossie[]) => externas(itens).length > 0 && `Cobrar hoje a resposta de fora em ${codigos(externas(itens))}.`;

  const emAndamento = abertas.filter((i) => !parada(i));
  const deAgora = emAndamento.filter((i) => ondaExecutivaDoItem(i, janelas) === 'DEZ');
  const semDiaAgora = agora.diasUteis === 0;
  const adiantadas = semDiaAgora ? [] : deAgora.filter((i) => (prazoDeOrigem(i) ?? '') > periodo.fimAtual);
  const mantidas = deAgora.filter((i) => !adiantadas.includes(i));
  const vencidas = mantidas.filter((i) => i.vencimento && i.vencimento < dossie.dataReferencia);
  const urgentes = mantidas.filter(urgente);
  const volta = primeiroDiaUtilDesde(dossie.dataReferencia, dossie);
  incluir(semDiaAgora ? 'remarcar' : 'agora', semDiaAgora ? 'Remarcar' : 'Manter e fechar agora', rotulos.DEZ, mantidas, semDiaAgora ? `A partir de ${ddmm(volta)}` : faixa('DEZ', mantidas), semDiaAgora ? prazoARemarcar : prazoNa('DEZ'), [
    semDiaAgora && `Não há mais dia útil até ${ddmm(agora.fim)}. O trabalho volta em ${ddmm(volta)}.`,
    urgentes.length > 0 && `${urgentes.length === mantidas.length ? 'Prioridade' : `${urgentes.length} de prioridade`} crítica ou alta.`,
    vencidas.length > 0 && (semDiaAgora ? `${plural(vencidas.length, 'está', 'estão')} com data que já passou: marcar a nova.` : `${plural(vencidas.length, 'já passou', 'já passaram')} do prazo.`),
    excesso('DEZ'),
    !semDiaAgora && !urgentes.length && !vencidas.length && 'Já estavam previstas para esta janela.',
    cobrar(mantidas),
  ]);
  incluir('adiantar', 'Adiantar para agora', rotulos.DEZ, adiantadas, faixa('DEZ', adiantadas), prazoNa('DEZ'), [
    `Venciam só depois de ${ddmm(periodo.fimAtual)}. Fechar agora tira peso de ${periodo.seguinte}.`,
    cobrar(adiantadas),
  ]);

  for (const onda of ORDEM_ONDAS_EXECUTIVAS.slice(1))
  {
    const daOnda = emAndamento.filter((i) => ondaExecutivaDoItem(i, janelas) === onda);
    const adiadas = daOnda.filter((i) => { const prazo = prazoDeOrigem(i); return prazo && prazo < janelas[onda].inicio; });
    const mantidasAqui = daOnda.filter((i) => !adiadas.includes(i));
    const semPressa = adiadas.filter((i) => !urgente(i));
    incluir(`adiar-${onda}`, 'Adiar', rotulos[onda], adiadas, faixa(onda, adiadas), prazoNa(onda), [
      agora.diasUteis === 0
        ? `Não há mais dia útil em ${periodo.atual}.`
        : ocupacaoAgora >= 85 ? `Até ${ddmm(agora.fim)} a equipe já está com ${ocupacaoAgora}% do limite.` : 'O prazo antigo é anterior a esta janela.',
      semPressa.length > 0 && (semPressa.length === adiadas.length ? 'Nenhuma é crítica ou alta.' : `${semPressa.length} de prioridade normal ou baixa.`),
      externas(adiadas).length > 0 && `${codigos(externas(adiadas))} ${externas(adiadas).length === 1 ? 'depende' : 'dependem'} de resposta de fora.`,
      !mantidasAqui.length && excesso(onda),
    ]);
    incluir(`manter-${onda}`, 'Manter na data', rotulos[onda], mantidasAqui, faixa(onda, mantidasAqui), prazoNa(onda), [
      excesso(onda) || `Já estavam marcadas para esta janela e ficam fora do fechamento de ${periodo.atual}.`,
      externas(mantidasAqui).length > 0 && `Resolver antes a resposta de fora em ${codigos(externas(mantidasAqui))}.`,
    ]);
  }

  const espera = abertas.filter((i) => i.onda === 'espera');
  const pausa = abertas.filter((i) => i.onda === 'pausado_p2');
  incluir('espera', 'Esperar resposta', 'Depende de fora', espera, '', dataMarcada, [
    `Dependem de ${lista([...new Set(espera.map((i) => quemResponde(i) ?? 'resposta de fora'))])}. ${espera.every((i) => i.vencimento) ? 'Cobrar a resposta antes do prazo de cada uma' : 'Voltam para a fila quando a resposta chegar'}.`,
  ]);
  incluir('pausa', 'Pausar', 'Sem janela definida', pausa, '', dataMarcada, ['O prazo é futuro. Voltam quando as prioridades atuais fecharem.']);
  return grupos;
}

function montarPlano(dossie: DossieAnalise, abertas: ItemDossie[]): Pick<AnalisePeriodo, 'parteA' | 'parteB'>
{
  const janelas = janelasDasOndas(dossie);
  const periodo = periodoDoDossie(dossie);
  const comDias = ORDEM_ONDAS_EXECUTIVAS.filter((onda) => janelas[onda].diasUteis > 0);
  const primeira = janelas[comDias[0] ?? 'DEZ'];
  const proxima = janelas[comDias[1] ?? 'VIRADA'];
  const nome = (iso: string) => nomeDoMes(iso.slice(0, 7));
  const inicioA = primeiroDiaUtilDesde(primeira.onda === 'DEZ' ? dossie.dataReferencia : primeira.inicio, dossie);
  const mesmoMes = nome(primeira.inicio) === nome(proxima.fim);
  const ativas = abertas.filter((i) => !parada(i));
  const externas = abertas.filter((i) => i.bloqueioExterno && ondaExecutivaDoItem(i, janelas) === primeira.onda);
  const peso = (i: ItemDossie) => ({ critica: 0, alta: 1, normal: 2, baixa: 3 })[classificarPrioridade(i)];
  const depois = ativas.filter((i) => ondaExecutivaDoItem(i, janelas) !== primeira.onda && janelas[ondaExecutivaDoItem(i, janelas)].inicio > primeira.inicio).toSorted((a, b) => peso(a) - peso(b));
  const naProxima = depois.filter((i) => ondaExecutivaDoItem(i, janelas) === proxima.onda);
  const semanaCurta = Math.min(...dossie.equipe.map((p) => p.horasSemanais));
  const grandes = depois.filter((i) => horasProjetadas(i, dossie) >= semanaCurta);
  const comNome = (itens: ItemDossie[]) => lista(itens.map((i) => `${i.codigo} (${tituloLimpoDemanda(i.titulo)})`));
  const primeiras = naProxima.filter(urgente);
  const restante = naProxima.filter((i) => !urgente(i));

  return {
    parteA: {
      titulo: `Parte A: ${primeira.onda === 'DEZ' ? 'fechar' : 'retomar em'} ${nome(primeira.inicio)} (${ddmm(inicioA)} a ${ddmm(primeira.fim)})`,
      linhas: [
        `Travar a entrada de novidades: até ${ddmm(primeira.fim)} só entra tarefa nova se for erro grave parando cliente. Pedido de melhoria vai para ${mesmoMes ? `depois de ${ddmm(primeira.fim)}` : `a fila de ${nome(proxima.fim)}`}.`,
        ...(externas.length ? [`Destravar hoje o que depende de fora: ${lista(externas.slice(0, 4).map((i) => `${i.codigo} (${quemResponde(i) ?? 'definir quem responde'})`))}.`] : []),
        `Terminar antes de começar: cada pessoa com no máximo ${plural(dossie.parametros.limiteSimultaneasPorPessoa, 'tarefa', 'tarefas')} por vez. A próxima só entra depois de testar e fechar a anterior.`,
        `Checar 10 minutos toda manhã: olhar só o que vence até ${ddmm(primeira.fim)} e resolver o bloqueio no mesmo dia.`,
      ],
    },
    parteB: {
      titulo: `Parte B: puxar o principal de ${nome(proxima.fim)} (${ddmm(proxima.inicio)} a ${ddmm(proxima.fim)})`,
      linhas: [
        depois.length
          ? `Deixar definido antes: até ${ddmm(ultimoDiaUtilAte(primeira.fim, inicioA, dossie))}, tirar as dúvidas de ${comNome((naProxima.length ? naProxima : depois).slice(0, 3))}.`
          : `Deixar definido antes: até ${ddmm(ultimoDiaUtilAte(primeira.fim, inicioA, dossie))}, escolher as entregas que abrem a próxima janela.`,
        primeiras.length
          ? `Passar o que gera mais valor na frente: começar por ${codigos(primeiras)}${restante.length ? `. ${codigos(restante)} ${restante.length === 1 ? 'entra' : 'entram'} só depois que o principal andar` : ''}.`
          : 'Passar o que gera mais valor na frente: crítica e alta primeiro. O que foi adiado entra só depois que o principal andar.',
        grandes.length
          ? `Quebrar entregas grandes: ${codigos(grandes)} ${grandes.length === 1 ? 'passa' : 'passam'} de uma semana de trabalho. Dividir em duas antes de começar.`
          : 'Quebrar entregas grandes: se uma tarefa passar de 5 dias, dividir em duas antes de começar.',
        'Avisar com 2 dias de antecedência: toda quarta-feira, conferir o que vence na sexta. Se não passou da metade, avisar a gestão para renegociar.',
      ],
    },
  };
}

// a tarefa concluída continua no quadro, mas não conta como marcada
function ondasEmAberto(dossie: DossieAnalise)
{
  return resumirOndas(dossie).map((r) => ({ ...r, itens: r.itens.filter((i) => !itemForaDaCargaAtiva(i)) }));
}

function janelaMaisCheia(dossie: DossieAnalise): string | undefined
{
  const pior = ondasEmAberto(dossie).filter((r) => r.ocupacaoPct > 100).toSorted((a, b) => b.ocupacaoPct - a.ocupacaoPct)[0];
  return pior && `De ${ddmm(pior.janela.inicio)} a ${ddmm(pior.janela.fim)} há ${plural(pior.itens.length, 'tarefa marcada', 'tarefas marcadas')}, ${pior.ocupacaoPct}% do que cabe`;
}

export function analisarPeriodo(dossie: DossieAnalise): AnalisePeriodo
{
  const conta = contarTempo(dossie);
  const abertas = (dossie.ordemCodigos.length ? dossie.ordemCodigos : Object.keys(dossie.itens))
    .flatMap((c) => dossie.itens[c] ?? [])
    .filter((i) => !itemForaDaCargaAtiva(i));
  const equipe = equipeNoPeriodo(dossie, abertas, conta);
  const grupos = agruparDecisoes(dossie, abertas);
  const horasAbertas = equipe.reduce((soma, p) => soma + p.horasAbertas, 0);
  const horasLivres = equipe.reduce((soma, p) => soma + p.horasLivres, 0);
  const acima = equipe.filter((p) => p.horasAbertas > p.horasLivres);
  const vencidas = abertas.filter((i) => i.vencimento && i.vencimento < dossie.dataReferencia);
  const codigosVencidos = new Set(vencidas.map((i) => i.codigo));
  const remarcar = grupos.find((g) => g.id === 'remarcar')?.pessoas.flatMap((p) => p.tarefas).filter((t) => !codigosVencidos.has(t.codigo)).length ?? 0;
  const cheia = janelaMaisCheia(dossie);
  const estimadas = abertas.filter((i) => i.origemHoras === 'estimada').length;
  const historico = dossie.historico;
  const meta = dossie.parametros.metaConfiancaPct ?? 85;
  const meses = conta.porMes.map(({ mes, dias }) => `${dias} em ${nomeDoMes(mes)}`);

  const motivos: Motivo[] = [{
    titulo: 'Há menos dias de trabalho do que parece',
    texto: `De ${ddmm(conta.inicio)} a ${ddmm(conta.fim)} são ${plural(conta.diasCalendario, 'dia', 'dias')} no calendário. Tirando fins de semana, recesso e feriados, sobram ${plural(conta.diasUteis, 'dia útil', 'dias úteis')}${meses.length > 1 ? `: ${lista(meses)}` : ''}.`,
  }];
  if (historico?.horasSeguras && historico.horasComum)
  {
    motivos.push({
      titulo: 'Tarefa grande leva mais tempo do que a gente imagina',
      texto: `Metade das tarefas fecha em até ${fmtHoras(historico.horasComum)}h, mas para cobrir ${meta}% delas é preciso contar com ${fmtHoras(historico.horasSeguras)}h (${historico.horasSeguras >= 24 ? `cerca de ${plural(Math.round(historico.horasSeguras / 24), 'dia corrido', 'dias corridos')}` : 'menos de 1 dia corrido'}).`,
    });
  }
  motivos.push({
    titulo: 'O suporte consome parte da semana',
    texto: `${historico?.suporte ? `${historico.suporte} de ${historico.total} tarefas lidas são chamados de suporte (${Math.round((historico.suporte / historico.total) * 100)}%). ` : ''}O plano reserva ${conta.reservaPct}% da semana para isso. Lotar o calendário com projeto atrasa o resto na primeira urgência.`,
  });
  if (abertas.length)
  {
    const sobra = Math.round(horasLivres - horasAbertas);
    motivos.push({
      titulo: sobra < 0 ? 'O que está aberto não cabe no período' : acima.length ? 'A carga está mal dividida' : cheia ? 'Muita coisa marcada para os mesmos dias' : vencidas.length ? 'Há data vencida para remarcar' : remarcar ? 'Há prazo em dia sem trabalho' : 'O que está aberto cabe no período',
      texto: [
        `São ${fmtHoras(horasAbertas)}h em aberto para ${fmtHoras(horasLivres)}h livres da equipe${sobra < 0 ? `: passa em ${fmtHoras(-sobra)}h` : ''}.`,
        acima.length ? `${lista(acima.map((p) => primeiroNome(p.nome)))} ${acima.length === 1 ? 'está' : 'estão'} acima do próprio limite.` : '',
        cheia ? `${cheia}.` : '',
        vencidas.length ? `${plural(vencidas.length, 'tarefa está', 'tarefas estão')} com data que já passou.` : '',
        remarcar ? `${plural(remarcar, 'tarefa está marcada', 'tarefas estão marcadas')} para ${periodoDoDossie(dossie).atual}, que não tem mais dia útil.` : '',
        estimadas ? `${estimadas === abertas.length ? 'Nenhuma tarefa aberta tem horas no AVANT: o esforço aqui é estimativa' : `${estimadas} de ${abertas.length} tarefas estão sem horas no AVANT: o esforço delas é estimativa`} do sistema.` : '',
      ].filter(Boolean).join(' '),
    });
  }

  return {
    conta,
    precisaMexer: horasAbertas > horasLivres || acima.length > 0 || Boolean(cheia) || vencidas.length > 0 || remarcar > 0 || grupos.some((g) => g.id.startsWith('adia')),
    motivos,
    equipe,
    grupos,
    ...montarPlano(dossie, abertas),
  };
}

export function resumoDiretoDoPeriodo(dossie: DossieAnalise, analise: AnalisePeriodo, chancePct: number): string
{
  const { conta, equipe, grupos } = analise;
  const abertas = Object.values(dossie.itens).filter((i) => !itemForaDaCargaAtiva(i));
  const contar = (g: GrupoDecisao[]) => g.reduce((soma, grupo) => soma + grupo.pessoas.reduce((s, p) => s + p.tarefas.length, 0), 0);
  const agora = contar(grupos.filter((g) => ['agora', 'adiantar', 'remarcar'].includes(g.id)));
  const adiadas = contar(grupos.filter((g) => g.id.startsWith('adiar-')));
  const vencidas = abertas.filter((i) => i.vencimento && i.vencimento < dossie.dataReferencia).length;
  const horasAbertas = equipe.reduce((soma, p) => soma + p.horasAbertas, 0);
  const horasLivres = equipe.reduce((soma, p) => soma + p.horasLivres, 0);
  const janelaAtual = janelasDasOndas(dossie).DEZ;
  const cheia = janelaMaisCheia(dossie);
  return [
    `${analise.precisaMexer ? 'O cronograma precisa de ajuste para não prometer prazo que não cabe.' : 'O cronograma cabe no período.'}`,
    `De ${ddmm(conta.inicio)} a ${ddmm(conta.fim)} há ${plural(conta.diasUteis, 'dia útil', 'dias úteis')} e cerca de ${conta.diasLivres} livres por pessoa para projetos, já sem recesso, feriado e a reserva de suporte.`,
    `São ${plural(abertas.length, 'tarefa em aberto', 'tarefas em aberto')}${vencidas ? `, ${vencidas} com data que já passou` : ''}: ${agora} para ${janelaAtual.diasUteis > 0 ? 'fechar agora' : 'remarcar'}${adiadas ? `, ${adiadas} para adiar` : ''} e ${abertas.length - agora - adiadas} no prazo que já tinham ou em espera.`,
    `O esforço em aberto soma ${fmtHoras(horasAbertas)}h para ${fmtHoras(horasLivres)}h livres da equipe.${cheia ? ` ${cheia}.` : ''}`,
    janelaAtual.diasUteis > 0 ? `Chance de fechar ${periodoDoDossie(dossie).atual} no prazo: ${chancePct}%.` : `Em ${periodoDoDossie(dossie).atual} não há mais dia útil.`,
  ].join(' ');
}
