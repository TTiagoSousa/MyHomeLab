/**
 * As ferramentas do Jarvis devolvem texto ao modelo e apanham os próprios erros com
 * a forma fixa "Não deu: <erro>" (o `failure` de cada conjunto de ferramentas). É esse
 * o sinal de falha de um cartão de ferramenta, além de um erro lançado; outras frases
 * ("Não há nada a apagar") são respostas normais.
 */
export function toolRunFailed(result: string): boolean {
  return result.startsWith('Não deu: ');
}
