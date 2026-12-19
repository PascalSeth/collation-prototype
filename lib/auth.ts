import { SignJWT, jwtVerify } from 'jose';

const SECRET_KEY = new TextEncoder().encode(
  process.env.JWT_SECRET ||
  process.env.AUTH_SECRET ||
  process.env.NEXTAUTH_SECRET ||
  'ndc-ghana-collation-prototype-secret-key-2026-safe-default'
);

/**
 * Hashes a password or PIN securely using the native Web Crypto SHA-256 algorithm.
 * This runs natively in all environments (Node.js, Next.js Edge, and browsers).
 */
export async function hashPassword(password: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(password);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Fingerprint of a user's current credentials. Stored in the session token so that
 * any password/PIN change invalidates all previously issued sessions.
 */
export async function credentialFingerprint(user: {
  passwordHash?: string | null;
  plainPassword?: string | null;
  pinHash?: string | null;
}): Promise<string> {
  const raw = `${SECRET_KEY.length}|${user.passwordHash ?? ''}|${user.plainPassword ?? ''}|${user.pinHash ?? ''}`;
  const data = new TextEncoder().encode(raw + (process.env.JWT_SECRET || process.env.AUTH_SECRET || ''));
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

/**
 * Encrypts and signs user session payload into a JWT.
 */
export async function signToken(payload: { userId: string; role: string; email: string; cv?: string }) {
  return await new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('24h')
    .sign(SECRET_KEY);
}

/**
 * Decrypts and verifies a JWT token. Returns payload or null if invalid.
 */
export async function verifyToken(token: string) {
  try {
    const { payload } = await jwtVerify(token, SECRET_KEY);
    return payload;
  } catch {
    return null;
  }
}
