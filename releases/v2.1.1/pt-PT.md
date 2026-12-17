v2.1.1 — Regras do email com tempos curtos, workflows mais seguros e espelho em espera

### Correções
- **Regras do email**: uma regra pode arquivar só ao fim de 30 minutos, 1, 4 ou 6 horas. Cada volta arquiva os emails da regra que ainda estão na caixa de entrada e já têm essa idade, no máximo 200 por regra.
- **Workflows**: «Uma de cada vez» espera também pelas execuções paradas ou em estudo; falhas curtas da base de dados tentam outra vez em vez de falhar a execução; os passos que se podem repetir retomam depois de um reinício; Cancelar pára mesmo o passo do agente; cada passo tem «Se falhar: parar / continuar»; um disparo de hora que falhou por mais de 30 minutos (ajustável) salta em vez de correr a qualquer hora; os testes dos passos contam para os limites de gasto da IA.
- **Atualizações das apps**: o workflow usa agora «Abrir as novas» para todas as apps, por isso uma app que falhe já não pára as outras. A janela de instalação é 02:00–06:00 e o agente que revê a lista só corre se a coluna tiver cartões.
- **Backups**: um espelho reposto arranca em espera e não faz nada sozinho (workflows, regras do email, instalações, sincronizações, backups) até o ativares em Admin → Instância. A verificação do backup antes de instalar só vê o servidor Proxmox da própria atualização.
- **Projetos**: temporizadores de colunas que iam mover um cartão para trás e para a frente sem fim são recusados.
- **Repor tudo**: fica bloqueado ao fim de 5 palavras-passe erradas em 15 minutos, e enquanto houver uma conversa, um backup ou uma sincronização a correr.
- **Email**: trocar de pasta depressa já não mostra a lista errada, uma conta que falha uma vez volta a ser tentada em «Carregar mais», as imagens bloqueadas já não servem para saber que abriste o email, e os anexos grandes demais são recusados logo.
- **Subscrições do calendário**: os endereços de dentro do servidor são recusados, os ficheiros ficam limitados a 5 MB durante o download, só se escrevem os eventos que mudaram e o endereço fica guardado cifrado.
- **Segurança**: limites de pedidos para o site todo e para o login, as versões 0.x contam como salto grande, e bibliotecas atualizadas (body-parser, multer, follow-redirects e outras).
