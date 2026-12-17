import { createHmac } from 'node:crypto';

export const SUNFY_INGEST_PADRAO = 'https://simply-life.vercel.app/api/webhooks/ingest';

export interface AmbienteSunfy
{
  SUNFY_INGEST_URL?: string | undefined;
  SUNFY_USER_ID?: string | undefined;
  SUNFY_WEBHOOK_SECRET?: string | undefined;
}

export interface ConfigSunfy
{
  url: string;
  userId: string;
  segredo: string;
}

export interface ItemSunfy
{
  codigo: string;
  titulo: string;
  etapa?: string | undefined;
  projeto?: string | undefined;
  observacao?: string | undefined;
  dia?: string | undefined;
  horario?: string | undefined;
  prioridade?: string | undefined;
  // intercorrência não tem código do AVANT: o título vai sem o id técnico
  tipo?: 'intercorrencia' | undefined;
}

export type PrioridadeSunfy = 'alta' | 'media' | 'baixa';

export interface PayloadSunfy
{
  user_id: string;
  source: 'orbis';
  external_ref: string;
  title: string;
  content: string;
  due_at?: string;
  priority: PrioridadeSunfy;
}

export interface ResultadoItemSunfy
{
  codigo: string;
  ok: boolean;
  acao?: 'criado' | 'atualizado';
  erro?: string;
}

export interface ResultadoLoteSunfy
{
  total: number;
  criados: number;
  atualizados: number;
  erros: number;
  resultados: ResultadoItemSunfy[];
}

export class ErroConfigSunfy extends Error
{
  constructor(readonly faltando: string[])
  {
    super(`SunFy não configurado. Falta definir: ${faltando.join(', ')}.`);
  }
}

export function configDoAmbiente(env: AmbienteSunfy): ConfigSunfy
{
  const faltando = (['SUNFY_USER_ID', 'SUNFY_WEBHOOK_SECRET'] as const).filter((nome) => !env[nome]?.trim());
  if (faltando.length) throw new ErroConfigSunfy(faltando);
  return {
    url: env.SUNFY_INGEST_URL?.trim() || SUNFY_INGEST_PADRAO,
    userId: env.SUNFY_USER_ID!.trim(),
    segredo: env.SUNFY_WEBHOOK_SECRET!.trim(),
  };
}

export function referenciaExterna(codigo: string): string
{
  return codigo.trim().replace(/^orbis:/i, '');
}

export function horarioDe(texto: string | undefined): string | undefined
{
  const achado = /(\d{1,2})[:h](\d{2})/.exec(texto ?? '');
  if (!achado) return undefined;
  return `${achado[1]!.padStart(2, '0')}:${achado[2]}`;
}

export function vencimentoDe(dia: string | undefined, horario: string | undefined): string | undefined
{
  const data = /^\d{4}-\d{2}-\d{2}/.exec(dia ?? '')?.[0];
  if (!data) return undefined;
  const hora = horarioDe(horario);
  return hora ? `${data}T${hora}` : data;
}

export function prioridadeDe(texto: string | undefined): PrioridadeSunfy
{
  const valor = (texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (/crit|alta|urgent/.test(valor)) return 'alta';
  if (/baixa/.test(valor)) return 'baixa';
  return 'media';
}

export function montarPayload(item: ItemSunfy, userId: string): PayloadSunfy
{
  const codigo = referenciaExterna(item.codigo);
  const contexto = [
    item.etapa && `Etapa: ${item.etapa}`,
    item.projeto && `Projeto: ${item.projeto}`,
    item.horario && `Janela: ${item.horario}`,
    item.observacao,
  ].filter(Boolean).join('. ');
  const vencimento = vencimentoDe(item.dia, item.horario);
  return {
    user_id: userId,
    source: 'orbis',
    external_ref: codigo,
    title: item.tipo === 'intercorrencia' ? `Intercorrência: ${item.titulo.trim()}` : `${codigo}: ${item.titulo.trim()}`,
    content: contexto,
    ...(vencimento ? { due_at: vencimento } : {}),
    priority: prioridadeDe(item.prioridade),
  };
}

export function assinar(corpo: string, segredo: string): string
{
  return `sha256=${createHmac('sha256', segredo).update(corpo, 'utf8').digest('hex')}`;
}

export function montarPedido(item: ItemSunfy, config: ConfigSunfy): { corpo: string; cabecalhos: Record<string, string> }
{
  const corpo = JSON.stringify(montarPayload(item, config.userId));
  return {
    corpo,
    cabecalhos: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.segredo}`,
      'X-Webhook-Signature': assinar(corpo, config.segredo),
    },
  };
}

function acaoDaResposta(status: number, corpo: unknown): 'criado' | 'atualizado'
{
  const texto = JSON.stringify(corpo ?? {}).toLowerCase();
  if (status === 201 || /"(action|status|result)":"(created|inserted)"|"created":true/.test(texto)) return 'criado';
  return 'atualizado';
}

export async function enviarParaSunFy(item: ItemSunfy, config: ConfigSunfy, buscar: typeof fetch = fetch): Promise<ResultadoItemSunfy>
{
  const { corpo, cabecalhos } = montarPedido(item, config);
  try
  {
    const resposta = await buscar(config.url, { method: 'POST', headers: cabecalhos, body: corpo });
    const retorno = await resposta.json().catch(() => undefined) as unknown;
    if (!resposta.ok)
    {
      const motivo = (retorno as { error?: string; erro?: string } | undefined);
      return { codigo: item.codigo, ok: false, erro: motivo?.error || motivo?.erro || `SunFy respondeu ${resposta.status}.` };
    }
    return { codigo: item.codigo, ok: true, acao: acaoDaResposta(resposta.status, retorno) };
  }
  catch (erro)
  {
    return { codigo: item.codigo, ok: false, erro: erro instanceof Error ? erro.message : 'Falha de rede.' };
  }
}

export async function enviarLoteParaSunFy(itens: ItemSunfy[], config: ConfigSunfy, buscar: typeof fetch = fetch): Promise<ResultadoLoteSunfy>
{
  const resultados: ResultadoItemSunfy[] = [];
  for (const item of itens) resultados.push(await enviarParaSunFy(item, config, buscar));
  return {
    total: itens.length,
    criados: resultados.filter((r) => r.acao === 'criado').length,
    atualizados: resultados.filter((r) => r.acao === 'atualizado').length,
    erros: resultados.filter((r) => !r.ok).length,
    resultados,
  };
}

function itensValidos(entrada: unknown): ItemSunfy[] | undefined
{
  const lista = (entrada as { itens?: unknown } | undefined)?.itens;
  if (!Array.isArray(lista) || !lista.length) return undefined;
  const validos = lista.filter((item): item is ItemSunfy =>
    !!item && typeof item === 'object'
    && typeof (item as ItemSunfy).codigo === 'string' && !!(item as ItemSunfy).codigo.trim()
    && typeof (item as ItemSunfy).titulo === 'string' && !!(item as ItemSunfy).titulo.trim());
  return validos.length === lista.length ? validos : undefined;
}

export async function tratarPedidoSunfy(
  entrada: unknown,
  env: AmbienteSunfy,
  buscar: typeof fetch = fetch,
): Promise<{ status: number; corpo: Record<string, unknown> }>
{
  let config: ConfigSunfy;
  try
  {
    config = configDoAmbiente(env);
  }
  catch (erro)
  {
    if (erro instanceof ErroConfigSunfy) return { status: 503, corpo: { ok: false, erro: erro.message, faltando: erro.faltando } };
    throw erro;
  }
  const itens = itensValidos(entrada);
  if (!itens) return { status: 400, corpo: { ok: false, erro: 'Envie { itens: [...] } e cada item com codigo e titulo.' } };
  if (itens.length > 100) return { status: 400, corpo: { ok: false, erro: 'Máximo de 100 itens por envio.' } };
  const lote = await enviarLoteParaSunFy(itens, config, buscar);
  return { status: 200, corpo: { ok: true, ...lote } };
}

export interface AmbienteSinalSunfy extends AmbienteSunfy
{
  SUNFY_SINAL_URL?: string | undefined;
}

export interface SinalSunfy
{
  semana: string;
  semanaPesada: boolean;
  motivos: string[];
}

export interface PayloadSinalSunfy
{
  user_id: string;
  source: 'orbis';
  type: 'semana_pesada';
  week: string;
  semanaPesada: boolean;
  reasons: string[];
}

function sinalValido(entrada: unknown): SinalSunfy | undefined
{
  const s = entrada as Partial<SinalSunfy> | undefined;
  if (!s || typeof s.semanaPesada !== 'boolean' || typeof s.semana !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s.semana)) return undefined;
  const motivos = Array.isArray(s.motivos) ? s.motivos.filter((m): m is string => typeof m === 'string').slice(0, 10) : [];
  return { semana: s.semana, semanaPesada: s.semanaPesada, motivos };
}

export function montarPayloadSinal(sinal: SinalSunfy, userId: string): PayloadSinalSunfy
{
  return { user_id: userId, source: 'orbis', type: 'semana_pesada', week: sinal.semana, semanaPesada: sinal.semanaPesada, reasons: sinal.motivos };
}

export async function tratarSinalSunfy(
  entrada: unknown,
  env: AmbienteSinalSunfy,
  buscar: typeof fetch = fetch,
): Promise<{ status: number; corpo: Record<string, unknown> }>
{
  const faltando = (['SUNFY_SINAL_URL', 'SUNFY_USER_ID', 'SUNFY_WEBHOOK_SECRET'] as const).filter((nome) => !env[nome]?.trim());
  if (faltando.length) return { status: 503, corpo: { ok: false, erro: `SunFy não recebe o sinal ainda. Falta definir: ${faltando.join(', ')}.`, faltando } };
  const sinal = sinalValido(entrada);
  if (!sinal) return { status: 400, corpo: { ok: false, erro: 'Envie { semana: "AAAA-MM-DD", semanaPesada: true|false, motivos: [...] }.' } };
  const segredo = env.SUNFY_WEBHOOK_SECRET!.trim();
  const corpo = JSON.stringify(montarPayloadSinal(sinal, env.SUNFY_USER_ID!.trim()));
  const resposta = await buscar(env.SUNFY_SINAL_URL!.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${segredo}`, 'X-Webhook-Signature': assinar(corpo, segredo) },
    body: corpo,
  });
  if (!resposta.ok) return { status: 502, corpo: { ok: false, erro: `SunFy respondeu ${resposta.status}.` } };
  return { status: 200, corpo: { ok: true, semanaPesada: sinal.semanaPesada } };
}
