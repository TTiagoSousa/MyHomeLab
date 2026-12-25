v2.7.0 — Apps do GitHub e do dongle Zigbee SONOFF

### Novidades
- **App do GitHub**: liga uma conta do GitHub com um token pessoal em Apps ligadas. Os workflows ganham um passo GitHub (issues, pull requests, repositórios) e um gatilho que arranca quando abre uma issue nova, para as issues irem sozinhas para o quadro de um projeto.
- **App do dongle Zigbee SONOFF**: liga um SONOFF Dongle-M pelo endereço e pela palavra-passe. A página mostra se está online, se o Home Assistant / Zigbee2MQTT está ligado, as versões do firmware e as últimas notificações. O assistente da Casa inteligente também o consegue ler, e nada no dongle é alterado.
- **Dongle nos workflows**: um passo SONOFF Dongle só de leitura e o modelo "Ping do dongle Zigbee", que faz ping a cada dongle de 10 em 10 minutos e te avisa quando cai ou quando o Home Assistant o perde.
- **Ping por app**: o passo Ping tem um modo novo, "Apps escolhidas", que faz ping a todas as apps de um tipo ou só às que escolheres.
- **Estrutura**: as apps da casa (como o dongle) passam a ter o ponto verde ou vermelho dado pelos workflows de Ping.
- **Cópias de segurança**: saem as cópias do próprio MyHomeLab; o contentor fica com as cópias do Proxmox / PBS.
- **App Android**: páginas Hoje, Calendário e Tarefas no menu lateral, para marcar e criar tarefas e criar eventos.
