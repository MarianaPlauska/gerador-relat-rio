# Referências de UI/UX e gestão

Fontes consultadas antes de desenhar telas do OrbisOS, com o que foi adotado e onde. Regra em `AGENTS.md`, seção "Pesquisa antes de desenhar".

## Consulta de 31/12/2026: organizar a semana da equipe

| Fonte | O que diz | O que foi adotado |
| --- | --- | --- |
| [NN/g, aplicações complexas](https://www.nngroup.com/articles/complex-application-design/) | Reduzir a bagunça sem reduzir a capacidade | A conta fica por trás; a tela mostra só a decisão |
| [NN/g, revelar aos poucos](https://www.nngroup.com/articles/progressive-disclosure/) | No máximo dois níveis de detalhe | "Como foi calculado" em aba própria; "Ficam para depois" recolhido |
| [NN/g, estado vazio](https://www.nngroup.com/articles/empty-state-interface-design/) | Tela vazia deve ensinar o próximo passo | Sem demanda, a tela diz como trazer e leva ao Diário |
| [Kanban Guide](https://kanbanguides.org/english/) | Limitar o trabalho em andamento e acompanhar o fluxo por métricas | Reserva para suporte, poucas tarefas em "Comece por", tamanho da fila |
| [Scrum.org, Monte Carlo](https://www.scrum.org/resources/blog/monte-carlo-forecasting-scrum) | Previsão é faixa com confiança, não promessa | "Chance de fechar" por tarefa e por pessoa |
| [Sunsama, planejamento semanal](https://help.sunsama.com/docs/usage-guides/weekly-objectives/weekly-planning) | Ritual curto: escolher o que cabe na semana | "11 de 24 tarefas cabem nesta semana" abre a tela |
| [Motion, agenda automática](https://www.usemotion.com/help/time-management/auto-scheduling) | O sistema monta a agenda pela prioridade e pelo prazo | O Orbis propõe; só grava com "Aplicar a proposta", e dá para desfazer |
| [Linear, triagem](https://linear.app/docs/triage) | Uma entrada única: aceitar, recusar, marcar duplicada ou adiar | Feito na consulta seguinte, em `/entrada` |
| [Microsoft, links do Teams](https://learn.microsoft.com/en-us/microsoftteams/platform/concepts/build-and-test/deep-link-teams) | O link abre a conversa com o texto pronto e a pessoa envia | Mensagens por pessoa em "Organizar a semana" |

## Consulta de 31/12/2026: entrada única, prazo sugerido, etapas e histórico

| Fonte | O que diz | O que foi adotado e onde |
| --- | --- | --- |
| [Linear, triagem](https://linear.app/docs/triage) | Aceitar, recusar com comentário, marcar duplicada ou adiar até uma data; sugere responsável e duplicadas | As quatro ações em cada linha de `/entrada`; adiado volta sozinho; repetido fica ligado à demanda que já existe |
| [NN/g, simplificar formulários](https://www.nngroup.com/articles/eas-framework-simplify-forms/) | Eliminar, automatizar e simplificar campos; preencher e deixar a pessoa conferir | Título, módulo, prioridade, responsável, horas e prazo já vêm preenchidos e podem ser trocados |
| [NN/g, carga cognitiva em formulários](https://www.nngroup.com/articles/4-principles-reduce-cognitive-load/) | Estrutura, transparência, clareza e apoio | Cada sugestão traz o motivo embaixo do campo; os campos de origem só aparecem quando há texto |
| [Atlassian, metas por prioridade](https://support.atlassian.com/jira-service-management-cloud/docs/use-priority-to-group-sla-goals/) | Cada prioridade tem a sua meta de tempo | Crítica e alta entram na frente; as demais vão para a primeira semana com horas livres |
| [Kanban Guide](https://kanbanguides.org/english/) | A expectativa de prazo é uma previsão com probabilidade | "85% das tarefas parecidas terminam em até N dias úteis" como base do prazo sugerido |
| [Clockify, cronômetro esquecido](https://clockify.me/help/track-time-and-expenses/idle-detection) | Avisar e deixar a pessoa decidir o que fazer com o tempo | Aviso a partir de 2 dias úteis rodando e correção das horas em `/demandas`, aba Etapas |
| [SaaSUI, histórico de atividade](https://www.saasui.design/blog/saas-activity-feed-audit-log-ux-patterns) | Quem, o quê, antes e depois, agrupado por dia, separando pessoa de sistema | Aba Histórico em `/demandas`, com o que foi feito no Orbis e o que veio da leitura do AVANT |
