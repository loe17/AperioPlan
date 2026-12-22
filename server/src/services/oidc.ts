/**
 * OpenID Connect (OIDC) Single Sign-On mit PKCE (S256) und JWKS-Signaturprüfung (ohne Zusatzpakete).
 * Funktioniert mit Keycloak, Authentik, Microsoft Entra ID, Authelia, Okta u. a.
 */
import { createHash, createPublicKey, randomBytes, verify, type JsonWebKey } from 'node:crypto';
import type { OidcSettings } from './settings';
import { assertSafeUrl } from '../lib/ssrf';
import { badRequest, unauthorized } from '../lib/errors';

interface DiscoveryDoc {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  userinfo_endpoint?: string;
}

interface PendingState {
  verifier: string;
  nonce: string;
  createdAt: number;
}

const states = new Map<string, PendingState>();
const discoveryCache = new Map<string, { doc: DiscoveryDoc; at: number }>();
const jwksCache = new Map<string, { keys: (JsonWebKey & { kid?: string; use?: string; alg?: string })[]; at: number }>();

const b64url = (buf: Buffer) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

async function discover(issuerUrl: string, allowPrivate: boolean): Promise<DiscoveryDoc> {
  const base = issuerUrl.replace(/\/+$/, '');
  const hit = discoveryCache.get(base);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.doc;
  const url = `${base}/.well-known/openid-configuration`;
  await assertSafeUrl(url, { allowPrivate });
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw badRequest(`OIDC-Discovery fehlgeschlagen (${res.status})`);
  const doc = (await res.json()) as DiscoveryDoc;
  if (!doc.authorization_endpoint || !doc.token_endpoint || !doc.jwks_uri) {
    throw badRequest('OIDC-Provider liefert unvollständige Discovery-Metadaten');
  }
  discoveryCache.set(base, { doc, at: Date.now() });
  return doc;
}

async function fetchJwks(uri: string, allowPrivate: boolean) {
  const hit = jwksCache.get(uri);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.keys;
  await assertSafeUrl(uri, { allowPrivate });
  const res = await fetch(uri, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw unauthorized('OIDC-JWKS konnte nicht geladen werden');
  const json = (await res.json()) as { keys?: (JsonWebKey & { kid?: string; use?: string; alg?: string })[] };
  const keys = json.keys ?? [];
  jwksCache.set(uri, { keys, at: Date.now() });
  return keys;
}

export async function startOidcLogin(s: OidcSettings, redirectUri: string, allowPrivate: boolean): Promise<string> {
  if (!s.enabled || !s.issuerUrl || !s.clientId) throw badRequest('OIDC-Anmeldung ist nicht konfiguriert');
  const doc = await discover(s.issuerUrl, allowPrivate);
  const state = b64url(randomBytes(24));
  const verifier = b64url(randomBytes(32));
  const nonce = b64url(randomBytes(16));
  const challenge = b64url(createHash('sha256').update(verifier).digest());

  const now = Date.now();
  for (const [k, v] of states) if (now - v.createdAt > 10 * 60_000) states.delete(k);
  if (states.size >= 500) states.delete(states.keys().next().value!);
  states.set(state, { verifier, nonce, createdAt: now });

  const u = new URL(doc.authorization_endpoint);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('client_id', s.clientId);
  u.searchParams.set('redirect_uri', redirectUri);
  u.searchParams.set('scope', s.scopes || 'openid profile email');
  u.searchParams.set('state', state);
  u.searchParams.set('nonce', nonce);
  u.searchParams.set('code_challenge', challenge);
  u.searchParams.set('code_challenge_method', 'S256');
  return u.toString();
}

export interface OidcIdentity {
  sub: string;
  username: string;
  displayName: string;
  email: string | null;
  groups: string[];
}

function verifyJwtSignature(token: string, keys: (JsonWebKey & { kid?: string; use?: string; alg?: string })[]): Record<string, any> {
  const parts = token.split('.');
  if (parts.length !== 3) throw unauthorized('Ungültiges ID-Token');
  const header = JSON.parse(fromB64url(parts[0]!).toString('utf8')) as { alg?: string; kid?: string };
  const payload = JSON.parse(fromB64url(parts[1]!).toString('utf8')) as Record<string, any>;
  const sig = fromB64url(parts[2]!);
  const signingInput = Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8');

  const algMap: Record<string, { hash: string; dsa?: 'ieee-p1363'; padding?: number }> = {
    RS256: { hash: 'sha256' },
    RS384: { hash: 'sha384' },
    RS512: { hash: 'sha512' },
    ES256: { hash: 'sha256', dsa: 'ieee-p1363' },
    ES384: { hash: 'sha384', dsa: 'ieee-p1363' },
    ES512: { hash: 'sha512', dsa: 'ieee-p1363' },
  };
  const spec = header.alg ? algMap[header.alg] : undefined;
  if (!spec) throw unauthorized(`Nicht unterstützter OIDC-Signaturalgorithmus (${header.alg ?? 'unbekannt'})`);

  const candidates = keys.filter((k) => (!k.use || k.use === 'sig') && (!header.kid || !k.kid || k.kid === header.kid));
  for (const jwk of candidates) {
    try {
      const pub = createPublicKey({ key: jwk, format: 'jwk' });
      const ok = verify(spec.hash, signingInput, spec.dsa ? { key: pub, dsaEncoding: spec.dsa } : pub, sig);
      if (ok) return payload;
    } catch { /* nächsten Schlüssel versuchen */ }
  }
  throw unauthorized('Signatur des OIDC ID-Tokens konnte nicht verifiziert werden');
}

export async function finishOidcCallback(
  s: OidcSettings,
  redirectUri: string,
  code: string,
  state: string,
  allowPrivate: boolean,
): Promise<OidcIdentity> {
  if (!s.enabled || !s.issuerUrl || !s.clientId) throw badRequest('OIDC-Anmeldung ist nicht konfiguriert');
  const pending = states.get(state);
  states.delete(state);
  if (!pending || Date.now() - pending.createdAt > 10 * 60_000) {
    throw unauthorized('OIDC-Anmeldevorgang abgelaufen oder ungültig – bitte erneut versuchen');
  }
  const doc = await discover(s.issuerUrl, allowPrivate);
  await assertSafeUrl(doc.token_endpoint, { allowPrivate });
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    client_id: s.clientId,
    code_verifier: pending.verifier,
  });
  if (s.clientSecret) body.set('client_secret', s.clientSecret);
  const res = await fetch(doc.token_endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body,
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw unauthorized(`OIDC-Token-Austausch fehlgeschlagen (${res.status})`);
  const tok = (await res.json()) as { id_token?: string; access_token?: string };
  if (!tok.id_token) throw unauthorized('OIDC-Provider hat kein ID-Token geliefert');

  const keys = await fetchJwks(doc.jwks_uri, allowPrivate);
  const claims = verifyJwtSignature(tok.id_token, keys);
  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof claims.exp !== 'number' || claims.exp < nowSec - 60) throw unauthorized('OIDC ID-Token abgelaufen');
  if (claims.iss !== doc.issuer) throw unauthorized('OIDC Issuer stimmt nicht überein');
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(s.clientId)) throw unauthorized('OIDC Audience stimmt nicht überein');
  if (claims.nonce && claims.nonce !== pending.nonce) throw unauthorized('OIDC Nonce stimmt nicht überein');

  const sub = String(claims.sub ?? '').trim();
  if (!sub) throw unauthorized('OIDC-Antwort enthält kein Subject (sub)');
  const email = typeof claims.email === 'string' && claims.email.includes('@') ? claims.email.trim().toLowerCase() : null;
  const rawUser = String(claims.preferred_username ?? claims.upn ?? email?.split('@')[0] ?? sub).trim();
  const username = rawUser.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 60) || `oidc_${sub.slice(0, 12)}`;
  const displayName = String(claims.name ?? claims.given_name ?? username).trim().slice(0, 120);
  const rawGroups = claims.groups ?? claims.roles ?? [];
  const groups = Array.isArray(rawGroups) ? rawGroups.map(String) : [];

  return { sub, username, displayName, email, groups };
}
