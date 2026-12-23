import type { CardSnapshot, Pessoa } from '../tipos';

export interface SinaisDescricao
{
  prazo?: string;
  dataFixada: boolean;
  flags: string[];
  porque: string;
}

const MESES: Record<string, string> = {
  jan: '01', fev: '02', mar: '03', abr: '04', mai: '05', jun: '06',
  jul: '07', ago: '08', set: '09', out: '10', nov: '11', dez: '12',
};

const iso = (dia: string, mes: string, ano: string) =>
{
  const y = ano.length === 2 ? `20${ano}` : ano;
  return `${y}-${mes.padStart(2, '0')}-${dia.padStart(2, '0')}`;
};

export function lerSinaisDaDescricao(texto: string, tipo = ''): SinaisDescricao
{
  const flags: string[] = [];
  if (/⚑|🚩/.test(texto)) flags.push('Bandeira');
  if (/travad|bloqueio|bloquead/i.test(texto)) flags.push('Bloqueio');
  if (/compromisso/i.test(texto)) flags.push('Compromisso');
  if (/aguardando/i.test(texto)) flags.push('Aguardando');
  if (/confirmar se entra/i.test(texto)) flags.push('Confirmar se entra');

  let prazo: string | undefined;
  let dataFixada = false;
  const fixada = texto.match(/data fixada em\s+(\d{1,2})\/(\d{1,2})\/(\d{2,4})/i);
  if (fixada) { prazo = iso(fixada[1]!, fixada[2]!, fixada[3]!); dataFixada = true; }
  else
  {
    // só vale data anunciada como prazo; data com hora é carimbo da triagem
    const datas = [...texto.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b(?!\s+\d{1,2}:\d{2})/g)]
      .filter((m) => /prazo|at[eé]\b|entreg|previs|venc|fixad|limite|dispon[ií]v|come[cç]a|compromisso/i.test(texto.slice(Math.max(0, m.index - 40), m.index)));
    const ultima = datas.at(-1);
    if (ultima) prazo = iso(ultima[1]!, ultima[2]!, ultima[3]!);
    else
    {
      const mes = texto.match(/\b(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\/(\d{2,4})\b/i);
      if (mes) prazo = `${mes[2]!.length === 2 ? `20${mes[2]}` : mes[2]}-${MESES[mes[1]!.toLowerCase()]}-01`;
    }
  }

  const limpa = texto.replace(/⚑|🚩/g, '').replace(/\s+/g, ' ').trim();
  const fraseInteira = (limpa.split(/(?<=\.)\s+/)[0] ?? limpa).trim();
  const frase = fraseInteira.length <= 280 ? fraseInteira : `${fraseInteira.slice(0, fraseInteira.lastIndexOf(' ', 280) > 40 ? fraseInteira.lastIndexOf(' ', 280) : 280).trim()}`;
  const porque = tipo && frase && !frase.toLowerCase().includes(tipo.toLowerCase()) ? `${tipo}: ${frase}` : frase;
  return { ...(prazo ? { prazo } : {}), dataFixada, flags, porque };
}

const concluido = (card: CardSnapshot) => !!card.concluidoEm || /resolvido|cancelado|conclu/i.test(card.statusCard ?? '');

const diasAte = (hoje: string, prazo: string) =>
  Math.round((Date.parse(`${prazo}T00:00:00Z`) - Date.parse(`${hoje}T00:00:00Z`)) / 86_400_000);

export function classificarRiscos(cards: CardSnapshot[], opcoes: { hoje?: string; pessoas?: Pessoa[] } = {}): CardSnapshot[]
{
  const carga = new Map<string, number>();
  for (const card of cards)
  {
    const id = card.responsavelEtapaAtual ?? card.responsaveis[0];
    if (!id || concluido(card)) continue;
    carga.set(id, (carga.get(id) ?? 0) + (card.horasEstimadas ?? 0));
  }
  return cards.map((card) =>
  {
    if (concluido(card)) return card;
    const motivos: string[] = [];
    const prazo = card.previsao ?? card.vencimento;
    if (opcoes.hoje && prazo && diasAte(opcoes.hoje, prazo) >= 0 && diasAte(opcoes.hoje, prazo) <= 2) motivos.push('Prazo ate 48h');
    for (const flag of card.avisosLeitura ?? []) if (!motivos.includes(flag)) motivos.push(flag);
    if (/cr[ií]tica/i.test(card.prioridadeCard ?? '')) motivos.push('Prioridade crítica');
    const id = card.responsavelEtapaAtual ?? card.responsaveis[0];
    const capacidade = opcoes.pessoas?.find((p) => p.id === id)?.capacidadeHorasSemana ?? 40;
    if (id && (carga.get(id) ?? 0) > capacidade) motivos.push('Sobrecarga');
    if (!motivos.length) return card.motivosRisco ? { ...card, motivosRisco: undefined, ritmoPainel: card.ritmoPainel === 'em_risco' ? undefined : card.ritmoPainel } : card;
    return { ...card, motivosRisco: motivos, ritmoPainel: card.ritmoPainel === 'atrasado' ? 'atrasado' : 'em_risco' };
  });
}

export interface FluxoFila
{
  entradas: number;
  saidas: number;
  saldo: number;
}

export function fluxoDaFila(atual: CardSnapshot[], anterior: CardSnapshot[]): FluxoFila
{
  const agora = new Map(atual.map((c) => [c.codigo, c]));
  const antes = new Map(anterior.map((c) => [c.codigo, c]));
  const ativo = (c: CardSnapshot) => !concluido(c);
  const entradas = [...agora.values()].filter((c) => ativo(c) && !antes.has(c.codigo)).length;
  const saidas = [...antes.values()].filter((c) => ativo(c) && (!agora.has(c.codigo) || !ativo(agora.get(c.codigo)!))).length;
  return { entradas, saidas, saldo: [...agora.values()].filter(ativo).length };
}
