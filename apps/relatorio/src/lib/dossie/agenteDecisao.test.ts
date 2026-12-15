import { describe, expect, it } from 'vitest';
import { compararPareceresDossie, gerarParecerAgente, OBJETIVOS_REORGANIZACAO, opcoesAcaoFechamento, planejarReorganizacao } from './agenteDecisao.ts';
import { criarItensBaselineDevKitu, recalcularItemDossie } from './parserAvantExpandido.ts';
import { resumirOndas } from './pdfVetorial/ondas.ts';
import {
  EQUIPE_PADRAO_DEV,
  PARAMETROS_SIMULACAO_PADRAO,
  type ItemDossie,
  type RegimeCalendario,
} from './typesDossie.ts';

const TERMOS_BANIDOS = [
  /\bWIP\b/i,
  /\bP85\b/i,
  /\bP50\b/i,
  /\bP15\b/i,
  /\bP90\b/i,
  /Monte\s+Carlo/i,
  /Vaz[aã]o/i,
  /Cauda\s+longa/i,
  /\bBuffer\b/i,
  /Right-?sizing/i,
  /[—–]/,
];

function coletarTextosDiretoria(parecer: ReturnType<typeof gerarParecerAgente>): string
{
  return [
    parecer.rotuloSeguranca,
    parecer.resumoCenario,
    parecer.cruzamentoDezJan,
    ...parecer.gargalos,
    ...parecer.conflitos.flatMap((c) => [c.titulo, c.detalhe]),
    ...parecer.recomendacoes.flatMap((r) => [r.titulo, r.problemaCurto, r.ganhoAntesDepois, r.impactoEsperado, r.impactoSimulado.resumoDelta]),
    ...parecer.equipe.map((e) => `${e.nome} ${e.rotuloStatus}`),
    parecer.fila.explicacao,
    parecer.dezembro.rotuloNivel,
    parecer.janeiro.rotuloNivel,
  ].join('\n');
}

describe('agenteDecisao (consultor probabilístico determinístico)', () =>
{
  it('diagnostica estouro de dezembro, desvio P2, desequilíbrio da equipe e feriado no baseline DEV/KITU', () =>
  {
    const baseline = criarItensBaselineDevKitu(PARAMETROS_SIMULACAO_PADRAO);
    const parecer = gerarParecerAgente({
      itens: baseline.mapaItens,
      parametros: PARAMETROS_SIMULACAO_PADRAO,
      equipe: EQUIPE_PADRAO_DEV,
      dataReferencia: '2026-12-10',
    });

    expect(parecer.dezembro.diasUteis).toBe(9);
    expect(parecer.dezembro.limiteSeguroEntregas).toBe(6);
    expect(parecer.dezembro.entregasPlanejadas).toBe(8);
    expect(parecer.dezembro.excessoEntregas).toBe(2);

    expect(parecer.janeiro.diasUteis).toBe(19);
    expect(parecer.janeiro.limiteSeguroEntregas).toBeGreaterThanOrEqual(14);

    const douglas = parecer.equipe.find((p) => p.id === 'douglas');
    const mariana = parecer.equipe.find((p) => p.id === 'mariana');
    const rodrigo = parecer.equipe.find((p) => p.id === 'rodrigo');

    expect(douglas?.status).toBe('com_espaco');
    expect(mariana?.status).toBe('sobrecarregado');
    expect(rodrigo?.status).toBe('sobrecarregado');
    expect(rodrigo?.horasFuturasEmAndamento).toBe(7);

    expect(parecer.gargalos.length).toBeGreaterThanOrEqual(2);
    expect(parecer.gargalos.length).toBeLessThanOrEqual(3);

    const tiposAcao = parecer.recomendacoes.map((r) => r.tipoAcao);
    expect(tiposAcao).toContain('mover_excesso_janeiro');
    expect(tiposAcao).toContain('pausar_p2');
    expect(tiposAcao).toContain('alocar_sem_dono');
    expect(tiposAcao).toContain('corrigir_feriado');
  });

  it('aplica recomendações acionáveis e confirma melhora imediata de segurança e carga', () =>
  {
    const baseline = criarItensBaselineDevKitu(PARAMETROS_SIMULACAO_PADRAO);
    const itens: Record<string, ItemDossie> = { ...baseline.mapaItens };
    // Coloca DEV-043 em dezembro para simular cenario de 9 entregas P1 em dezembro
    itens['DEV-043'] = { ...itens['DEV-043']!, onda: 'dezembro' };

    const antes = gerarParecerAgente({
      itens,
      parametros: PARAMETROS_SIMULACAO_PADRAO,
      equipe: EQUIPE_PADRAO_DEV,
      dataReferencia: '2026-12-10',
    });

    expect(antes.dezembro.entregasPlanejadas).toBe(9);
    expect(antes.dezembro.chanceCumprimentoPct).toBeLessThan(45);

    for (const rec of antes.recomendacoes)
    {
      for (const mut of rec.mutacoes)
      {
        const atual = itens[mut.codigo];
        if (!atual) continue;
        itens[mut.codigo] = recalcularItemDossie(
          { ...atual, ...mut.mudancas },
          PARAMETROS_SIMULACAO_PADRAO,
          '2026-12-10',
        );
      }
    }

    const depois = gerarParecerAgente({
      itens,
      parametros: PARAMETROS_SIMULACAO_PADRAO,
      equipe: EQUIPE_PADRAO_DEV,
      dataReferencia: '2026-12-10',
    });

    expect(depois.dezembro.entregasPlanejadas).toBe(6);
    expect(depois.dezembro.chanceCumprimentoPct).toBeGreaterThanOrEqual(85);
    expect(depois.nivelSeguranca).toBe('seguro');
    expect(depois.itensFuturosEmAndamento.length).toBe(0);
    expect(depois.itensComAnomaliaData.some((i) => i.codigo === 'DEV-027')).toBe(false);

    const rodrigoAntes = antes.equipe.find((p) => p.id === 'rodrigo')!;
    const rodrigoDepois = depois.equipe.find((p) => p.id === 'rodrigo')!;
    expect(rodrigoDepois.horasProjetadasAtivas).toBeLessThan(rodrigoAntes.horasProjetadasAtivas);

    const delta = compararPareceresDossie(antes, depois);
    expect(delta.mudou).toBe(true);
    expect(delta.deltaChanceDezembroPct).toBeGreaterThan(30);
    expect(delta.texto).not.toMatch(/[—–]/);
    expect(antes.conflitos.length).toBeGreaterThanOrEqual(3);
    expect(antes.recomendacoes.every((r) => r.impactoSimulado.resumoDelta.length > 5)).toBe(true);
  });

  describe('planejarReorganizacao', () =>
  {
    const base = () =>
    {
      const baseline = criarItensBaselineDevKitu(PARAMETROS_SIMULACAO_PADRAO);
      return {
        itens: baseline.mapaItens,
        parametros: PARAMETROS_SIMULACAO_PADRAO,
        equipe: EQUIPE_PADRAO_DEV,
        dataReferencia: '2026-12-10',
      };
    };

    const aplicar = (dossie: ReturnType<typeof base>, plano: ReturnType<typeof planejarReorganizacao>) =>
    {
      const itens = { ...dossie.itens };
      for (const mut of plano.mutacoes)
      {
        itens[mut.codigo] = recalcularItemDossie({ ...itens[mut.codigo]!, ...mut.mudancas }, dossie.parametros, dossie.dataReferencia);
      }
      return { ...dossie, itens };
    };

    it('concluir abate a carga da pessoa na hora', () =>
    {
      const dossie = base();
      const item = Object.values(dossie.itens).find((entrada) => entrada.responsavel.startsWith('Mariana') && entrada.onda === 'dezembro' && (entrada.horasNominais ?? 0) > 0);
      expect(item).toBeTruthy();
      const antes = gerarParecerAgente(dossie).equipe.find((pessoa) => pessoa.nome.startsWith('Mariana'))!.horasProjetadasAtivas;
      const itens = { ...dossie.itens, [item!.codigo]: { ...item!, concluida: true } };
      const depois = gerarParecerAgente({ ...dossie, itens }).equipe.find((pessoa) => pessoa.nome.startsWith('Mariana'))!.horasProjetadasAtivas;
      expect(depois).toBeLessThan(antes);
      expect(antes - depois).toBeGreaterThan(item!.horasNominais ?? 0);
    });

    it('oferece opções genéricas de fechamento sem meses fixos e fecha período livre escolhido', () =>
    {
      const opcoes = opcoesAcaoFechamento('2026-12-14');
      expect(opcoes.map((opcao) => opcao.rotulo)).toEqual([
        'Fechar janela atual',
        'Fechar período escolhido',
        'Fechar mais de um mês',
        'Fechar trimestre',
        'Equilibrar a carga',
        'Datas úteis',
        'Isolar bloqueios',
      ]);
      expect(opcoesAcaoFechamento('2027-04-19').map((opcao) => opcao.rotulo)).toEqual(
        opcoes.map((opcao) => opcao.rotulo),
      );
      expect(opcoes.map((opcao) => opcao.rotulo).join(' ')).not.toMatch(/dezembro\/|janeiro\/|[—–]/i);

      const dossie = base();
      const planoLivre = planejarReorganizacao(dossie, 'fechar_janela', {
        inicioData: '2026-12-11',
        fimData: '2026-12-23',
      });
      expect(planoLivre.mutacoes.length).toBeGreaterThan(0);
      expect(JSON.stringify(planoLivre.mutacoes)).not.toMatch(/[—–]/);
    });

    it('recalcula carga projetada, ocupação da onda e ordenação ao editar horas e prioridade no card', () =>
    {
      const dossie = base();
      const alvo = Object.values(dossie.itens).find((entrada) =>
        entrada.responsavel.startsWith('Mariana') && entrada.onda === 'dezembro' && !entrada.compromissoDezembro);
      expect(alvo).toBeTruthy();

      const antesParecer = gerarParecerAgente(dossie);
      const antesMariana = antesParecer.equipe.find((pessoa) => pessoa.nome.startsWith('Mariana'))!.horasProjetadasAtivas;
      const antesOnda = resumirOndas({ ...dossie, ordemCodigos: Object.keys(dossie.itens) }).find((o) => o.onda === 'DEZ')!;

      const horasNovas = (alvo!.horasNominais ?? 2) + 4;
      const atualizado = recalcularItemDossie(
        { ...alvo!, horasNominais: horasNovas, origemHoras: 'informada', prioridadeManual: 'critica', complexidadeManual: 'alta' },
        dossie.parametros,
        dossie.dataReferencia,
      );
      const itensEditados = { ...dossie.itens, [alvo!.codigo]: atualizado };

      const depoisParecer = gerarParecerAgente({ ...dossie, itens: itensEditados });
      const depoisMariana = depoisParecer.equipe.find((pessoa) => pessoa.nome.startsWith('Mariana'))!.horasProjetadasAtivas;
      const depoisOnda = resumirOndas({ ...dossie, itens: itensEditados, ordemCodigos: Object.keys(itensEditados) }).find((o) => o.onda === 'DEZ')!;

      expect(depoisMariana).toBeCloseTo(antesMariana + 4 * dossie.parametros.fatorMargem, 1);
      expect(depoisOnda.horas).toBeGreaterThan(antesOnda.horas);
      expect(depoisOnda.ocupacaoPct).toBeGreaterThanOrEqual(antesOnda.ocupacaoPct);

      const rebaixado = recalcularItemDossie(
        { ...alvo!, prioridadeManual: 'baixa' },
        dossie.parametros,
        dossie.dataReferencia,
      );
      const ondaRebaixada = resumirOndas({
        ...dossie,
        itens: { ...dossie.itens, [alvo!.codigo]: rebaixado },
        ordemCodigos: Object.keys(dossie.itens),
      }).find((o) => o.onda === 'DEZ')!;
      const idxCritica = depoisOnda.itens.findIndex((entrada) => entrada.codigo === alvo!.codigo);
      const idxBaixa = ondaRebaixada.itens.findIndex((entrada) => entrada.codigo === alvo!.codigo);
      expect(idxCritica).toBeLessThan(idxBaixa);
    });

    it('demanda de Todos pesa as horas para cada pessoa e não troca de dono ao equilibrar', () =>
    {
      const dossie = base();
      const alvo = Object.values(dossie.itens).find((entrada) => entrada.onda === 'dezembro' && !entrada.responsavel && (entrada.horasNominais ?? 0) > 0)!;
      const paraTodos = { ...dossie, itens: { ...dossie.itens, [alvo.codigo]: { ...alvo, responsavel: 'Todos', semResponsavel: false, horasNominais: 30 } } };
      const semAlvo = { ...dossie, itens: { ...dossie.itens, [alvo.codigo]: { ...alvo, horasNominais: 0 } } };
      const antes = gerarParecerAgente(semAlvo).equipe;
      const depois = gerarParecerAgente(paraTodos).equipe;
      const extra = 30 * dossie.parametros.fatorMargem;
      expect(depois).toHaveLength(antes.length);
      depois.forEach((pessoa, i) => expect(pessoa.horasProjetadasAtivas - antes[i]!.horasProjetadasAtivas).toBeCloseTo(extra, 0));

      const horasDez = (d: typeof dossie) => resumirOndas({ ...d, ordemCodigos: Object.keys(d.itens) }).find((o) => o.onda === 'DEZ')!.horas;
      expect(horasDez(paraTodos) - horasDez(semAlvo)).toBeCloseTo(extra * dossie.equipe.length, 0);

      for (const { id } of OBJETIVOS_REORGANIZACAO)
      {
        const mutacao = planejarReorganizacao(paraTodos, id).mutacoes.find((m) => m.codigo === alvo.codigo);
        expect(mutacao?.mudancas.responsavel, id).toBeUndefined();
      }
    });

    it('abate carga ativa e tira do teto da onda quando item fica cancelado ou prorrogado, e restaura ao reativar', () =>
    {
      const dossie = base();
      const itensMarianaDez = Object.values(dossie.itens).filter((entrada) =>
        entrada.responsavel.startsWith('Mariana') && entrada.onda === 'dezembro' && (entrada.horasNominais ?? 0) > 0);
      expect(itensMarianaDez.length).toBeGreaterThanOrEqual(2);
      const [itemCancelado, itemProrrogado] = itensMarianaDez;

      const antesParecer = gerarParecerAgente(dossie);
      const antesHoras = antesParecer.equipe.find((pessoa) => pessoa.nome.startsWith('Mariana'))!.horasProjetadasAtivas;
      const antesOnda = resumirOndas({ ...dossie, ordemCodigos: Object.keys(dossie.itens) }).find((o) => o.onda === 'DEZ')!;

      const itensInativos: Record<string, ItemDossie> = {
        ...dossie.itens,
        [itemCancelado!.codigo]: recalcularItemDossie({ ...itemCancelado!, situacao: 'cancelada', concluida: false }, dossie.parametros, dossie.dataReferencia),
        [itemProrrogado!.codigo]: recalcularItemDossie({ ...itemProrrogado!, situacao: 'prorrogada', concluida: false }, dossie.parametros, dossie.dataReferencia),
      };

      const depoisParecer = gerarParecerAgente({ ...dossie, itens: itensInativos });
      const depoisHoras = depoisParecer.equipe.find((pessoa) => pessoa.nome.startsWith('Mariana'))!.horasProjetadasAtivas;
      const depoisOnda = resumirOndas({ ...dossie, itens: itensInativos, ordemCodigos: Object.keys(itensInativos) }).find((o) => o.onda === 'DEZ')!;

      expect(depoisHoras).toBeLessThan(antesHoras);
      expect(depoisParecer.dezembro.entregasPlanejadas).toBe(antesParecer.dezembro.entregasPlanejadas - 2);
      expect(depoisOnda.itens.some((entrada) => entrada.codigo === itemCancelado!.codigo)).toBe(false);
      expect(depoisOnda.itens.some((entrada) => entrada.codigo === itemProrrogado!.codigo)).toBe(false);
      expect(depoisOnda.horas).toBeLessThan(antesOnda.horas);

      const reativados: Record<string, ItemDossie> = {
        ...itensInativos,
        [itemCancelado!.codigo]: recalcularItemDossie({ ...itensInativos[itemCancelado!.codigo]!, situacao: 'ativa', concluida: false }, dossie.parametros, dossie.dataReferencia),
        [itemProrrogado!.codigo]: recalcularItemDossie({ ...itensInativos[itemProrrogado!.codigo]!, situacao: 'ativa', concluida: false }, dossie.parametros, dossie.dataReferencia),
      };
      const parecerReativado = gerarParecerAgente({ ...dossie, itens: reativados });
      expect(parecerReativado.dezembro.entregasPlanejadas).toBe(antesParecer.dezembro.entregasPlanejadas);
      expect(parecerReativado.equipe.find((pessoa) => pessoa.nome.startsWith('Mariana'))!.horasProjetadasAtivas).toBe(antesHoras);
    });

    it('fecha mais de um mês no intervalo pedido sem mover compromisso firme', () =>
    {
      const dossie = base();
      const plano = planejarReorganizacao(dossie, 'fechar_meses', { inicioMes: '2026-12', fimMes: '2027-01' });
      expect(OBJETIVOS_REORGANIZACAO.some((objetivo) => objetivo.id === 'fechar_meses' && objetivo.rotulo === 'Fechar mais de um mês')).toBe(true);
      for (const mut of plano.mutacoes)
      {
        if (mut.mudancas.onda === 'janeiro') expect(dossie.itens[mut.codigo]!.compromissoDezembro).toBeFalsy();
      }
      expect(JSON.stringify(plano.mutacoes)).not.toMatch(/[—–]/);
    });

    it('fecha o trimestre sem mover compromisso firme', () =>
    {
      const dossie = base();
      const plano = planejarReorganizacao(dossie, 'fechar_trimestre');
      for (const mut of plano.mutacoes)
      {
        if (mut.mudancas.onda === 'janeiro') expect(dossie.itens[mut.codigo]!.compromissoDezembro).toBeFalsy();
      }
      expect(plano.mutacoes.every((mut) => !/[—–]/.test(JSON.stringify(mut.mudancas)))).toBe(true);
    });

    it('fecha dezembro no limite seguro sem mover compromisso firme', () =>
    {
      const dossie = base();
      const plano = planejarReorganizacao(dossie, 'fechar_dezembro');
      expect(plano.mudamDeMes).toBe(2);
      expect(plano.entregasDezembroDepois).toBe(6);
      expect(plano.chanceDezembroDepoisPct).toBeGreaterThan(plano.chanceDezembroAntesPct);
      for (const mut of plano.mutacoes)
      {
        if (mut.mudancas.onda === 'janeiro') expect(dossie.itens[mut.codigo]!.compromissoDezembro).toBeFalsy();
      }
      const depois = gerarParecerAgente(aplicar(dossie, plano));
      const invalidas = depois.itensComAnomaliaData.filter((i) => i.onda !== 'pausado_p2' && /sem expediente|0 dias|anterior/i.test(i.anomaliaData ?? ''));
      expect(invalidas).toEqual([]);
    });

    it('equilibra carga sem deixar ninguém acima do limite quando há folga', () =>
    {
      const plano = planejarReorganizacao(base(), 'equilibrar_carga');
      expect(plano.trocamDono + plano.pausadas).toBeGreaterThan(0);
      const somaAntes = plano.carga.reduce((s, p) => s + Math.max(0, p.horasAntes - p.capacidadeHoras), 0);
      const somaDepois = plano.carga.reduce((s, p) => s + Math.max(0, p.horasDepois - p.capacidadeHoras), 0);
      expect(somaDepois).toBeLessThan(somaAntes);
    });

    it('fechar dezembro elimina a sobrecarga da Mariana com folga no Douglas e no Rodrigo', () =>
    {
      const dossie = base();
      const codigos = Object.keys(dossie.itens);
      const [mariana, douglas, rodrigo] = codigos;
      dossie.itens = {
        [mariana!]: { ...dossie.itens[mariana!]!, onda: 'dezembro', statusOriginal: 'Planejado', responsavel: 'Mariana Coutinho', horasNominais: 24.52, compromissoDezembro: false, bloqueioExterno: undefined },
        [douglas!]: { ...dossie.itens[douglas!]!, onda: 'dezembro', statusOriginal: 'Planejado', responsavel: 'Douglas Cerqueira', horasNominais: 4.52, compromissoDezembro: false, bloqueioExterno: undefined },
        [rodrigo!]: { ...dossie.itens[rodrigo!]!, onda: 'dezembro', statusOriginal: 'Planejado', responsavel: 'Rodrigo Cinelli', horasNominais: 1, compromissoDezembro: false, bloqueioExterno: undefined },
      };

      const plano = planejarReorganizacao(dossie, 'fechar_dezembro');
      const marianaDepois = plano.carga.find((p) => p.nome === 'Mariana Coutinho');

      expect(marianaDepois?.horasAntes).toBe(61.3);
      expect(plano.carga.find((p) => p.nome === 'Douglas Cerqueira')?.horasAntes).toBe(11.3);
      expect(plano.carga.find((p) => p.nome === 'Rodrigo Cinelli')?.horasAntes).toBe(2.5);
      expect(plano.linhas.length).toBeGreaterThan(0);
      expect(marianaDepois?.horasDepois).toBeLessThanOrEqual(marianaDepois?.capacidadeHoras ?? 0);
    });

    it('equilibra a carga individual e respeita o teto P85 em cascata entre Virada e Meio Jan', () =>
    {
      const dossie = base();
      const modelo = Object.values(dossie.itens)[0]!;
      dossie.itens = Object.fromEntries(Array.from({ length: 30 }, (_, idx) =>
      {
        const codigo = `DEV-${800 + idx}`;
        return [codigo, {
          ...modelo,
          codigo,
          numeroUnico: 800 + idx,
          titulo: `Demanda ${idx + 1}`,
          onda: 'dezembro' as const,
          ondaPlanejada: 'VIRADA' as const,
          statusOriginal: 'Planejado',
          responsavel: 'Mariana Coutinho',
          horasNominais: 24.52 / 13,
          compromissoDezembro: false,
          bloqueioExterno: undefined,
          vencimento: undefined,
          inicio: undefined,
        }];
      }));

      const plano = planejarReorganizacao(dossie, 'fechar_dezembro');
      const depois = aplicar(dossie, plano);
      const ondas = resumirOndas({ ...depois, ordemCodigos: Object.keys(depois.itens) });
      const virada = ondas.find((onda) => onda.onda === 'VIRADA')!;
      const meioJaneiro = ondas.find((onda) => onda.onda === 'MEIO_JAN')!;

      expect(plano.carga.every((p) => p.usoDepoisPct <= 100)).toBe(true);
      expect(virada.itens.length).toBeLessThanOrEqual(virada.tetoSeguro);
      expect(meioJaneiro.itens.length).toBeGreaterThan(0);
      expect(meioJaneiro.itens.length).toBeLessThanOrEqual(meioJaneiro.tetoSeguro);
      expect(meioJaneiro.itens.some((item) => item.motivoAlocacao === 'Movido por teto P85')).toBe(true);
    });

    it('agenda tarefas sem data em dias úteis, fora do recesso e com no máximo 2 simultâneas por pessoa', () =>
    {
      const dossie = base();
      dossie.itens = { ...dossie.itens };
      const codigos = Object.keys(dossie.itens);
      for (const cod of codigos.slice(6))
      {
        if (dossie.itens[cod]!.responsavel.startsWith('Mariana')) dossie.itens[cod] = { ...dossie.itens[cod]!, responsavel: 'Rodrigo Cinelli' };
      }
      for (const cod of codigos.slice(0, 6))
      {
        const { vencimento: _v, inicio: _i, ...resto } = dossie.itens[cod]!;
        dossie.itens[cod] = { ...resto, onda: 'dezembro', responsavel: 'Mariana Coutinho' };
      }
      const plano = planejarReorganizacao(dossie, 'datas_uteis');
      expect(plano.ganhamData).toBeGreaterThanOrEqual(6);

      const recesso = (iso: string) => iso >= '2026-12-24' && iso <= '2026-12-31';
      const ocupacao = new Map<string, number>();
      for (const mut of plano.mutacoes)
      {
        const { inicio, vencimento } = mut.mudancas;
        expect(inicio && vencimento).toBeTruthy();
        expect(recesso(inicio!) || recesso(vencimento!)).toBe(false);
        expect(new Date(`${inicio}T12:00:00Z`).getUTCDay() % 6).not.toBe(0);
        const resp = mut.mudancas.responsavel ?? dossie.itens[mut.codigo]!.responsavel;
        if (!resp.startsWith('Mariana')) continue;
        for (let d = inicio!; d <= vencimento!; d = new Date(Date.parse(`${d}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10))
        {
          ocupacao.set(d, (ocupacao.get(d) ?? 0) + 1);
        }
      }
      expect(Math.max(...ocupacao.values())).toBeLessThanOrEqual(2);
    });

    it('isola bloqueios externos em espera e não usa travessões', () =>
    {
      const dossie = base();
      const plano = planejarReorganizacao(dossie, 'isolar_bloqueios');
      for (const item of Object.values(dossie.itens).filter((i) => i.bloqueioExterno && i.onda !== 'espera'))
      {
        expect(plano.mutacoes.find((mut) => mut.codigo === item.codigo)?.mudancas.onda).toBe('espera');
      }
      const texto = plano.linhas.map((l) => `${l.antes} ${l.depois} ${l.titulo}`).join(' ');
      expect(texto).not.toMatch(/[—–]/);
    });
  });

  it('nunca emite termos técnicos banidos nem travessões em nenhum regime de calendário', () =>
  {
    const baseline = criarItensBaselineDevKitu(PARAMETROS_SIMULACAO_PADRAO);
    const regimes: RegimeCalendario[] = ['recesso_21_31', 'recesso_24_31', 'sem_24_25_31', 'so_natal'];

    for (const regime of regimes)
    {
      const parecer = gerarParecerAgente({
        itens: baseline.mapaItens,
        parametros: { ...PARAMETROS_SIMULACAO_PADRAO, regime },
        equipe: EQUIPE_PADRAO_DEV,
        dataReferencia: '2026-12-10',
      });
      const texto = coletarTextosDiretoria(parecer);
      for (const padrao of TERMOS_BANIDOS)
      {
        expect(texto, `Termo banido ${padrao} encontrado no regime ${regime}`).not.toMatch(padrao);
      }
    }
  });
});
