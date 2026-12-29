// Regras do boot da sessão, sem dependência de React Native (testáveis no Node).
export const BOOT_TIMEOUT_MS = 8000;

// Falha de rede/timeout (sem status) ou servidor temporariamente fora: não diz nada sobre a validade da sessão.
export function isServerUnreachable(e: unknown): boolean {
  const status = (e as { status?: unknown } | null)?.status;
  if (typeof status !== 'number') return true;
  return status === 408 || status === 429 || status >= 500;
}

export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Tempo esgotado')), ms);
    p.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}
