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
  // uma linha dizendo para que serve o grupo
  serve: string;
  icone: NomeIcone;
  recolhivel?: boolean;
  itens: ItemMenu[];
}

export const inicioMenu: ItemMenu = {
  href: '/',
  nome: 'Início',
  dica: 'Seu checklist da semana e para onde ir',
};

export const gruposMenu: GrupoMenu[] = [
  {
    id: 'registrar',
    nome: 'Registrar',
    serve: 'O que chegou hoje',
    icone: 'edit',
    itens: [
      { href: '/entrada', nome: 'Entrada', dica: 'Pedidos de qualquer origem para aceitar, adiar, recusar ou marcar como repetidos' },
      { href: '/painel', nome: 'Diário do painel', dica: 'Cole prints do painel do gestor e guarde a leitura do dia' },
      { href: '/demandas', nome: 'Demandas', dica: 'Criar e editar demandas, marcar etapas e ver o histórico' },
      { href: '/atas', nome: 'Atas e combinados', dica: 'Resumo das reuniões e prazos combinados' },
    ],
  },
  {
    id: 'planejar',
    nome: 'Planejar',
    serve: 'Quem faz o quê e quando',
    icone: 'calendar',
    itens: [
      { href: '/organizar', nome: 'Organizar a semana', dica: 'Proposta de quem faz o quê, com a chance de entregar e a mensagem para a equipe' },
      { href: '/semana', nome: 'Semana', dica: 'Planejar, acompanhar o Radar 48h e fechar a semana' },
      { href: '/calendario', nome: 'Calendário', dica: 'Cronograma geral do mês' },
      { href: '/mes', nome: 'Mês', dica: 'Visão consolidada do período e evolução' },
      { href: '/priorizacao', nome: 'Priorização', dica: 'Impacto × Esforço e RICE' },
    ],
  },
  {
    id: 'entregar',
    nome: 'Entregar',
    serve: 'O que vai para a gestão',
    icone: 'pdf',
    itens: [
      { href: '/relatorio', nome: 'Relatório', dica: 'PDF, Excel e link ao vivo da semana ou do mês' },
      { href: '/dossie', nome: 'Dossiê do período', dica: 'Cronograma de um ou mais meses, com simulação e PDF' },
      { href: '/vivos', nome: 'Links ao vivo', dica: 'Links públicos que atualizam sozinhos para a gestão' },
      { href: '/retornos', nome: 'Retornos', dica: 'Respostas dos links enviados' },
    ],
  },
  {
    id: 'mais',
    nome: 'Mais ferramentas',
    serve: 'Consulta e apoio',
    icone: 'sliders',
    recolhivel: true,
    itens: [
      { href: '/cards', nome: 'Cards', dica: 'Busca, filtros e detalhes das demandas lidas' },
      { href: '/listas', nome: 'Listas', dica: 'Checklists de implantação' },
      { href: '/fluxos', nome: 'Fluxos', dica: 'Editor visual de processos' },
      { href: '/planilhas', nome: 'Planilhas', dica: 'Material, orçamento e .xlsx' },
      { href: '/modelos', nome: 'Modelos', dica: 'Estrutura dos relatórios' },
      { href: '/consultor', nome: 'Consultor de Métricas', dica: 'Auditoria cruzada do mês, AVANT e Git' },
    ],
  },
];
