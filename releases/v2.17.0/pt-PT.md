v2.17.0 — Notificações à tua medida, pelos workflows

### Novidades
- **Tirar com um X**: todos os avisos têm um X. Um problema que continua não volta a cada verificação: só reaparece se mudar (ex.: mais setores pendentes) ou se passar e voltar a acontecer. "Tirar todos" limpa a lista de uma vez; os que esperam uma decisão tua ficam.
- **De onde veio**: cada aviso diz que workflow o abriu, com um botão para o abrir.
- **O Notificar também fecha**: o passo Notificar abre ou fecha um aviso pela chave, para um workflow avisar quando algo falha e fechar o aviso quando fica resolvido.
- **Workflow "Discos com problemas"**: de hora a hora, um passo Proxmox "Saúde dos discos" abre um aviso por disco, pool ZFS ou storage com problema ("17 setores pendentes.") e fecha-o quando passa. É criado e ligado sozinho se tiveres servidores Proxmox.
- **Fim das atualizações**: o "Instalado: …" e o "Falhou: …" passam a vir do passo Instalar das atualizações ("Avisar no fim", ligado por omissão).

### Correções
- **Dongle Zigbee**: o aviso "o Home Assistant não está ligado" fecha sozinho quando o Home Assistant volta a ligar.
