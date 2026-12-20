import type { NextFunction, Request, Response } from 'express';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveFirebaseProjectId(): string | undefined {
  if (process.env.FIREBASE_PROJECT_ID?.trim()) {
    return process.env.FIREBASE_PROJECT_ID.trim();
  }
  try {
    const cfgPath = path.resolve(__dirname, '..', 'firebase-applet-config.json');
    const raw = fs.readFileSync(cfgPath, 'utf-8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    return parsed.projectId?.trim() || undefined;
  } catch {
    return undefined;
  }
}

let adminAuthInitialized = false;

function getAdminAuth() {
  if (!adminAuthInitialized) {
    if (getApps().length === 0) {
      const projectId = resolveFirebaseProjectId();
      initializeApp(projectId ? { projectId } : undefined);
    }
    adminAuthInitialized = true;
  }
  return getAuth();
}

export interface AuthenticatedRequest extends Request {
  authUid?: string;
  isDemoCaller?: boolean;
}

// In-memory sliding-window rate limiter (bounded cleanup to avoid memory leak)
const RATE_BUCKETS = new Map<string, number[]>();
const AUTH_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const AUTH_MAX_REQUESTS = 30;
const DEMO_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const DEMO_MAX_REQUESTS = 8;

function checkRateLimit(bucketKey: string, maxRequests: number, windowMs: number): {
  allowed: boolean;
  retryAfterSec: number;
} {
  const now = Date.now();
  const cutoff = now - windowMs;
  const existing = (RATE_BUCKETS.get(bucketKey) ?? []).filter((ts) => ts > cutoff);

  if (existing.length >= maxRequests) {
    const oldest = existing[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    RATE_BUCKETS.set(bucketKey, existing);
    return { allowed: false, retryAfterSec };
  }

  existing.push(now);
  RATE_BUCKETS.set(bucketKey, existing);

  // Periodic map compaction if keys grow large
  if (RATE_BUCKETS.size > 500) {
    for (const [k, list] of RATE_BUCKETS.entries()) {
      const fresh = list.filter((ts) => ts > cutoff);
      if (fresh.length === 0) RATE_BUCKETS.delete(k);
      else RATE_BUCKETS.set(k, fresh);
    }
  }

  return { allowed: true, retryAfterSec: 0 };
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
}

export async function verifyAiAccessMiddleware(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  const authHeader = req.headers.authorization;
  const clientIp = getClientIp(req);

  if (authHeader && authHeader.startsWith('Bearer ')) {
    const idToken = authHeader.slice(7).trim();
    if (!idToken || idToken.length > 4096) {
      res.status(401).json({
        error: 'Token de autenticação inválido. Faça login novamente com sua conta Google.',
      });
      return;
    }

    try {
      const decoded = await getAdminAuth().verifyIdToken(idToken);
      if (!decoded.uid) {
        res.status(401).json({ error: 'Sessão Google inválida.' });
        return;
      }
      req.authUid = decoded.uid;
      req.isDemoCaller = false;

      const limit = checkRateLimit(`uid:${decoded.uid}`, AUTH_MAX_REQUESTS, AUTH_WINDOW_MS);
      if (!limit.allowed) {
        res.setHeader('Retry-After', String(limit.retryAfterSec));
        res.status(429).json({
          error: `Limite temporário de segurança atingido para proteger sua cota gratuita. Aguarde ${limit.retryAfterSec}s e tente novamente.`,
        });
        return;
      }
      next();
      return;
    } catch {
      res.status(401).json({
        error: 'Sessão expirada ou token inválido. Reconecte sua conta Google para usar a IA.',
      });
      return;
    }
  }

  // Allow strictly throttled preview usage ONLY when client explicitly declares Demo mode
  const appMode = String(req.headers['x-app-mode'] || '').toLowerCase();
  if (appMode === 'demo') {
    const limit = checkRateLimit(`demo:${clientIp}`, DEMO_MAX_REQUESTS, DEMO_WINDOW_MS);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      res.status(429).json({
        error: `Limite de demonstração atingido (${DEMO_MAX_REQUESTS} chamadas a cada 15 min). Entre com sua conta Google para uso completo.`,
      });
      return;
    }
    req.isDemoCaller = true;
    next();
    return;
  }

  res.status(401).json({
    error: 'Entre com sua conta Google (ou ative o Modo Demo) para utilizar os recursos de IA.',
  });
}

export function sanitizeString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function sanitizeStringArray(val: unknown, maxItems: number, maxItemLen: number): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .slice(0, maxItems)
    .map((item) => sanitizeString(String(item ?? ''), maxItemLen))
    .filter(Boolean);
}

export interface SanitizedHighlightInput {
  quote: string;
  tag: string;
  note?: string;
  pageRef?: string;
}

export function sanitizeHighlights(val: unknown): SanitizedHighlightInput[] {
  if (!Array.isArray(val)) return [];
  const result: SanitizedHighlightInput[] = [];
  for (const item of val.slice(0, 20)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const quote = sanitizeString(obj.quote, 900);
    if (!quote) continue;
    result.push({
      quote,
      tag: sanitizeString(obj.tag, 32) || 'regra_chave',
      note: sanitizeString(obj.note, 300) || undefined,
      pageRef: sanitizeString(obj.pageRef, 40) || undefined,
    });
  }
  return result;
}

export function sanitizeBase64Pdf(val: unknown): string | null {
  if (typeof val !== 'string' || !val.trim()) return null;
  const trimmed = val.trim();
  // Cap at ~10MB base64 (~7.5MB binary PDF slice)
  if (trimmed.length > 10_500_000) return null;
  if (!/^[A-Za-z0-9+/=]+$/.test(trimmed)) return null;
  return trimmed;
}
