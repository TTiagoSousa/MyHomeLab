v2.1.0 — Email, Calendário, mais apps nos workflows e repor tudo

### Novidades
- **Email**: uma página Email nova em Dia a dia. Lê, procura (com a sintaxe do Gmail), marca com estrela, arquiva, marca como lido, manda para o spam ou o lixo, e responde, responde a todos, reencaminha ou escreve emails novos com anexos, em todas as contas Gmail de uma vez ou numa de cada vez. Com uma conta escolhida, as etiquetas aparecem em árvore. Os emails em HTML são limpos e mostrados à parte, adaptados ao tema escuro, com as imagens de fora bloqueadas até deixares e «Ver original» em cada mensagem.
- **Calendário**: uma página Calendário com eventos, repetição e lembretes, sincronização nos dois sentidos com o Google Calendar e o Nextcloud, subscrições .ics só de leitura, ferramentas do Jarvis e um passo de workflow. Ao carregar num dia, aparece o que está marcado (ou nada) e um botão para criar um evento nesse dia.
- **Repor tudo**: em Definições → Zona de perigo, o MyHomeLab volta ao início: apaga ligações, servidores, MCP, workflows, tarefas, documentos, calendário, saúde e conversas, fica só o teu login e o Jarvis volta sozinho. Mostra o que vai apagar e pede APAGAR e a palavra-passe.
- **Apps nos workflows**: passos do Jellyfin, Gitea Mirror, Frigate, Stirling-PDF, Proxmox Backup Server, Immich, ClickHouse, Nginx, Coolify, TREK, openGym, Nextcloud, Forgejo, Dispatcharr e GameTracker, cada um com o estado, as atualizações e «abrir para estudo», e os ramos deles em Atualizações das apps.
- **Atualizações**: os passos de agente podem instalar sozinhos as atualizações estudadas, dentro da janela de instalação, depois de confirmar um backup recente do CT/VM. A verificação do backup vê agora o Proxmox Backup Server e o próprio Proxmox, e o estado da atualização diz ao agente que máquina ver.
- **Projetos**: temporizadores nas tarefas e nas colunas que movem cartões numa data, gatilhos de entrada numa coluna com documentos ligados, sub-listas nas tarefas, e as versões acabadas de sair esperam 7 dias antes do estudo.
- **Estrutura**: estado do ping em direto no diagrama, molduras de casas e divisões com arrumação automática, e uma bolha de chat por casa.
- **Workflows**: etiquetas com ícones, filtros na lista por projeto, etiqueta, estado, gatilho e app, e um painel de definições mais largo.
- **App Android**: uma app só de chat, com conversas, passos em direto, cartões de aprovação, modos de permissão e o tema empresarial.
- **Backups**: backups espelho completos, com o ficheiro de ambiente do servidor e a sessão do Claude Code.

### Correções
- **Calendário**: o campo do título do evento já não fica esmagado.
- **MCP**: o cabeçalho da janela do MCP fica dentro da janela.
- **Workflows**: os workflows de coluna arrancam para as tarefas que já estavam à espera quando o servidor volta.

### Melhorias
- **MCP**: saem os MCP de origem que tinhas de correr à parte (Nextcloud, Forgejo, Jellyfin); os que existem são apagados da próxima vez que abres a lista.
- **Monitorização dos serviços**: as quebras vêm agora só dos workflows; o passo Ping guarda o estado de cada app.
- **Segurança**: DOMPurify atualizado para a 3.5.1.
