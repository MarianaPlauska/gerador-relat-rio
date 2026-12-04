import { lerCsv, lerSinaisDaDescricao, numeroBr, semAcento } from '@supervisao/core';
import type { EstatisticaHoras, FaixaIdade, LeituraAvant, PainelConsultor } from './tipos.ts';

const dataCsv = (valor: string) =>
{
  const m = valor.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : undefined;
};

const fimDoMes = (mes: string) =>
{
  const [ano, mesNumero] = mes.split('-').map(Number);
  return new Date(Date.UTC(ano!, mesNumero!, 0)).toISOString().slice(0, 10);
};

const diasEntre = (de: string, ate: string) =>
  Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);

const faixaDe = (dias: number): FaixaIdade => (dias < 7 ? 'ate7' : dias <= 15 ? 'de7a15' : 'mais15');

const casa = (n: number) => Math.round(n * 10) / 10;

function percentil(valores: number[], p: number): number | undefined
{
  if (!valores.length) return undefined;
  const ordenados = [...valores].sort((a, b) => a - b);
  const posicao = (ordenados.length - 1) * p;
  const base = Math.floor(posicao);
  const fracao = posicao - base;
  const baixo = ordenados[base]!;
  const alto = ordenados[Math.min(base + 1, ordenados.length - 1)]!;
  return baixo + (alto - baixo) * fracao;
}

function horasDe(valores: number[]): EstatisticaHoras
{
  const mediana = percentil(valores, 0.5);
  const media = valores.length ? casa(valores.reduce((soma, valor) => soma + valor, 0) / valores.length) : undefined;
  const p25 = percentil(valores, 0.25);
  const p75 = percentil(valores, 0.75);
  const p85 = percentil(valores, 0.85);
  const p95 = percentil(valores, 0.95);
  const estatistica: EstatisticaHoras = {
    n: valores.length,
    ate4h: valores.filter((valor) => valor <= 4).length,
    acima48h: valores.filter((valor) => valor > 48).length,
  };
  if (mediana !== undefined) estatistica.mediana = casa(mediana);
  if (media !== undefined) estatistica.media = media;
  if (p85 !== undefined) estatistica.p85 = casa(p85);
  if (p95 !== undefined) estatistica.p95 = casa(p95);
  if (p25 !== undefined && p75 !== undefined) estatistica.iqr = casa(p75 - p25);
  return estatistica;
}

const mesmoNome = (responsavel: string, pessoaNome: string) =>
{
  const a = semAcento(responsavel).trim();
  const b = semAcento(pessoaNome).trim();
  if (!a || !b || /^sem respons/.test(a)) return false;
  if (a === b) return true;
  const primeiro = b.split(' ')[0] ?? '';
  return primeiro.length > 2 && a.startsWith(primeiro);
};

const concluido = (status: string) => /resolvido|cancelado|conclu/.test(semAcento(status));

export function auditarAvant(csv: string, pessoaNome: string, mes: string, hoje: string, painel?: PainelConsultor): LeituraAvant
{
  const vazio = horasDe([]);
  const semLeitura: LeituraAvant = {
    horas: vazio,
    criticas: 0,
    altas: 0,
    normaisOuBaixas: 0,
    fechados: 0,
    abertos: [],
    entregasNoPrazo: 0,
    entregasComData: 0,
  };
  if (!csv.trim() || !/^\d{4}-\d{2}$/.test(mes)) return semLeitura;
  const [cabecalho, ...linhas] = lerCsv(csv.replace(/^\uFEFF/, ''));
  if (!cabecalho) return semLeitura;
  const coluna = (nome: string) => cabecalho.findIndex((item) => semAcento(item.trim()) === semAcento(nome));
  const indice = {
    id: coluna('ID'),
    abertura: coluna('Abertura'),
    descricao: coluna('Descricao'),
    status: coluna('Status'),
    prioridade: coluna('Prioridade'),
    responsavel: coluna('Responsavel'),
    conclusao: coluna('Conclusao'),
    horas: coluna('Horas'),
    solucao: coluna('Solucao'),
  };
  if (indice.id < 0) return semLeitura;
  const fim = fimDoMes(mes);
  const referencia = hoje.slice(0, 7) === mes && hoje < fim ? hoje : fim;
  const daPessoa = linhas.filter((linha) => mesmoNome(linha[indice.responsavel] ?? '', pessoaNome));
  const fechados = daPessoa.filter((linha) => (dataCsv(linha[indice.conclusao] ?? '') ?? '').startsWith(mes));
  const horas = horasDe(fechados.flatMap((linha) =>
  {
    const valor = numeroBr((linha[indice.horas] ?? '').trim());
    return Number.isFinite(valor) && valor > 0 ? [valor] : [];
  }));
  let criticas = 0;
  let altas = 0;
  let normaisOuBaixas = 0;
  for (const linha of fechados)
  {
    const prioridade = semAcento(linha[indice.prioridade] ?? '');
    if (/critica/.test(prioridade)) criticas += 1;
    else if (/\balta\b/.test(prioridade)) altas += 1;
    else if (/normal|baixa|media/.test(prioridade)) normaisOuBaixas += 1;
  }
  const abertos = daPessoa.flatMap((linha) =>
  {
    const conclusao = dataCsv(linha[indice.conclusao] ?? '');
    const status = linha[indice.status] ?? '';
    if (conclusao || concluido(status)) return [];
    const abertura = dataCsv(linha[indice.abertura] ?? '');
    if (!abertura || abertura > referencia) return [];
    const idadeDias = diasEntre(abertura, referencia);
    if (idadeDias < 0) return [];
    return [{
      codigo: (linha[indice.id] ?? '').trim().toUpperCase(),
      titulo: (linha[indice.descricao] ?? '').split('\n').map((parte) => parte.trim()).find(Boolean) ?? '',
      idadeDias,
      faixa: faixaDe(idadeDias),
    }];
  });
  const leitura: LeituraAvant = {
    horas,
    criticas,
    altas,
    normaisOuBaixas,
    fechados: fechados.length,
    abertos,
    entregasNoPrazo: 0,
    entregasComData: 0,
  };
  if (indice.solucao >= 0)
    leitura.fechadosSemSolucao = fechados.filter((linha) => !(linha[indice.solucao] ?? '').trim()).length;
  const julgados = fechados.flatMap((linha) =>
  {
    const conclusao = dataCsv(linha[indice.conclusao] ?? '');
    const prazo = lerSinaisDaDescricao(linha[indice.descricao] ?? '').prazo;
    if (!conclusao || !prazo) return [];
    return [conclusao <= prazo];
  });
  if (julgados.length)
  {
    leitura.entregasComData = julgados.length;
    leitura.entregasNoPrazo = julgados.filter(Boolean).length;
  }
  else if (painel?.prazoPct !== undefined && Number.isFinite(painel.prazoPct) && fechados.length)
  {
    const taxa = Math.min(100, Math.max(0, painel.prazoPct)) / 100;
    leitura.entregasComData = fechados.length;
    leitura.entregasNoPrazo = Math.round(taxa * fechados.length);
  }
  return leitura;
}
