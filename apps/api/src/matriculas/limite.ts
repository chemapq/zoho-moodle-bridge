/** Ejecuta `fn` sobre cada elemento con como mucho `n` a la vez. */
export async function conLimite<T>(elementos: T[], n: number, fn: (e: T) => Promise<void>): Promise<void> {
  let i = 0;
  const trabajador = async () => {
    while (i < elementos.length) await fn(elementos[i++]);
  };
  await Promise.all(Array.from({ length: Math.min(n, elementos.length) }, trabajador));
}
