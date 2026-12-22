import type { FastifyReply, FastifyRequest } from 'fastify';
import { TOOLS, type Role, type Tool } from '@aperio/shared';
import type { Sql } from '../db';
import { config } from '../config';
import { randomToken, sha256 } from './crypto';
import { forbidden, unauthorized } from './errors';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  role: Role;
  mustChangePassword: boolean;
  locale: string;
  theme: string;
  authSource: 'local' | 'ldap';
  /** freigeschaltete Werkzeuge (Administratoren: alle) */
  tools: Tool[];
  departmentId: string | null;
  phone: string;
  mobile: string;
  /** Berufsbezeichnung (vom Administrator beim Anlegen hinterlegt) */
  jobTitle: string;
  avatarVersion: number;
  hasAvatar: boolean;
  totpEnabled: boolean;
  onboarded: boolean;
  statusMode: string;
  showLastSeen: boolean;
  /** Gast über Freigabelink: auf diese Projekte beschränkt */
  guestScope?: { projectId: string; areas: string[] };
  /** Falls per eingeschränktem API-Schlüssel authentifiziert (leer = Vollzugriff) */
  tokenScopes?: string[];
}

export const API_TOKEN_SCOPES = ['cad', 'pcb', 'remote-helper', 'read'] as const;
export type ApiTokenScope = (typeof API_TOKEN_SCOPES)[number];

/** Prüft, ob ein eingeschränkter API-Schlüssel (scopes nicht leer) auf Methode & API-Pfad zugreifen darf. */
export function isTokenScopeAllowed(scopes: string[] | undefined, method: string, apiPath: string): boolean {
  if (!scopes || scopes.length === 0) return true;
  const m = method.toUpperCase();
  if (apiPath === '/auth/me' || apiPath === '/settings/public' || apiPath === '/health') return m === 'GET';
  for (const s of scopes) {
    if (s === 'read') {
      if ((m === 'GET' || m === 'HEAD') && !apiPath.startsWith('/settings') && !apiPath.startsWith('/backups') && !apiPath.startsWith('/me/tokens')) {
        return true;
      }
    }
    if (s === 'cad') {
      if (apiPath === '/cad' || apiPath.startsWith('/cad/') || apiPath === '/view3d' || apiPath.startsWith('/view3d/')) return true;
      if (m === 'GET' && (apiPath === '/projects' || /^\/projects\/[^/]+(\/files.*)?$/.test(apiPath))) return true;
    }
    if (s === 'pcb') {
      if (apiPath === '/pcb' || apiPath.startsWith('/pcb/')) return true;
      if (m === 'GET' && (apiPath === '/projects' || /^\/projects\/[^/]+(\/files.*)?$/.test(apiPath))) return true;
    }
    if (s === 'remote-helper') {
      if (apiPath === '/ws' || apiPath.startsWith('/remote/')) return true;
    }
  }
  return false;
}

export const SESSION_COOKIE = 'aperio_session';

export async function createSession(sql: Sql, userId: string, req: FastifyRequest): Promise<string> {
  const token = randomToken();
  const expires = new Date(Date.now() + config.sessionDays * 86400_000);
  await sql`insert into sessions (id, user_id, expires_at, user_agent, ip)
    values (${sha256(token)}, ${userId}, ${expires}, ${req.headers['user-agent'] ?? null}, ${req.ip})`;
  await sql`update users set last_login_at = now() where id = ${userId}`;
  return token;
}

/**
 * Das Sitzungs-Cookie wird nur dann als „nur über HTTPS“ markiert, wenn die Anfrage auch wirklich
 * verschlüsselt ankam (direkt oder über Caddy, X-Forwarded-Proto). Sonst würde der Browser das Cookie
 * bei einem Aufruf über http://IP stillschweigend verwerfen – die Anmeldung schiene „nichts zu tun“.
 */
export function setSessionCookie(reply: FastifyReply, token: string) {
  const https = reply.request.protocol === 'https';
  reply.setCookie(SESSION_COOKIE, token, {
    path: '/', httpOnly: true, sameSite: 'lax', secure: https, maxAge: config.sessionDays * 86400,
  });
}

const ALL_TOOLS = [...TOOLS];
export const userSelect = (sql: Sql) => sql`
  id, username, display_name as "displayName", email, role, must_change_password as "mustChangePassword",
  locale, theme, auth_source as "authSource", department_id as "departmentId", phone, mobile, job_title as "jobTitle", avatar_version as "avatarVersion", avatar_path is not null as "hasAvatar",
  totp_enabled as "totpEnabled", onboarded_at is not null as "onboarded", status_mode as "statusMode", show_last_seen as "showLastSeen",
  case when role = 'admin' then ${ALL_TOOLS}::text[]
       else coalesce(tools, (select default_tools from teams where id = users.department_id), ${ALL_TOOLS}::text[]) end as tools`;

/** Darf der Benutzer dieses Werkzeug verwenden? */
export const hasTool = (u: AuthUser, tool: Tool) => u.tools.includes(tool);
export function requireTool(req: FastifyRequest, tool: Tool): AuthUser {
  const u = requireUser(req);
  if (!hasTool(u, tool)) throw forbidden('Dieses Werkzeug ist für Sie nicht freigeschaltet');
  return u;
}

/** Ermittelt den Benutzer aus Sitzungs-Cookie oder API-Token (Authorization: Bearer ...). */
/** Benutzer für Hintergrundaufgaben laden (z. B. Vertragsrechnungen im Namen des Verantwortlichen) */
export async function loadUser(sql: Sql, id: string): Promise<AuthUser | null> {
  const [u] = await sql<AuthUser[]>`select ${userSelect(sql)} from users where active and deleted_at is null and id = ${id}`;
  return u ?? null;
}

export async function resolveUser(sql: Sql, req: FastifyRequest): Promise<AuthUser | null> {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    const hash = sha256(header.slice(7));
    const [tok] = await sql<{ user_id: string; scopes: string[] | null }[]>`
      select user_id, scopes from api_tokens
      where token_hash = ${hash} and (expires_at is null or expires_at > now())`;
    if (!tok) return null;
    const [u] = await sql<AuthUser[]>`select ${userSelect(sql)} from users
      where active and deleted_at is null and id = ${tok.user_id}`;
    if (u) {
      await sql`update api_tokens set last_used_at = now() where token_hash = ${hash}`;
      if (tok.scopes?.length) u.tokenScopes = tok.scopes;
      return u;
    }
    return null;
  }
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) return null;
  const [u] = await sql<AuthUser[]>`select ${userSelect(sql)} from users
    where active and deleted_at is null and id = (select user_id from sessions where id = ${sha256(token)} and expires_at > now())`;
  return u ?? null;
}

export function requireUser(req: FastifyRequest): AuthUser {
  const u = req.user;
  if (!u) throw unauthorized();
  if (u.mustChangePassword) throw forbidden('Bitte zuerst das Passwort ändern');
  return u;
}

const RANK: Record<Role, number> = { guest: 0, member: 1, teamlead: 2, admin: 3 };
export function requireRole(req: FastifyRequest, role: Role): AuthUser {
  const u = requireUser(req);
  if (RANK[u.role] < RANK[role]) throw forbidden();
  return u;
}
export const hasRole = (u: AuthUser, role: Role) => RANK[u.role] >= RANK[role];

declare module 'fastify' {
  interface FastifyRequest {
    user: AuthUser | null;
  }
}
