// "Lembra-te que…", "não te esqueças", "esquece isso", "remember", "olvida": a memória
// trata logo do pedido, sem esperar que a conversa pare.
const EXPLICIT =
  /\b(lembra[- ]te|lembre[- ]se|n[ãa]o te esque[çc]as|memoriza|guarda (isto|isso|que)|esquece|esque[çc]a|remember|don'?t forget|forget (that|this|it)|recuerda|no olvides|olvida)\b/i;

/** Se ele pediu à memória para lembrar ou esquecer alguma coisa nesta mensagem. */
export const asksToRemember = (message: string) => EXPLICIT.test(message);
