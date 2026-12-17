/**
 * IP do cliente atrás de proxies confiáveis. O cliente pode escrever o que quiser no INÍCIO do
 * X-Forwarded-For; só as últimas `hops` entradas foram acrescentadas por proxies nossos.
 * Por isso lemos da direita: com 1 proxy, vale a última entrada.
 */
export function ipFrom(xff: string | string[] | undefined, remote: string | undefined, hops: number): string {
  if (hops > 0) {
    const list = (Array.isArray(xff) ? xff.join(',') : xff ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    const ip = list[list.length - hops];
    if (ip && ip.length <= 64) return ip;
  }
  return remote ?? 'unknown';
}
