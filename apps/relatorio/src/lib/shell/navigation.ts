import type { NomeIcone } from '#lib/ui/Icon.svelte';

export interface ItemMenu
{
  href: string;
  nome: string;
  dica: string;
}

export interface GrupoMenu
{
  id: string;
  nome: string;
  icone: NomeIcone;
  itens: ItemMenu[];
}

export const inicioMenu: ItemMenu = {
  href: '/',
  nome: 'Início',
  dica: 'Visão executiva da semana',
};

export const gruposMenu: GrupoMenu[] = [
  {
    id: 'painel',
    nome: 'Painel e cards',
    icone: 'rows',
    itens: [
      { href: '/painel', nome: 'Diário do painel', dica: 'Cole prints, comente cada um e guarde por pasta' },
      { href: '/demandas', nome: 'Demandas', dica: 'Criar e editar cards com histórico de etapa' },
      { href: '/cards', nome: 'Cards', dica: 'Busca, filtros e detalhes das demandas lidas' },
    ],
  },
  {
    id: 'ciclo',
    nome: 'Ciclo e rotina',
    icone: 'calendar',
    itens: [
      { href: '/semana', nome: 'Semana', dica: 'Planejar, acompanhar o Radar 48h e fechar a semana' },
      { href: '/calendario', nome: 'Calendário', dica: 'Cronograma geral do mês' },
      { href: '/mes', nome: 'Mês', dica: 'Visão consolidada do período e evolução' },
      { href: '/atas', nome: 'Atas e combinados', dica: 'Resumos executivos e radar de prazos' },
    ],
  },
  {
    id: 'processos',
    nome: 'Ferramentas',
    icone: 'sliders',
    itens: [
      { href: '/listas', nome: 'Listas', dica: 'Checklists de implantação' },
      { href: '/fluxos', nome: 'Fluxos', dica: 'Editor visual de processos' },
      { href: '/planilhas', nome: 'Planilhas', dica: 'Material, orçamento e .xlsx' },
      { href: '/priorizacao', nome: 'Priorização', dica: 'Impacto × Esforço e RICE' },
    ],
  },
  {
    id: 'saidas',
    nome: 'Relatórios',
    icone: 'pdf',
    itens: [
      { href: '/dossie', nome: 'Dossiê Executivo', dica: 'Documento vivo com simulador de ondas, parecer e PDF' },
      { href: '/relatorio', nome: 'Gerar relatório', dica: 'PDF, Excel e link ao vivo' },
      { href: '/vivos', nome: 'Links ao vivo', dica: 'Links públicos que atualizam sozinhos para a gestão' },
      { href: '/consultor', nome: 'Consultor de Métricas', dica: 'Auditoria cruzada do mês, AVANT e Git' },
      { href: '/modelos', nome: 'Modelos', dica: 'Estrutura dos relatórios' },
      { href: '/retornos', nome: 'Retornos', dica: 'Respostas dos links enviados' },
    ],
  },
];
