import crypto from 'crypto';

let resolvedSessionSecret = process.env.SESSION_SECRET?.trim() || '';

export function getSessionSecret(): string {
  if (!resolvedSessionSecret) {
    resolvedSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return resolvedSessionSecret;
}

export function hydrateSessionSecret(secret: string): void {
  if (!process.env.SESSION_SECRET?.trim() && secret) {
    resolvedSessionSecret = secret;
  }
}

export function getDatabaseUrl(): string | undefined {
  const url = process.env.DATABASE_URL?.trim();
  return url ? url : undefined;
}

export function getDatabaseSslConfig(): boolean | { rejectUnauthorized: boolean } {
  const explicit = process.env.DATABASE_SSL?.trim().toLowerCase();
  if (explicit === 'false' || explicit === '0') {
    return false;
  }
  if (explicit === 'true' || explicit === '1') {
    return { rejectUnauthorized: false };
  }
  const url = getDatabaseUrl() || '';
  if (!url) return false;
  const isLocal =
    url.includes('localhost') || url.includes('127.0.0.1') || url.includes('sslmode=disable');
  return isLocal ? false : { rejectUnauthorized: false };
}

export function getAllowedCorsOrigins(): string[] {
  const raw = [
    process.env.FRONTEND_URL || '',
    process.env.CORS_ORIGIN || '',
    process.env.APP_URL || '',
  ]
    .join(',')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (process.env.NODE_ENV !== 'production') {
    raw.push('http://localhost:3000', 'http://localhost:5173', 'http://127.0.0.1:3000');
  }

  return Array.from(new Set(raw));
}
