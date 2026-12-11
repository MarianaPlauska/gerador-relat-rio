import { describe, expect, it } from 'vitest';
import { classificarComplexidade, classificarPrioridade, gerarDiretrizesPorPessoa, explicarMetodologia, gerarParecerAgente } from './agenteDecisao.ts';
import { interpretarDiretrizes, pontuarCardsPorTermos, descreverDiretriz } from './interpretadorDiretrizes.ts';
import { criarItensBaselineDevKitu } from './parserAvantExpandido.ts';
import { EQUIPE_PADRAO_DEV, PARAMETROS_SIMULACAO_PADRAO } from './typesDossie.ts';

const base = () => ({
  itens: criarItensBaselineDevKitu(PARAMETROS_SIMULACAO_PADRAO).mapaItens,
  parametros: PARAMETROS_SIMULACAO_PADRAO,
  equipe: EQUIPE_PADRAO_DEV,
  dataReferencia: '2026-12-10',
});

const mudancaDe = (r: ReturnType<typeof interpretarDiretrizes>, codigo: string) =>
  r.plano.mutacoes.find((m) => m.codigo === codigo)?.mudancas;

describe('interpretadorDiretrizes (vetor de palavras local)', () =>
{
  it('acha cards pelo código citado', () =>
  {
    const r = interpretarDiretrizes('manter DEV-020 em dezembro', base());
    expect(mudancaDe(r, 'DEV-020')?.onda).toBe('dezembro');
    expect(r.plano.linhas[0]?.motivo).toContain('manter DEV-020 em dezembro');
  });

  it('acha cards por palavra-chave sem código (TF-IDF e cosseno)', () =>
  {
    const scores = pontuarCardsPorTermos(Object.values(base().itens), ['agenda', 'confid']);
    const melhor = [...scores].sort((a, b) => b[1] - a[1])[0]![0];
    expect(melhor).toBe('DEV-360');

    const r = interpretarDiretrizes('jogar agendamento confidencial pra janeiro', base());
    const m = mudancaDe(r, 'DEV-360');
    expect(m?.onda).toBe('janeiro');
    expect(m?.inicio && m.inicio >= '2027-01-04').toBe(true);
    expect(mudancaDe(r, 'DEV-343')).toBeUndefined();
  });

  it('entende pessoa de origem e redistribui para quem tem folga', () =>
  {
    const r = interpretarDiretrizes('tirar refatorar do Douglas', base());
    const m = mudancaDe(r, 'DEV-331');
    expect(m?.responsavel).toBeTruthy();
    expect(m?.responsavel?.startsWith('Douglas')).toBe(false);

    const alivio = interpretarDiretrizes('aliviar a Mariana', base());
    const mariana = alivio.plano.carga.find((p) => p.nome.startsWith('Mariana'))!;
    expect(mariana.horasDepois).toBeLessThan(mariana.horasAntes);
    expect(alivio.plano.mutacoes.every((mut) => classificarPrioridade(base().itens[mut.codigo]!) !== 'critica')).toBe(true);
  });

  it('filtra por complexidade e respeita o teto de quem recebe', () =>
  {
    const dossie = base();
    const r = interpretarDiretrizes('passar tarefas simples pro Douglas', dossie);
    for (const mut of r.plano.mutacoes)
    {
      expect(mut.mudancas.responsavel).toBe('Douglas Cerqueira');
      expect(classificarComplexidade(dossie.itens[mut.codigo]!)).toBe('baixa');
    }
    const douglas = r.plano.carga.find((p) => p.nome.startsWith('Douglas'))!;
    expect(douglas.horasDepois).toBeLessThanOrEqual(douglas.capacidadeHoras * 1.1);
  });

  it('protege críticas e compromissos no "resto" e respeita o que foi mantido', () =>
  {
    const dossie = base();
    const r = interpretarDiretrizes('manter DEV-360 em dezembro, jogar o resto pra janeiro', dossie);
    expect(mudancaDe(r, 'DEV-360')).toBeUndefined();
    for (const mut of r.plano.mutacoes)
    {
      expect(mut.mudancas.onda).toBe('janeiro');
      expect(classificarPrioridade(dossie.itens[mut.codigo]!)).not.toBe('critica');
    }
    expect(r.plano.mutacoes.length).toBeGreaterThan(0);
    expect(r.avisos.some((a) => a.includes('DEV-343'))).toBe(true);
    expect(r.plano.chanceDezembroDepoisPct).toBeGreaterThan(r.plano.chanceDezembroAntesPct);
  });

  it('move críticas só quando o trecho pede explicitamente', () =>
  {
    const r = interpretarDiretrizes('colocar as críticas do Rodrigo em espera', base());
    expect(r.plano.mutacoes.length).toBeGreaterThan(0);
    expect(r.plano.mutacoes.every((m) => m.mudancas.onda === 'espera')).toBe(true);
  });

  it('avisa quando não entende e nunca usa travessões', () =>
  {
    const r = interpretarDiretrizes(
      'olá equipe; manter DEV-343 e DEV-045 em dezembro, tirar refatorar do Douglas, passar tarefas simples pro Rodrigo e jogar o resto pra janeiro',
      base(),
    );
    expect(r.avisos.length).toBeGreaterThan(0);
    const textos = [
      ...r.avisos,
      ...r.diretrizes.map(descreverDiretriz),
      ...r.plano.linhas.flatMap((l) => [l.antes, l.depois, l.motivo ?? '', l.titulo]),
      ...gerarDiretrizesPorPessoa(base()).map((d) => d.diretriz),
      ...explicarMetodologia(gerarParecerAgente(base()), PARAMETROS_SIMULACAO_PADRAO).flatMap((e) => [e.titulo, e.formula, e.conta, e.porque]),
    ].join('\n');
    expect(textos).not.toMatch(/[—–]/);
    expect(textos).not.toMatch(/Monte\s+Carlo|\bP85\b|\bP50\b|\bWIP\b/i);
  });
});
