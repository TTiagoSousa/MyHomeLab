v1.21.0 — Documentos em pastas, cron jobs do Gmail e apps personalizadas

### Mudanças
- **Documentos em pastas**: acabaram as "Automáticas" e os mapas. Os documentos ficam nas tuas pastas (pastas dentro de pastas, sem limite) ou fora delas. Arrasta documentos e pastas para os mudar de sítio ou de ordem. Os mapas que havia passam a documentos teus.
- **Apagar todos os documentos**: em ⋯ apagas todos os documentos e pastas para recomeçar, depois de escreveres a palavra de confirmação.
- **Cron jobs do Gmail**: cada conta tem três — escrever as regras num documento à escolha, o resumo dos emails do dia nas Notificações, e as propostas de regras (a frequência que tinhas passa para lá).
- **App personalizada**: em Apps ligadas → + App personalizada dás o nome, o endereço, o servidor e o CT/VM. O MyHomeLab vigia-a e, se cair, o agente descobre porquê e corrige o que os documentos da app deixam.
- **Serviços que caem**: sem estares a ver, o agente já pode ligar ou reiniciar o CT/VM, o serviço ou o container. O resto continua à espera do teu sim.
- **Apagar Done e Cancelled**: nas definições de um projeto apagas de uma vez as tarefas fechadas (nas atualizações, também a atualização e o registo dela).
- **Tarefas**: já nada cria tarefas sozinho. As perguntas dos agentes vão para Notificações → Precisa de ti, e os agentes só põem ou arrumam tarefas quando faz sentido.

### Correções
- Um comando sem ti a ver com uma quebra de linha podia esconder um segundo comando; e os alvos do sistema (como poweroff) passam a ser recusados.
