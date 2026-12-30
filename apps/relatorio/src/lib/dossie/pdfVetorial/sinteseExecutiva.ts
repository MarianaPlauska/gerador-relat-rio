import { classificarPrioridade, mesmoResponsavelDossie, PESO_PRIORIDADE } from '../agenteDecisao.ts';
import type { AlertaAnotacaoDossie, ItemDossie } from '../typesDossie.ts';
import { limparTextoCena } from './cena.ts';
import {
  cargaPorPessoaNaJanela,
  horasProjetadas,
  janelasDasOndas,
  ondaExecutivaDoItem,
  primeiroNome,
  resumirOndas,
  rotulosDasOndas,
  terceiroDoItem,
  type DossiePdf,
  type ResumoOnda,
} from './ondas.ts';
import { periodoDoDossie } from '../periodoDossie.ts';

export interface LinhaSinteseOnda
{
  rotulo: string;
  frase: string;
  status: 'ok' | 'atencao' | 'estouro';
}

export interface DecisaoBinaria
{
  pergunta: string;
  opcaoA: string;
  opcaoB: string;
}

export interface TradeOff
{
  pessoa: string;
  entra: string;
  sai: string;
  efeito: string;
}

const fmt = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const protegido = (i: ItemDossie) => Boolean(i.compromissoDezembro) || classificarPrioridade(i) === 'critica';
const ordemCorte = (a: ItemDossie, b: ItemDossie) =>
  PESO_PRIORIDADE[classificarPrioridade(a)] - PESO_PRIORIDADE[classificarPrioridade(b)] || (b.horasNominais ?? 0) - (a.horasNominais ?? 0);

export function sintetizarOndas(dossie: DossiePdf, resumo: ResumoOnda[] = resumirOndas(dossie)): LinhaSinteseOnda[]
{
  return resumo.map((r) =>
  {
    const excesso = r.itens.length - r.tetoSeguro;
    const rotulo = rotulosDasOndas(dossie)[r.onda];
    if (!r.janela.diasUteis) return { rotulo, frase: limparTextoCena(r.itens.length ? `Sem dia útil para ${r.itens.length === 1 ? '1 demanda' : `${r.itens.length} demandas`} (${fmt(r.horas)} h): mover para a próxima janela.` : 'Sem dia útil nesta janela.'), status: r.itens.length ? 'estouro' : 'ok' };
    const status = excesso > 0 || r.ocupacaoPct > 100 ? 'estouro' : r.ocupacaoPct >= 85 ? 'atencao' : 'ok';
    const base = `${r.itens.length} ${r.itens.length === 1 ? 'demanda' : 'demandas'}, ${fmt(r.horas)} h para ${fmt(r.capacidadeHoras)} h disponíveis (${r.ocupacaoPct}%). Teto seguro: ${r.tetoSeguro} entregas.`;
    const decisao = excesso > 0
      ? ` Passa do teto em ${excesso}: cortar ou mover ${excesso === 1 ? 'uma demanda' : `${excesso} demandas`}.`
      : status === 'atencao'
        ? ' Cabe, mas sem folga para imprevistos.'
        : ' Cabe com folga.';
    return { rotulo, frase: limparTextoCena(base + decisao), status };
  });
}

export function decisoesBinarias(
  dossie: DossiePdf,
  analise?: { alertas: AlertaAnotacaoDossie[] },
  resumo: ResumoOnda[] = resumirOndas(dossie),
): DecisaoBinaria[]
{
  const janelas = janelasDasOndas(dossie);
  const periodo = periodoDoDossie(dossie);
  const decisoes: DecisaoBinaria[] = [];
  const itens = Object.values(dossie.itens);

  for (const item of itens.filter((i) => i.compromissoDezembro && ondaExecutivaDoItem(i, janelas) !== 'DEZ'))
  {
    const troca = itens
      .filter((i) => ondaExecutivaDoItem(i, janelas) === 'DEZ' && !protegido(i) && mesmoResponsavelDossie(i.responsavel, item.responsavel))
      .sort((a, b) => Math.abs(horasProjetadas(a, dossie) - horasProjetadas(item, dossie)) - Math.abs(horasProjetadas(b, dossie) - horasProjetadas(item, dossie)))[0];
    decisoes.push({
      pergunta: `${item.codigo} (${item.titulo}) tem compromisso contratual para ${periodo.selo} e está em ${rotulosDasOndas(dossie)[ondaExecutivaDoItem(item, janelas)]}.`,
      opcaoA: troca ? `Trazer para ${periodo.atual} no lugar de ${troca.codigo}` : `Trazer para ${periodo.atual} e aceitar a sobrecarga`,
      opcaoB: 'Negociar a nova data com o cliente',
    });
  }

  for (const alerta of analise?.alertas.filter((a) => a.tipo === 'escopo_mvp') ?? [])
  {
    decisoes.push({
      pergunta: limparTextoCena(alerta.texto),
      opcaoA: `Fatiar: versão mínima em ${periodo.atual}, completa em ${periodo.seguinte}`,
      opcaoB: 'Entregar completo e mover outra demanda para a próxima janela',
    });
  }

  for (const p of cargaPorPessoaNaJanela(dossie).pessoas.filter((pe) => pe.ocupacaoPct > 100))
  {
    decisoes.push({
      pergunta: `${primeiroNome(p.nome)} está com ${p.ocupacaoPct}% do tempo planejável de ${periodo.atual} ocupado.`,
      opcaoA: 'Mover demandas não contratuais para a próxima janela',
      opcaoB: 'Manter e aceitar risco de atraso nas entregas da pessoa',
    });
  }

  for (const item of itens.filter((i) => i.bloqueioExterno && ondaExecutivaDoItem(i, janelas) === 'DEZ'))
  {
    decisoes.push({
      pergunta: `${item.codigo} depende de ${terceiroDoItem(item)} e está em ${periodo.atual}.`,
      opcaoA: `Exigir o material até ${janelas.DEZ.fim.slice(8, 10)}/${janelas.DEZ.fim.slice(5, 7)}`,
      opcaoB: 'Mover para espera até o terceiro entregar',
    });
  }

  const dez = resumo.find((r) => r.onda === 'DEZ');
  if (dez && dez.itens.length > dez.tetoSeguro)
  {
    decisoes.push({
      pergunta: `${periodo.Atual} tem ${dez.itens.length} demandas para um teto seguro de ${dez.tetoSeguro} entregas.`,
      opcaoA: `Cortar ${dez.itens.length - dez.tetoSeguro} e prometer só o que cabe`,
      opcaoB: 'Manter tudo e comunicar o risco à diretoria',
    });
  }

  return decisoes.map((d) => ({ pergunta: limparTextoCena(d.pergunta), opcaoA: limparTextoCena(d.opcaoA), opcaoB: limparTextoCena(d.opcaoB) }));
}

export function matrizTradeOffs(dossie: DossiePdf, limite = 8): TradeOff[]
{
  const janelas = janelasDasOndas(dossie);
  const periodo = periodoDoDossie(dossie);
  const itens = Object.values(dossie.itens);
  const linhas: TradeOff[] = [];
  const usados = new Set<string>();
  const desc = (i: ItemDossie) => `${i.codigo} (${fmt(horasProjetadas(i, dossie))} h)`;

  for (const entra of itens.filter((i) => i.compromissoDezembro && ondaExecutivaDoItem(i, janelas) !== 'DEZ'))
  {
    const sai = itens
      .filter((i) => !usados.has(i.codigo) && ondaExecutivaDoItem(i, janelas) === 'DEZ' && !protegido(i) && mesmoResponsavelDossie(i.responsavel, entra.responsavel))
      .sort((a, b) => Math.abs(horasProjetadas(a, dossie) - horasProjetadas(entra, dossie)) - Math.abs(horasProjetadas(b, dossie) - horasProjetadas(entra, dossie)))[0];
    if (!sai) continue;
    usados.add(sai.codigo);
    const saldo = horasProjetadas(entra, dossie) - horasProjetadas(sai, dossie);
    linhas.push({
      pessoa: primeiroNome(entra.responsavel),
      entra: desc(entra),
      sai: desc(sai),
      efeito: `Cumpre o contrato ${periodo.selo}; carga ${saldo >= 0 ? 'sobe' : 'cai'} ${fmt(Math.abs(saldo))} h`,
    });
  }

  for (const p of cargaPorPessoaNaJanela(dossie).pessoas)
  {
    let horas = p.horas;
    const teto = p.capacidadePlanejavel * 0.85;
    const candidatos = itens
      .filter((i) => !usados.has(i.codigo) && ondaExecutivaDoItem(i, janelas) === 'DEZ' && i.onda !== 'pausado_p2' && !protegido(i) && mesmoResponsavelDossie(i.responsavel, p.nome))
      .sort(ordemCorte);
    for (const sai of candidatos)
    {
      if (horas <= teto) break;
      horas -= horasProjetadas(sai, dossie);
      usados.add(sai.codigo);
      linhas.push({
        pessoa: primeiroNome(p.nome),
        entra: 'Folga para suporte',
        sai: `${desc(sai)} para a próxima janela`,
        efeito: `Ocupação vai para ${p.capacidadePlanejavel > 0 ? Math.round((horas / p.capacidadePlanejavel) * 100) : 0}%`,
      });
    }
  }

  return linhas.slice(0, limite).map((l) => ({
    pessoa: limparTextoCena(l.pessoa),
    entra: limparTextoCena(l.entra),
    sai: limparTextoCena(l.sai),
    efeito: limparTextoCena(l.efeito),
  }));
}
