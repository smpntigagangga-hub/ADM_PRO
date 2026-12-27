import crypto from 'node:crypto';

const SCRYPT_KEYLEN = 64;
const TOKEN_BYTES = 32;
const SESSION_TTL_MS = 1000 * 60 * 60 * 24; // 24 jam

export interface SessionRecord {
  readonly tokenHash: string;
  readonly userId: string;
  readonly expiresAt: number;
}

const activeSessions = new Map<string, SessionRecord>();

/**
 * Menghasilkan hash password menggunakan scrypt + salt acak 16 byte.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Memverifikasi password dengan perbandingan konstan (timing-safe).
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const salt = parts[0];
  const expectedHex = parts[1];
  if (!salt || !expectedHex) return false;

  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

/**
 * Membandingkan string rahasia (misalnya dari env) secara timing-safe.
 */
export function safeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function createSession(userId: string): string {
  const rawToken = crypto.randomBytes(TOKEN_BYTES).toString('hex');
  const tokenHash = hashToken(rawToken);
  activeSessions.set(tokenHash, {
    tokenHash,
    userId,
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  return rawToken;
}

export function getSessionUserId(rawToken: string | undefined): string | null {
  if (!rawToken || rawToken.length < 32) return null;
  const tokenHash = hashToken(rawToken);
  const session = activeSessions.get(tokenHash);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    activeSessions.delete(tokenHash);
    return null;
  }
  return session.userId;
}

export function revokeSession(rawToken: string | undefined): void {
  if (!rawToken) return;
  const tokenHash = hashToken(rawToken);
  activeSessions.delete(tokenHash);
}

export function revokeAllUserSessions(userId: string): void {
  for (const [tokenHash, session] of activeSessions.entries()) {
    if (session.userId === userId) {
      activeSessions.delete(tokenHash);
    }
  }
}

export function extractBearerToken(authorizationHeader: string | undefined): string | undefined {
  if (!authorizationHeader) return undefined;
  if (!authorizationHeader.startsWith('Bearer ')) return undefined;
  const token = authorizationHeader.slice('Bearer '.length).trim();
  return token.length > 0 ? token : undefined;
}
