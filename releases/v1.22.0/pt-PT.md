v1.22.0 — Casas, Coolify e a mesma página para todas as apps

### Novidades
- **Casas**: crias as tuas casas em Definições → Casas. Cada servidor Proxmox e cada router TP-Link pode ficar numa casa, e a página Servidores agrupa os servidores por casa.
- **Instalada pelo Coolify**: em "Onde corre", uma app pode dizer que está instalada pelo Coolify, com a conta Coolify e o recurso. Os agentes passam a geri-la pelo Coolify.
- **Pastas e ficheiros do Drive por projeto**: nas definições de um projeto, navegas no Google Drive e ligas pastas ou ficheiros a esse projeto. Uma conta pode servir vários projetos. A página do Google Drive mostra tudo o que está ligado.
- **Regras do Gmail como cron job**: as regras de email correm a partir da página Cron jobs, com ligar/desligar, correr agora e o intervalo.
- **Propostas de regras**: ao ligar o cron job das propostas, escolhes se passam a regra sozinhas ou se esperam por ti. As propostas por decidir chegam às Notificações, onde as aceitas ou recusas; já não ficam na página do Gmail.
- **Atualizações do solidtime e do PostgreSQL**: os dois passam a detetar versões novas e podem ser estudados e instalados como as outras apps. O PostgreSQL só oferece a correção mais recente da versão principal instalada.

### Mudanças
- **A mesma página para todas as apps**: o Home Assistant, o AdGuard e o Proxmox usam o mesmo esquema das outras apps self-hosted: resumo, atualizações, estudos e os cartões dos agentes, documentos e disparos.
- **Menu Definições**: as "Definições" de cada app têm só definições a sério: conta, trocar credenciais, onde corre, as opções da própria app e remover conta.
- **Atualizações em mais apps**: o ClickHouse, o Coolify, o Dispatcharr, o Gitea Mirror, o Jellyfin, o Nginx Proxy Manager, o Plane e o Vaultwarden mostram as atualizações na página da app.
- **Cartões dos cron jobs**: os botões estão sempre pela mesma ordem (Opções, ligar/desligar, Correr agora) e alinhados de cartão para cartão.
