import { describe, expect, it } from 'vitest';
import { criarItensBaselineDevKitu } from '../parserAvantExpandido.ts';
import { EQUIPE_PADRAO_DEV, PARAMETROS_SIMULACAO_PADRAO, type ItemDossie } from '../typesDossie.ts';
import { cenaParaSvg, estimarLargura, problemasDaCena } from './cena.ts';
import { distribuirEmRaias, faixasNaoUteis, graficoCapacidade, graficoGantt, graficoKanban, graficoLinhaTempo } from './graficos.ts';
import { cargaPorPessoaNaJanela, janelasDasOndas } from './ondas.ts';
import { decisoesBinarias, matrizTradeOffs } from './sinteseExecutiva.ts';

const dossie = () =>
{
  const { mapaItens, ordemCodigos } = criarItensBaselineDevKitu(PARAMETROS_SIMULACAO_PADRAO);
  return { itens: mapaItens, ordemCodigos, parametros: PARAMETROS_SIMULACAO_PADRAO, equipe: EQUIPE_PADRAO_DEV, dataReferencia: '2026-12-11' };
};

const textos = (c: { prims: Array<{ t: string }> }) => c.prims.filter((p): p is { t: 'text'; texto: string; x: number; y: number; tam: number; ancora?: string } & { t: string } => p.t === 'text');

describe('pdfVetorial: geradores puros', () =>
{
  it('janela de dezembro com 8 dias úteis e capacidade de 70% por pessoa', () =>
  {
    const d = dossie();
    expect(janelasDasOndas(d).DEZ).toMatchObject({ inicio: '2026-12-14', fim: '2026-12-23', diasUteis: 8 });
    expect(cargaPorPessoaNaJanela(d).pessoas.map((p) => p.capacidadePlanejavel)).toEqual([33.6, 44.8, 44.8]);
  });

  it('as 4 cenas só usam a paleta achatada e SVG seguro, com tamanho explícito em pt', () =>
  {
    const d = dossie();
    const cenas = [graficoCapacidade(d), graficoLinhaTempo(d), ...graficoGantt(d), graficoKanban(d)];
    for (const c of cenas)
    {
      expect(problemasDaCena(c), c.id).toEqual([]);
      const svg = cenaParaSvg(c);
      expect(svg).toMatch(/viewBox="0 0 [\d.]+ [\d.]+" width="[\d.]+pt" height="[\d.]+pt"/);
      expect(svg).not.toMatch(/oklch|var\(--|url\(#|foreignObject|feGaussianBlur/);
    }
  });

  it('capacidade: rótulo numérico fora da barra e linha de corte tracejada por pessoa', () =>
  {
    const c = graficoCapacidade(dossie(), 515);
    const cortes = c.prims.filter((p) => p.t === 'line' && p.dash?.length);
    expect(cortes.length).toBeGreaterThanOrEqual(3);
    const valores = textos(c).filter((t) => /h de [\d,]+ h$/.test(t.texto));
    expect(valores).toHaveLength(3);
    for (const v of valores) expect(v.x).toBeGreaterThanOrEqual(515 - 112);
    expect(textos(c).some((t) => t.texto.startsWith('Linha tracejada'))).toBe(true);
  });

  it('capacidade: tarefas em 1 coluna à esquerda do corte, sem cortar palavra', () =>
  {
    const d = dossie();
    const titulo = 'Integração completa entre cadastro clínico e agendamento ocupacional das unidades regionais';
    for (const item of Object.values(d.itens)) item.titulo = titulo;
    const c = graficoCapacidade(d, 515);
    const tarefas = textos(c).filter((t) => /^(?:DEV|SST)-\d+ .* h$/.test(t.texto));
    expect(tarefas.length).toBeGreaterThan(3);
    expect(new Set(tarefas.map((t) => t.x)).size).toBe(1);
    expect(new Set(tarefas.map((t) => t.y)).size).toBe(tarefas.length);
    const cortes = c.prims.flatMap((p) => p.t === 'line' && p.dash?.length && p.x1 > 118 ? [p] : []);
    for (const t of tarefas)
    {
      const corte = cortes.filter((l) => l.y1 < t.y).at(-1)!;
      expect(t.x + estimarLargura(t.texto, t.tam) / 1.25).toBeLessThanOrEqual(corte.x1);
      const nome = t.texto.replace(/^\S+ /, '').replace(/ · [\d,]+ h$/, '').replace(/\.\.\.$/, '');
      expect(`${titulo} `.startsWith(`${nome} `), nome).toBe(true);
    }
  });

  it('linha do tempo: 2 sub-raias por pessoa e faixa de recesso', () =>
  {
    const d = dossie();
    const { barras } = distribuirEmRaias(Object.values(d.itens).filter((i) => i.responsavel.startsWith('Mariana')), d, 3.5);
    expect(new Set(barras.map((b) => b.raia))).toEqual(new Set([0, 1]));
    expect(faixasNaoUteis('2026-12-11', '2027-03-31', d)).toEqual(expect.arrayContaining([
      { inicio: '2026-12-24', fim: '2027-01-01', rotulo: 'Recesso' },
      { inicio: '2027-02-08', fim: '2027-02-09', rotulo: 'Carnaval (segunda)' },
      { inicio: '2027-01-20', fim: '2027-01-20', rotulo: 'São Sebastião (RJ)' },
    ]));
    const c = graficoLinhaTempo(d);
    expect(textos(c).filter((t) => ['Douglas', 'Mariana', 'Rodrigo'].includes(t.texto))).toHaveLength(3);
  });

  it('Gantt: coluna de 230 pt sem encavalar título e dono, conector de dependência e "!" em data inválida', () =>
  {
    const d = dossie();
    d.itens['DEV-020'] = { ...d.itens['DEV-020']!, notaDecisao: 'Depende de DEV-343 pronto.' };
    const [pagina] = graficoGantt(d);
    expect(pagina!.prims.some((p) => p.t === 'path')).toBe(true);
    expect(textos(pagina!).some((t) => t.texto === '!')).toBe(true);
    const linhas = new Map<number, Array<{ texto: string; x: number; tam: number; ancora?: string }>>();
    for (const t of textos(pagina!)) if (t.x < 230) linhas.set(t.y, [...(linhas.get(t.y) ?? []), t]);
    for (const grupo of linhas.values())
    {
      const titulo = grupo.find((t) => t.x === 52);
      const dono = grupo.find((t) => t.ancora === 'end');
      if (titulo && dono) expect(52 + estimarLargura(titulo.texto, titulo.tam)).toBeLessThan(dono.x - estimarLargura(dono.texto, dono.tam));
    }
  });

  it('Gantt pagina acima de 22 linhas repetindo cabeçalho temporal e linha de Hoje', () =>
  {
    const d = dossie();
    for (let i = 0; i < 30; i++)
    {
      const codigo = `DEV-${700 + i}`;
      d.itens[codigo] = { ...d.itens['DEV-343']!, codigo, numeroUnico: 700 + i, titulo: `Demanda extra ${i}` } as ItemDossie;
      d.ordemCodigos.push(codigo);
    }
    const paginas = graficoGantt(d);
    expect(paginas.length).toBeGreaterThanOrEqual(2);
    for (const p of paginas)
    {
      expect(textos(p).some((t) => t.texto.startsWith('Hoje '))).toBe(true);
      expect(textos(p).some((t) => /^(Jan|Fev|Mar)\/27$/.test(t.texto))).toBe(true);
      expect(textos(p).filter((t) => /^DEV-\d+$/.test(t.texto) && t.x === 4).length).toBeLessThanOrEqual(22);
    }
  });

  it('kanban: 4 colunas com teto seguro e selo contratual', () =>
  {
    const d = dossie();
    const c = graficoKanban(d);
    expect(textos(c).filter((t) => t.texto.startsWith('Teto seguro:'))).toHaveLength(4);
    expect(textos(c).some((t) => t.texto === 'DEZ/26')).toBe(true);
    expect(textos(c).some((t) => t.texto.startsWith('Dep. '))).toBe(true);
  });

  it('quadro cheio vira lista de uma linha por tarefa e a linha do tempo dá nome a cada barra', () =>
  {
    const d = dossie();
    const total = Object.values(d.itens).filter((i) => i.onda !== 'pausado_p2').length;
    const quadro = textos(graficoKanban(d, 770, 230)).map((t) => t.texto);
    expect(quadro.some((t) => t.includes('na lista de decisões'))).toBe(false);
    expect(new Set(quadro.filter((t) => /^(?:DEV|SST)-\d+$/.test(t))).size).toBe(total);
    const nomes = textos(graficoLinhaTempo(d)).filter((t) => /^(?:DEV|SST)-\d+ \S/.test(t.texto));
    const comDono = Object.values(d.itens).filter((i) => i.onda !== 'pausado_p2' && d.equipe.some((p) => p.nome === i.responsavel));
    expect(nomes).toHaveLength(comDono.length);
    for (const n of nomes) expect(n.ancora === 'end' ? n.x : n.x + estimarLargura(n.texto, n.tam)).toBeLessThanOrEqual(770);
    expect(textos(graficoLinhaTempo(d)).some((t) => t.texto === 'De...')).toBe(false);
  });

  it('decisões e trocas 1 para 1 em linguagem de negócio, sem travessão', () =>
  {
    const d = dossie();
    d.itens['DEV-045'] = { ...d.itens['DEV-045']!, onda: 'janeiro', inicio: '2027-01-04', vencimento: '2027-01-08' };
    const decisoes = decisoesBinarias(d);
    expect(decisoes.some((x) => x.pergunta.startsWith('DEV-045') && /DEZ\/26/.test(x.pergunta))).toBe(true);
    const trocas = matrizTradeOffs(d);
    expect(trocas.some((t) => t.entra.startsWith('DEV-045'))).toBe(true);
    expect(JSON.stringify([decisoes, trocas])).not.toMatch(/[—–]|WIP|P85|Monte Carlo/);
  });
});
