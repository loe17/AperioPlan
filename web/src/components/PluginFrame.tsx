import { useEffect, useRef, type CSSProperties } from 'react';
import { api } from '../lib/api';

export interface PluginRecord {
  id: string;
  name: string;
  permissions?: string[];
  assetToken?: string | null;
}

const THEME_VARS = ['--bg', '--bg-soft', '--bg-hover', '--card', '--text', '--text-2', '--text-3', '--line', '--accent', '--accent-soft', '--green', '--amber', '--red'];

/** Prüft, ob ein sandboxed Plugin einen bestimmten API-Pfad gemäß manifest.permissions aufrufen darf */
export function isPluginApiAllowed(pluginId: string, permissions: string[], method: string, rawPath: string): boolean {
  const m = method.toUpperCase();
  const path = rawPath.split('?')[0] ?? '';
  if (!path.startsWith('/') || path.includes('..')) return false;
  // Eigene Plugin-Datenablage ist immer erlaubt
  if (path === `/plugin-data/${pluginId}` || path.startsWith(`/plugin-data/${pluginId}/`)) return true;
  if (m === 'GET' && path === '/auth/me') return true;

  const perms = new Set(permissions);
  if (m === 'GET') {
    if (perms.has('projects:read') && /^\/projects(\/[^/]+(\/(files|documents))?)?$/.test(path)) return true;
    if (perms.has('tasks:read') && (/^\/projects\/[^/]+\/tasks$/.test(path) || /^\/tasks(\/mine|\/[^/]+)$/.test(path))) return true;
    if (perms.has('cad:read') && path.startsWith('/cad/')) return true;
    if (perms.has('crm:read') && path.startsWith('/crm/')) return true;
    if (perms.has('warehouse:read') && path.startsWith('/warehouse/')) return true;
    if (perms.has('time:read') && path.startsWith('/time/')) return true;
    if (perms.has('users:read') && path === '/users/list') return true;
  }
  if ((m === 'POST' || m === 'PATCH') && perms.has('tasks:write')) {
    if (m === 'POST' && /^\/projects\/[^/]+\/tasks$/.test(path)) return true;
    if (m === 'PATCH' && /^\/tasks\/[^/]+$/.test(path)) return true;
  }
  return false;
}

function readTheme() {
  const cs = getComputedStyle(document.documentElement);
  const vars: Record<string, string> = {};
  for (const k of THEME_VARS) {
    const v = cs.getPropertyValue(k).trim();
    if (v) vars[k] = v;
  }
  return { mode: document.documentElement.dataset.theme || 'light', vars };
}

/** Isolierter Sandbox-Rahmen für Plugins mit berechtigungsgeprüfter postMessage-RPC-Bridge */
export function PluginFrame({ plugin, entry, query, style }: { plugin: PluginRecord; entry: string; query?: string; style?: CSSProperties }) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const perms = plugin.permissions ?? [];
  const base = plugin.assetToken ? `/plugins/t/${plugin.assetToken}/${plugin.id}/${entry}` : `/plugins/${plugin.id}/${entry}`;
  const src = query ? `${base}?${query}` : base;

  useEffect(() => {
    const sendTheme = () => {
      iframeRef.current?.contentWindow?.postMessage({ type: 'aperio:theme', theme: readTheme() }, '*');
    };
    const obs = new MutationObserver(sendTheme);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    const onMessage = async (ev: MessageEvent) => {
      const win = iframeRef.current?.contentWindow;
      if (!win || ev.source !== win) return;
      const msg = ev.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'aperio:ready') { sendTheme(); return; }
      if (msg.type === 'aperio:toast' && typeof msg.message === 'string') {
        window.dispatchEvent(new CustomEvent('aperio:warning', { detail: msg.message.slice(0, 300) }));
        return;
      }
      if (msg.type === 'aperio:api' && typeof msg.id === 'string' && typeof msg.method === 'string' && typeof msg.path === 'string') {
        if (!isPluginApiAllowed(plugin.id, perms, msg.method, msg.path)) {
          win.postMessage({ type: 'aperio:res', id: msg.id, error: `Fehlende Plugin-Berechtigung für ${msg.method} ${msg.path}` }, '*');
          return;
        }
        try {
          const data = await api(msg.path, { method: msg.method, body: msg.body });
          const safeData = msg.path === '/auth/me' && data && typeof data === 'object'
            ? { id: (data as any).id, displayName: (data as any).displayName, role: (data as any).role, locale: (data as any).locale, theme: (data as any).theme }
            : data;
          win.postMessage({ type: 'aperio:res', id: msg.id, data: safeData }, '*');
        } catch (err) {
          win.postMessage({ type: 'aperio:res', id: msg.id, error: (err as Error).message || 'Fehler' }, '*');
        }
      }
    };

    window.addEventListener('message', onMessage);
    return () => { obs.disconnect(); window.removeEventListener('message', onMessage); };
  }, [plugin.id, JSON.stringify(perms)]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <iframe
      ref={iframeRef}
      title={plugin.name}
      sandbox="allow-scripts allow-forms allow-downloads"
      src={src}
      style={style}
    />
  );
}
