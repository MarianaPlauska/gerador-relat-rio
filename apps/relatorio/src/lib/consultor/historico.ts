import { chaveDoEspaco, espacoAtual, firebaseServicos, somenteLeitura, uidAtual } from '../nuvem.svelte.ts';
import { firebaseConfig } from '../firebaseConfig.ts';
import { mesAnterior } from './motorProbabilistico.ts';
import type { AuditoriaSalva } from './tipos.ts';

const CHAVE = 'consultor-auditorias-v1';

export function idDaAuditoria(pessoaId: string, mes: string): string
{
  return `${pessoaId.replace(/[^\w-]/g, '_')}_${mes}`;
}

function lerLocais(): AuditoriaSalva[]
{
  if (typeof localStorage === 'undefined') return [];
  try
  {
    const lista = JSON.parse(localStorage.getItem(chaveDoEspaco(CHAVE)) ?? '[]') as AuditoriaSalva[];
    return Array.isArray(lista) ? lista : [];
  }
  catch
  {
    return [];
  }
}

function guardarLocal(lista: AuditoriaSalva[]): void
{
  localStorage.setItem(chaveDoEspaco(CHAVE), JSON.stringify(lista));
}

const dono = () => espacoAtual() || uidAtual();

export function auditoriaDoMes(lista: AuditoriaSalva[], pessoaId: string, mes: string | undefined): AuditoriaSalva | undefined
{
  if (!mes) return undefined;
  return lista.find((item) => item.pessoaId === pessoaId && item.mes === mes);
}

export function auditoriaAnterior(lista: AuditoriaSalva[], pessoaId: string, mes: string): AuditoriaSalva | undefined
{
  return auditoriaDoMes(lista, pessoaId, mesAnterior(mes));
}

export async function lerAuditorias(): Promise<AuditoriaSalva[]>
{
  const locais = lerLocais();
  const raiz = dono();
  if (!raiz || !firebaseConfig.apiKey) return locais;
  try
  {
    const { fs, banco } = await firebaseServicos();
    const snap = await fs.getDocs(fs.collection(banco, 'usuarios', raiz, 'auditorias'));
    const porId = new Map(locais.map((item) => [item.id, item]));
    for (const documento of snap.docs)
    {
      const item = documento.data() as AuditoriaSalva;
      const atual = porId.get(item.id);
      if (!atual || item.salvaEm >= atual.salvaEm) porId.set(item.id, item);
    }
    const lista = [...porId.values()];
    guardarLocal(lista);
    return lista;
  }
  catch
  {
    return locais;
  }
}

export async function salvarAuditoria(auditoria: AuditoriaSalva): Promise<'nuvem' | 'local'>
{
  const locais = lerLocais().filter((item) => item.id !== auditoria.id);
  locais.push(auditoria);
  guardarLocal(locais);
  const raiz = dono();
  if (!raiz || !firebaseConfig.apiKey || somenteLeitura()) return 'local';
  const { fs, banco } = await firebaseServicos();
  await fs.setDoc(fs.doc(banco, 'usuarios', raiz, 'auditorias', auditoria.id), JSON.parse(JSON.stringify(auditoria)) as AuditoriaSalva);
  return 'nuvem';
}
