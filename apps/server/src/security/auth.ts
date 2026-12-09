import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, saltB64, keyB64] = stored.split('$');
  if (alg !== 'scrypt' || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, 'base64');
  const key = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length);
  return timingSafeEqual(key, expected);
}

export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Tokens nunca são guardados em claro no banco. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Hash de IP com sal do servidor, para auditoria sem guardar IP em claro. */
export function hashIp(ip: string, salt: string): string {
  return createHash('sha256').update(salt + '|' + ip).digest('hex').slice(0, 24);
}

export const USERNAME_RE = /^[\p{L}\p{N}_]{3,16}$/u;
