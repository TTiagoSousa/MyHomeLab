v2.10.1 — O NetBird volta a ligar

### Correções
- **Ligar o NetBird**: um token a quem o NetBird não deixa ler o próprio utilizador (`/api/users/current`) já não impede a ligação; o teste passa a ser ler os peers. Um pedido recusado diz que permissão falta (o papel Admin do utilizador de serviço em Team → Service Users), em vez de falar sempre em mudar.
