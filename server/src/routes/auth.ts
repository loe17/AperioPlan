import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { AppContext } from '../context';
import { z, parse } from '../lib/validate';
import { createSession, setSessionCookie, SESSION_COOKIE, type AuthUser } from '../lib/auth';
import { hashPassword, verifyPassword, sha256, randomToken } from '../lib/crypto';
import { verifyTotp } from '../lib/totp';
import { openSecret } from '../services/secrets';
import { badRequest, unauthorized } from '../lib/errors';
import { ldapAuthenticate } from '../lib/ldap';
import { finishOidcCallback, startOidcLogin } from '../services/oidc';
import { audit } from '../services/audit';

export const PASSWORD_RULES = 'Mindestens 8 Zeichen, nicht "admin"';
export function checkPasswordStrength(pw: string, username: string) {
  if (pw.length < 8) throw badRequest('Das Passwort muss mindestens 8 Zeichen lang sein');
  if (pw.toLowerCase() === 'admin' || pw.toLowerCase() === username.toLowerCase()) throw badRequest('Dieses Passwort ist zu unsicher');
}

export default async function authRoutes(app: FastifyInstance, ctx: AppContext) {
  const { sql } = ctx;

  app.post('/auth/login', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    const body = parse(z.object({ username: z.string().min(1), password: z.string().min(1) }), req.body);
    const username = body.username.trim();
    const [local] = await sql<{ id: string; password_hash: string | null; auth_source: string; active: boolean }[]>`
      select id, password_hash, auth_source, active from users where lower(username) = lower(${username}) and deleted_at is null`;

    let userId: string | null = null;
    if (local && local.active && local.auth_source === 'local' && (await verifyPassword(body.password, local.password_hash))) {
      userId = local.id;
    } else if (!local || local.auth_source === 'ldap') {
      // Firmen-Login über Active Directory / LDAP
      const ldapSettings = await ctx.settings.get('ldap');
      const ldapUser = await ldapAuthenticate(ldapSettings, username, body.password).catch((e) => {
        req.log.warn(e, 'LDAP-Anmeldung fehlgeschlagen');
        return null;
      });
      if (ldapUser) {
        const role = ldapSettings.adminGroupDn && ldapUser.groups.includes(ldapSettings.adminGroupDn) ? 'admin'
          : ldapSettings.teamleadGroupDn && ldapUser.groups.includes(ldapSettings.teamleadGroupDn) ? 'teamlead' : null;
        if (local) {
          if (!local.active) throw unauthorized('Konto ist deaktiviert');
          await sql`update users set display_name = ${ldapUser.displayName}, email = ${ldapUser.email},
            role = coalesce(${role}, role), updated_at = now() where id = ${local.id}`;
          userId = local.id;
        } else {
          const [created] = await sql<{ id: string }[]>`insert into users (username, display_name, email, auth_source, role)
            values (${username}, ${ldapUser.displayName}, ${ldapUser.email}, 'ldap', ${role ?? 'member'}) returning id`;
          userId = created!.id;
        }
      }
    }
    if (!userId) throw unauthorized('Benutzername oder Passwort falsch');

    // Zwei-Faktor-Anmeldung: erst nach dem Code aus der Authenticator-App gibt es eine Sitzung
    const [tf] = await sql<{ totp_enabled: boolean }[]>`select totp_enabled from users where id = ${userId}`;
    if (tf?.totp_enabled) {
      const ticket = randomToken(24);
      await sql`delete from login_tickets where expires_at < now()`;
      await sql`insert into login_tickets (id, user_id, expires_at) values (${sha256(ticket)}, ${userId}, now() + interval '5 minutes')`;
      return { ok: false, twoFactor: true, ticket };
    }
    return finishLogin(userId, req, reply);
  });

  async function finishLogin(userId: string, req: FastifyRequest, reply: FastifyReply) {
    const token = await createSession(sql, userId, req);
    setSessionCookie(reply, token);
    const [u] = await sql<AuthUser[]>`select id, username, display_name as "displayName", role from users where id = ${userId}`;
    await audit(sql, u!, { action: 'auth.login', entityType: 'user', entityId: userId, summary: 'Anmeldung' });
    return { ok: true };
  }

  /** Zweiter Schritt: 6-stelliger Code aus der Authenticator-App */
  app.post('/auth/login/2fa', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    const b = parse(z.object({ ticket: z.string().min(10), code: z.string().min(6).max(8) }), req.body);
    const [t] = await sql<{ user_id: string; attempts: number }[]>`select user_id, attempts from login_tickets where id = ${sha256(b.ticket)} and expires_at > now()`;
    if (!t) throw unauthorized('Anmeldung abgelaufen – bitte erneut anmelden');
    if (t.attempts >= 5) { await sql`delete from login_tickets where id = ${sha256(b.ticket)}`; throw unauthorized('Zu viele falsche Codes – bitte erneut anmelden'); }
    const [u] = await sql<{ totp_secret: string | null }[]>`select totp_secret from users where id = ${t.user_id}`;
    const secret = await openSecret(ctx, u?.totp_secret);
    if (!secret || !verifyTotp(secret, b.code)) {
      await sql`update login_tickets set attempts = attempts + 1 where id = ${sha256(b.ticket)}`;
      throw unauthorized('Der Code stimmt nicht. Bitte den aktuellen Code aus der App eingeben.');
    }
    await sql`delete from login_tickets where id = ${sha256(b.ticket)}`;
    return finishLogin(t.user_id, req, reply);
  });

  app.post('/auth/logout', async (req, reply) => {
    const token = req.cookies[SESSION_COOKIE];
    if (token) await sql`delete from sessions where id = ${sha256(token)}`;
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });

  app.get('/auth/me', async (req) => {
    if (!req.user) throw unauthorized();
    const teams = await sql`select t.id, t.name, t.icon, tm.is_lead as "isLead" from team_members tm
      join teams t on t.id = tm.team_id where tm.user_id = ${req.user.id} order by t.sort, t.name`;
    // Lohnabrechnung: nur Lohnbuchhalter sehen das Werkzeug; Mitarbeiter mit Personalstammsatz ihre Lohnzettel
    const apps = (await ctx.settings.get('apps')).installed;
    const installed = apps.includes('payroll');
    const payrollManager = installed && req.user.tools.includes('payroll') && (req.user.role === 'admin' || (await ctx.settings.get('payroll')).managerIds.includes(req.user.id));
    const payslips = installed && (await sql`select 1 from pay_employees where user_id = ${req.user.id}`).length > 0;
    // Personal: Mitarbeiter sehen „Meine Unterlagen“, sobald etwas für sie freigegeben ist
    const myHr = apps.includes('hr') && req.user.role !== 'guest' && (await sql`select 1 from hr_documents where user_id = ${req.user.id} and visible_to_employee
      union all select 1 from hr_reviews where user_id = ${req.user.id} and shared union all select 1 from hr_user_skills where user_id = ${req.user.id} limit 1`).length > 0;
    return { ...req.user, teams, payrollManager, payslips, myHr };
  });

  /** Passwort ändern – beim Erstzugang (admin/admin) erzwungen */
  app.post('/auth/change-password', async (req) => {
    const u = req.user;
    if (!u) throw unauthorized();
    if (u.authSource === 'ldap') throw badRequest('Firmenkonten ändern ihr Passwort im Firmenverzeichnis');
    const body = parse(z.object({ currentPassword: z.string(), newPassword: z.string() }), req.body);
    const [row] = await sql<{ password_hash: string }[]>`select password_hash from users where id = ${u.id}`;
    if (!(await verifyPassword(body.currentPassword, row?.password_hash ?? null))) throw badRequest('Aktuelles Passwort ist falsch');
    if (body.newPassword === body.currentPassword) throw badRequest('Das neue Passwort muss sich vom alten unterscheiden');
    checkPasswordStrength(body.newPassword, u.username);
    await sql`update users set password_hash = ${await hashPassword(body.newPassword)}, must_change_password = false,
      updated_at = now() where id = ${u.id}`;
    // andere Sitzungen beenden
    const current = req.cookies[SESSION_COOKIE];
    await sql`delete from sessions where user_id = ${u.id} and id <> ${current ? sha256(current) : ''}`;
    await audit(sql, u, { action: 'auth.password_change', entityType: 'user', entityId: u.id, summary: 'Passwort geändert' });
    return { ok: true };
  });

  /** OpenID Connect (OIDC) Single Sign-On */
  const oidcRedirectUri = () => `${ctx.config.publicUrl.replace(/\/+$/, '')}/api/auth/oidc/callback`;

  app.get('/auth/oidc/start', async (_req, reply) => {
    const s = await ctx.settings.get('oidc');
    const url = await startOidcLogin(s, oidcRedirectUri(), ctx.config.allowPrivateOutbound);
    return reply.redirect(url);
  });

  app.get('/auth/oidc/callback', async (req, reply) => {
    const q = req.query as { code?: string; state?: string; error?: string; error_description?: string };
    const fail = (msg: string) => reply.redirect(`/?oidc_error=${encodeURIComponent(msg)}`);
    if (q.error) return fail(q.error_description || q.error);
    if (!q.code || !q.state) return fail('OIDC-Antwort unvollständig');
    try {
      const s = await ctx.settings.get('oidc');
      const id = await finishOidcCallback(s, oidcRedirectUri(), q.code, q.state, ctx.config.allowPrivateOutbound);
      const role = s.adminGroup && id.groups.includes(s.adminGroup) ? 'admin'
        : s.teamleadGroup && id.groups.includes(s.teamleadGroup) ? 'teamlead' : null;
      let [user] = await sql<{ id: string; active: boolean }[]>`
        select id, active from users where oidc_sub = ${id.sub} and deleted_at is null`;
      if (!user && id.email) {
        [user] = await sql<{ id: string; active: boolean }[]>`
          select id, active from users where lower(email) = lower(${id.email}) and deleted_at is null limit 1`;
      }
      if (!user) {
        [user] = await sql<{ id: string; active: boolean }[]>`
          select id, active from users where lower(username) = lower(${id.username}) and deleted_at is null limit 1`;
      }
      let userId: string;
      if (user) {
        if (!user.active) return fail('Benutzerkonto ist deaktiviert');
        await sql`update users set oidc_sub = coalesce(oidc_sub, ${id.sub}),
          display_name = coalesce(nullif(${id.displayName}, ''), display_name),
          email = coalesce(${id.email}, email),
          role = coalesce(${role}, role), updated_at = now() where id = ${user.id}`;
        userId = user.id;
      } else {
        if (!s.autoCreate) return fail('Für diesen Benutzer existiert noch kein Konto in AperioPlan');
        const [created] = await sql<{ id: string }[]>`
          insert into users (username, display_name, email, auth_source, oidc_sub, role)
          values (${id.username}, ${id.displayName}, ${id.email}, 'ldap', ${id.sub}, ${role ?? 'member'})
          returning id`;
        userId = created!.id;
      }
      const token = await createSession(sql, userId, req);
      setSessionCookie(reply, token);
      const [u] = await sql<AuthUser[]>`select id, username, display_name as "displayName", role from users where id = ${userId}`;
      await audit(sql, u!, { action: 'auth.login', entityType: 'user', entityId: userId, summary: 'Anmeldung (OIDC SSO)' });
      return reply.redirect('/');
    } catch (e) {
      req.log.warn(e, 'OIDC-Anmeldung fehlgeschlagen');
      return fail((e as Error).message || 'OIDC-Anmeldung fehlgeschlagen');
    }
  });
}
