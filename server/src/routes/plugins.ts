/**
 * Entwickler-Schnittstelle: Erweiterungen als Plugin-Ordner mit manifest.json.
 * Plugins laufen in einer isolierten Sandbox-Iframe (opaker Origin ohne direkten Cookie-/DOM-Zugriff)
 * und kommunizieren über das postMessage-SDK (/plugin-sdk.js) entsprechend den deklarierten permissions.
 */
import type { FastifyInstance } from 'fastify';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import fastifyStatic from '@fastify/static';
import type { AppContext } from '../context';
import { z, parse } from '../lib/validate';
import { requireRole, requireUser, resolveUser } from '../lib/auth';
import { audit } from '../services/audit';

export interface PluginManifest {
  id: string; name: string; version: string; description?: string; author?: string;
  /** für den App-Store */
  category?: string; features?: string[];
  /** freigegebene API-Bereiche für die postMessage-Bridge, z. B. ["projects:read", "tasks:read"] */
  permissions?: string[];
  projectTab?: { label: string; icon?: string; entry: string };
  page?: { label: string; icon?: string; entry: string };
}

export const pluginsDir = () => resolve(process.env.PLUGINS_DIR ?? './data/plugins');

export async function loadManifests(): Promise<PluginManifest[]> {
  const dir = pluginsDir();
  if (!existsSync(dir)) return [];
  const out: PluginManifest[] = [];
  for (const name of await readdir(dir)) {
    const p = join(dir, name, 'manifest.json');
    if (!existsSync(p)) continue;
    try {
      const m = JSON.parse(await readFile(p, 'utf8')) as PluginManifest;
      if (m.id === name) out.push(m);
    } catch { /* fehlerhaftes Manifest überspringen */ }
  }
  return out;
}

async function signPluginToken(ctx: AppContext, pluginId: string): Promise<string> {
  const { internalSecret } = await ctx.settings.get('security');
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const sig = createHmac('sha256', internalSecret).update(`${pluginId}:${exp}`).digest('base64url');
  return `${exp}.${sig}`;
}

async function verifyPluginToken(ctx: AppContext, pluginId: string, token: string): Promise<boolean> {
  const [expStr, sig] = token.split('.');
  const exp = Number(expStr);
  if (!sig || !Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const { internalSecret } = await ctx.settings.get('security');
  const expected = createHmac('sha256', internalSecret).update(`${pluginId}:${exp}`).digest('base64url');
  const a = Buffer.from(sig), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async function pluginRoutes(app: FastifyInstance, ctx: AppContext) {
  app.get('/plugins', async (req) => {
    const u = requireUser(req);
    const all = await loadManifests();
    const { enabled } = await ctx.settings.get('plugins');
    const visible = all.map((m) => ({ ...m, permissions: m.permissions ?? [], enabled: enabled.includes(m.id) }))
      .filter((m) => m.enabled || u.role === 'admin');
    return Promise.all(visible.map(async (m) => ({ ...m, assetToken: m.enabled ? await signPluginToken(ctx, m.id) : null })));
  });

  app.put('/plugins/:id', async (req) => {
    const u = requireRole(req, 'admin');
    const { id } = parse(z.object({ id: z.string() }), req.params);
    const { enabled } = parse(z.object({ enabled: z.boolean() }), req.body);
    const s = await ctx.settings.get('plugins');
    const next = enabled ? [...new Set([...s.enabled, id])] : s.enabled.filter((x) => x !== id);
    await ctx.settings.set('plugins', { enabled: next });
    await audit(ctx.sql, u, { action: 'plugin.toggle', entityType: 'plugin', entityId: id, summary: `Plugin ${id} ${enabled ? 'aktiviert' : 'deaktiviert'}` });
    return { ok: true };
  });
}

const PLUGIN_CSP = "sandbox allow-scripts allow-forms allow-downloads; default-src 'self' 'unsafe-inline' data: blob:";

/** Plugin-Dateien unter /plugins/<id>/… (Session) oder /plugins/t/<token>/<id>/… (signierter Asset-Token) ausliefern */
export async function registerPluginStatic(app: FastifyInstance, ctx: AppContext) {
  const dir = pluginsDir();
  if (!existsSync(dir)) await mkdir(dir, { recursive: true }).catch(() => {});
  if (!existsSync(dir)) return;
  app.get('/plugin-sdk.js', async (_req, reply) => reply.header('content-type', 'text/javascript; charset=utf-8').header('cache-control', 'no-cache').send(PLUGIN_SDK));

  const applyPluginHeaders = (reply: { header: (k: string, v: string) => unknown }) => {
    reply.header('content-security-policy', PLUGIN_CSP);
    reply.header('x-content-type-options', 'nosniff');
    reply.header('x-frame-options', 'SAMEORIGIN');
  };

  // Signierte Asset-Route für sandboxed Iframes (opaker Origin sendet keine Session-Cookies bei Subresources)
  await app.register(async (signedScope) => {
    await signedScope.register(fastifyStatic, { root: dir, serve: false });
    signedScope.get('/plugins/t/:token/:id/*', async (req, reply) => {
      const { token, id, '*': rest } = req.params as { token: string; id: string; '*': string };
      if (!id || id.includes('..') || id.includes('/') || !rest || rest.includes('..')) return reply.status(404).send('Plugin nicht aktiv');
      const { enabled } = await ctx.settings.get('plugins');
      if (!enabled.includes(id)) return reply.status(404).send('Plugin nicht aktiv');
      if (!(await verifyPluginToken(ctx, id, token))) return reply.status(401).send('Plugin-Zugriff abgelaufen');
      applyPluginHeaders(reply);
      return reply.sendFile(join(id, rest));
    });
  });

  // Authentifizierte Direktroute (Session-Cookie oder Bearer-Token)
  await app.register(async (scope) => {
    scope.addHook('onRequest', async (req, reply) => {
      const cleanPath = req.url.split('?')[0]!;
      const parts = cleanPath.split('/').filter(Boolean);
      const pluginId = parts[0] === 'plugins' && parts[1] ? decodeURIComponent(parts[1]) : undefined;
      if (!pluginId || pluginId === 't' || pluginId.includes('..') || pluginId.includes('/')) return reply.status(404).send('Plugin nicht aktiv');
      const { enabled } = await ctx.settings.get('plugins');
      if (!enabled.includes(pluginId)) return reply.status(404).send('Plugin nicht aktiv');
      const user = await resolveUser(ctx.sql, req);
      if (!user || user.mustChangePassword) return reply.status(401).send('Anmeldung erforderlich');
      applyPluginHeaders(reply);
    });
    await scope.register(fastifyStatic, { root: dir, prefix: '/plugins/', decorateReply: false });
  });
}

const PLUGIN_SDK = `/* AperioPlan Plugin-SDK – Sandbox-sicher über postMessage (<script src="/plugin-sdk.js"></script>) */
(function () {
  var params = new URLSearchParams(location.search);
  var parts = location.pathname.split('/').filter(Boolean);
  var plugin = parts[1] === 't' ? parts[3] : parts[1];
  var pending = {};
  var seq = 1;

  function applyTheme(theme) {
    if (!theme) return;
    document.documentElement.dataset.theme = theme.mode || 'light';
    var style = document.getElementById('aperio-plugin-theme');
    if (!style) { style = document.createElement('style'); style.id = 'aperio-plugin-theme'; document.head.appendChild(style); }
    var vars = Object.keys(theme.vars || {}).map(function (k) { return k + ':' + theme.vars[k] + ';'; }).join('');
    style.textContent = ':root{' + vars + '}body{font-family:system-ui,-apple-system,sans-serif;background:var(--bg,#fff);color:var(--text,#1a1d20);margin:16px;}';
  }

  window.addEventListener('message', function (ev) {
    var msg = ev.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'aperio:theme') { applyTheme(msg.theme); return; }
    if (msg.type === 'aperio:res' && msg.id && pending[msg.id]) {
      var p = pending[msg.id];
      delete pending[msg.id];
      if (msg.error) p.reject(new Error(msg.error)); else p.resolve(msg.data);
    }
  });

  if (window.parent && window.parent !== window) {
    window.parent.postMessage({ type: 'aperio:ready', plugin: plugin }, '*');
  }

  function api(method, path, body) {
    return new Promise(function (resolve, reject) {
      if (!window.parent || window.parent === window) { reject(new Error('Plugin läuft außerhalb von AperioPlan')); return; }
      var id = 'r' + (seq++);
      pending[id] = { resolve: resolve, reject: reject };
      window.parent.postMessage({ type: 'aperio:api', id: id, method: method, path: path, body: body }, '*');
      setTimeout(function () {
        if (pending[id]) { delete pending[id]; reject(new Error('Zeitüberschreitung bei API-Anfrage')); }
      }, 30000);
    });
  }

  function data(collection, scope) {
    var base = '/plugin-data/' + encodeURIComponent(plugin) + '/' + encodeURIComponent(collection);
    scope = scope || 'shared';
    return {
      list: function () { return api('GET', base + '?scope=' + encodeURIComponent(scope)); },
      get: function (id) { return api('GET', base + '/' + encodeURIComponent(id)); },
      add: function (d) { return api('POST', base, { scope: scope, data: d }); },
      put: function (id, d) { return api('PUT', base + '/' + encodeURIComponent(id), { data: d }); },
      remove: function (id) { return api('DELETE', base + '/' + encodeURIComponent(id)); },
    };
  }

  window.AperioPlan = {
    plugin: plugin,
    projectId: params.get('projectId'),
    projectNumber: params.get('projectNumber'),
    api: api,
    data: data,
    me: function () { return api('GET', '/auth/me'); },
    get: function (p) { return api('GET', p); },
    post: function (p, b) { return api('POST', p, b || {}); },
    put: function (p, b) { return api('PUT', p, b || {}); },
    del: function (p) { return api('DELETE', p); },
    toast: function (msg) {
      if (window.parent && window.parent !== window) window.parent.postMessage({ type: 'aperio:toast', message: String(msg || '') }, '*');
    },
  };
})();`;
