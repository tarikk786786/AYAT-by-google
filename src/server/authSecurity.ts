/**
 * AYAT Owner Authentication, Session Management & Request Security
 *
 * - Supports server-side owner passcode via `process.env.AYAT_OWNER_PASSCODE` (takes precedence)
 *   or one-time scrypt-hashed claim stored in Python SQLite `owner_auth` table.
 * - Issues server-verified Bearer tokens held strictly in client memory (never localStorage).
 * - Keeps preview usable before a passcode is configured or claimed; once configured/claimed,
 *   sensitive mutations require a valid owner Bearer token.
 */

import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { PersistentPythonRuntime } from './pythonRuntime.ts';

interface OwnerSession {
  token: string;
  createdAt: number;
  expiresAt: number;
  ip: string;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const activeSessions = new Map<string, OwnerSession>();

export function hashPasscodeScrypt(passcode: string, saltHex?: string): { hash: string; salt: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPasscodeScrypt(passcode: string, expectedHashHex: string, saltHex: string): boolean {
  try {
    const derived = crypto.scryptSync(passcode, saltHex, 64);
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function createOwnerSession(ip: string): OwnerSession {
  const token = `ayat_sess_${crypto.randomBytes(32).toString('base64url')}`;
  const now = Date.now();
  const sess: OwnerSession = { token, createdAt: now, expiresAt: now + SESSION_TTL_MS, ip };
  activeSessions.set(token, sess);
  // Prune expired sessions lazily
  for (const [k, v] of activeSessions.entries()) {
    if (v.expiresAt < now) activeSessions.delete(k);
  }
  return sess;
}

export function revokeOwnerSession(token: string): boolean {
  return activeSessions.delete(token);
}

export function extractBearerToken(req: Request): string | null {
  const auth = req.header('authorization') || '';
  if (!auth.toLowerCase().startsWith('bearer ')) return null;
  const tok = auth.slice(7).trim();
  return tok || null;
}

export function isValidOwnerSession(token: string | null): boolean {
  if (!token) return false;
  const sess = activeSessions.get(token);
  if (!sess) return false;
  if (Date.now() > sess.expiresAt) {
    activeSessions.delete(token);
    return false;
  }
  return true;
}

export async function getAuthState(pythonRuntime: PersistentPythonRuntime): Promise<{
  envPasscodeConfigured: boolean;
  claimedInDb: boolean;
  protectionActive: boolean;
}> {
  const envPasscodeConfigured = Boolean(process.env.AYAT_OWNER_PASSCODE?.trim());
  let claimedInDb = false;
  try {
    const res = await pythonRuntime.request<{ ok: boolean; claimed?: boolean }>('auth.get_hash', {}, { timeoutMs: 4000 });
    claimedInDb = Boolean(res.ok && res.claimed);
  } catch {
    claimedInDb = false;
  }
  return {
    envPasscodeConfigured,
    claimedInDb,
    protectionActive: envPasscodeConfigured || claimedInDb,
  };
}

export async function verifyOwnerPasscode(
  pythonRuntime: PersistentPythonRuntime,
  candidate: string,
): Promise<boolean> {
  const envPass = process.env.AYAT_OWNER_PASSCODE?.trim();
  if (envPass) {
    const a = Buffer.from(candidate, 'utf8');
    const b = Buffer.from(envPass, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  const stored = await pythonRuntime.request<{
    ok: boolean;
    claimed?: boolean;
    passwordHash?: string;
    salt?: string;
  }>('auth.get_hash', {}, { timeoutMs: 4000 });

  if (!stored.ok || !stored.claimed || !stored.passwordHash || !stored.salt) {
    return false;
  }
  return verifyPasscodeScrypt(candidate, stored.passwordHash, stored.salt);
}

/**
 * Enforces owner authentication on sensitive mutations whenever an owner passcode
 * has been configured in `AYAT_OWNER_PASSCODE` or claimed in SQLite `owner_auth`.
 */
export function requireOwnerAuthIfEnabled(pythonRuntime: PersistentPythonRuntime) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const state = await getAuthState(pythonRuntime);
    if (!state.protectionActive) {
      next();
      return;
    }
    const token = extractBearerToken(req);
    if (!isValidOwnerSession(token)) {
      res.status(401).json({
        ok: false,
        error: 'Owner authentication required. Sign in with your AYAT owner passcode.',
        authRequired: true,
      });
      return;
    }
    next();
  };
}

/** Basic Origin/Host validation on state-changing API routes to harden against cross-site request forgery. */
export function verifySameOriginMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    next();
    return;
  }
  const origin = req.header('origin');
  if (!origin) {
    next();
    return;
  }
  const expectedHost = (req.header('x-forwarded-host') || req.header('host') || '').toLowerCase();
  try {
    const originHost = new URL(origin).host.toLowerCase();
    if (expectedHost && originHost !== expectedHost) {
      res.status(403).json({ ok: false, error: 'Cross-origin mutation blocked by AYAT gateway security policy.' });
      return;
    }
  } catch {
    res.status(403).json({ ok: false, error: 'Malformed Origin header.' });
    return;
  }
  next();
}
