v2.9.0 — Instalações à noite sem perguntas

### Novidades
- **Instalar o que está em Ready to update às 03:00**: um modelo de workflow novo pega, todas as noites às 03:00, nas atualizações em Ready to update, uma de cada vez (apps e o host Proxmox), e instala-as sem perguntar: validações até às 06:00 (sem outra a instalar, espaço livre; sem aprovações extra para major, kernel ou versão nova do Proxmox VE), snapshot, instalar e verificar. O que passar das 06:00 fica para a noite seguinte e o host Proxmox nunca é reiniciado.
- **Se a atualização falhar: Failed**: uma opção nova nos passos Validações e Instalar e verificar. Uma validação falhada, ou um problema na instalação (snapshot falhado, instalação que não avançou, verificação com problema), põe a atualização em Failed com o motivo e um aviso, em vez de Waiting for reply. Para tentar outra vez, volta a pô-la em Ready to update.
- **As colunas que faltam voltam**: criar um workflow a partir de um modelo recria as colunas das atualizações de que precisa (como a Failed) no fim da secção delas, com o nome e a cor de origem.

### Correções
- **Nome mais claro**: a opção nova chama-se "Se a atualização falhar", para não se confundir com o "Se falhar" genérico de cada passo.
