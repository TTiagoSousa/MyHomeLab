/**
 * Junta pedidos iguais em curso: enquanto um login (por chave) não acaba, os outros
 * esperam pelo mesmo resultado em vez de fazerem outro. Vários pedidos ao mesmo tempo
 * gastavam usos do client secret e faziam logins à toa.
 */
export function singleFlight<T>() {
  const pending = new Map<string, Promise<T>>();
  return (key: string, run: () => Promise<T>): Promise<T> => {
    const running = pending.get(key);
    if (running) return running;
    const started = run().finally(() => pending.delete(key));
    pending.set(key, started);
    return started;
  };
}
