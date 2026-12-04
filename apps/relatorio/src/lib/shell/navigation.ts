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
  itens: ItemMenu[];
}

export const gruposMenu: GrupoMenu[] = [
  {
    id: 'painel',
    nome: 'Painel e cards',
    itens: [
      { href: '/painel', nome: 'Diário do painel', dica: 'Cole prints, comente cada um e guarde por pasta' },
      { href: '/cards', nome: 'Cards', dica: 'Busca, filtros e detalhes das demandas lidas' },
    ],
  },
  {
    id: 'ciclo',
    nome: 'Ciclo e rotina',
    itens: [
      { href: '/ritual', nome: 'Ritual da semana', dica: 'Planejar no P85, radar das 48h e fechar estimado x realizado' },
      { href: '/semana', nome: 'Mesa semanal', dica: 'Extrato de segunda, fechamento de sexta e metas da gestão' },
      { href: '/calendario', nome: 'Calendário', dica: 'Cronograma geral do mês' },
      { href: '/mes', nome: 'Mês', dica: 'Visão consolidada do período e evolução' },
      { href: '/vivos', nome: 'Checklist diário', dica: 'Tarefas do período e registro do dia' },
      { href: '/atas', nome: 'Atas e combinados', dica: 'Resumos executivos e radar de prazos' },
    ],
  },
  {
    id: 'processos',
    nome: 'Ferramentas',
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
    itens: [
      { href: '/relatorio', nome: 'Gerar relatório', dica: 'PDF, link interativo, Teams e pacote IA' },
      { href: '/consultor', nome: 'Consultor de Métricas', dica: 'Auditoria cruzada do mês, AVANT e Git' },
      { href: '/modelos', nome: 'Modelos', dica: 'Estrutura dos relatórios' },
      { href: '/retornos', nome: 'Retornos', dica: 'Respostas dos links enviados' },
    ],
  },
];
