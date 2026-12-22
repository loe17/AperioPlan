import { describe, expect, it } from 'vitest';
import { APPS, TOOL_ROUTES } from '@aperio/shared';
import { cleanHtml } from '../src/services/mailSignature';
import { assertSafeHost, assertSafeUrl, isPrivateIp } from '../src/lib/ssrf';
import { isTokenScopeAllowed } from '../src/lib/auth';
import { checkTarget } from '../src/routes/update';

describe('Sicherheits-Einheitentests (ohne Datenbank)', () => {
  it('TOOL_ROUTES deckt jede mitgelieferte App mit eigener Route ab', () => {
    const covered = new Set(TOOL_ROUTES.map(([, tool]) => tool));
    const missing = APPS.filter((a) => a.id !== 'viewer3d').map((a) => a.id).filter((id) => !covered.has(id));
    expect(missing).toEqual([]);
  });

  it('cleanHtml entfernt XSS-Payloads, schrägstrichgetrennte Event-Handler, Entities und <style>', () => {
    expect(cleanHtml('<img/onerror=alert(1) src=x>')).not.toMatch(/onerror/i);
    expect(cleanHtml('<script>alert(1)</script><p>Hallo</p>')).toBe('<p>Hallo</p>');
    expect(cleanHtml('<style>body{display:none}</style><p>Ok</p>')).toBe('<p>Ok</p>');
    expect(cleanHtml('<a href="&#106;avascript:alert(1)">Klick</a>')).not.toMatch(/javascript:/i);
    expect(cleanHtml('<a href="https://aperioplan.de">Web</a>')).toContain('href="https://aperioplan.de"');
    expect(cleanHtml('<img src="data:image/png;base64,iVBORw0KGgo=" alt="Logo">')).toContain('data:image/png;base64,');
    expect(cleanHtml('<img src="data:text/html;base64,PHNjcmlwdD4=">')).not.toContain('data:text/html');
  });

  it('SSRF-Schutz blockiert Loopback, Link-Local/Metadata und private Netze', async () => {
    expect(isPrivateIp('127.0.0.1')).toBe(true);
    expect(isPrivateIp('10.0.0.5')).toBe(true);
    expect(isPrivateIp('172.16.0.1')).toBe(true);
    expect(isPrivateIp('192.168.1.20')).toBe(true);
    expect(isPrivateIp('169.254.169.254')).toBe(true);
    expect(isPrivateIp('::1')).toBe(true);
    expect(isPrivateIp('::ffff:127.0.0.1')).toBe(true);
    expect(isPrivateIp('fe80::1')).toBe(true);
    expect(isPrivateIp('fc00::1')).toBe(true);
    expect(isPrivateIp('93.184.216.34')).toBe(false);

    await expect(assertSafeUrl('http://127.0.0.1:3000/api/health')).rejects.toThrow();
    await expect(assertSafeUrl('http://169.254.169.254/latest/meta-data/')).rejects.toThrow();
    await expect(assertSafeUrl('http://192.168.1.10/hook')).rejects.toThrow();
    await expect(assertSafeUrl('file:///etc/passwd')).rejects.toThrow();
    await expect(assertSafeHost('localhost')).rejects.toThrow();
    await expect(assertSafeHost('192.168.1.10', { allowPrivate: true })).resolves.toBeUndefined();
    await expect(assertSafeHost('169.254.169.254', { allowPrivate: true })).rejects.toThrow();
  });

  it('Scoped API-Tokens begrenzen Zugriffe präzise', () => {
    expect(isTokenScopeAllowed([], 'DELETE', '/users/1')).toBe(true);
    expect(isTokenScopeAllowed(['cad'], 'POST', '/cad/items')).toBe(true);
    expect(isTokenScopeAllowed(['cad'], 'GET', '/projects')).toBe(true);
    expect(isTokenScopeAllowed(['cad'], 'DELETE', '/finance/bills/1')).toBe(false);
    expect(isTokenScopeAllowed(['remote-helper'], 'GET', '/ws')).toBe(true);
    expect(isTokenScopeAllowed(['remote-helper'], 'GET', '/projects')).toBe(false);
    expect(isTokenScopeAllowed(['read'], 'GET', '/projects')).toBe(true);
    expect(isTokenScopeAllowed(['read'], 'POST', '/projects')).toBe(false);
    expect(isTokenScopeAllowed(['read'], 'GET', '/settings')).toBe(false);
  });

  it('Updater checkTarget akzeptiert nur main oder gültige Semver-Tags', () => {
    expect(checkTarget('main', '0.4.0', false)).toEqual({ older: false });
    expect(checkTarget('v0.5.0', '0.4.0', false)).toEqual({ older: false });
    expect(() => checkTarget('v0.3.0', '0.4.0', false)).toThrow();
    expect(checkTarget('v0.3.0', '0.4.0', true)).toEqual({ older: true });
    expect(() => checkTarget('--upload-pack=evil', '0.4.0', false)).toThrow();
    expect(() => checkTarget('feature/untrusted', '0.4.0', false)).toThrow();
  });
});
