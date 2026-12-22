import { describe, expect, it } from 'vitest';
import { safeHref } from '../src/lib/sanitize';
import { isPluginApiAllowed } from '../src/components/PluginFrame';
import { buildGanttWeeks, formatUtcDate, parseUtcDate } from '../src/modules/Gantt';
import { isoWeekUtc } from '../src/lib/format';

describe('safeHref', () => {
  it('erlaubt sichere Protokolle und interne Pfade', () => {
    expect(safeHref('https://example.com/pfad')).toBe('https://example.com/pfad');
    expect(safeHref('http://intranet.local/doc')).toBe('http://intranet.local/doc');
    expect(safeHref('mailto:info@example.com')).toBe('mailto:info@example.com');
    expect(safeHref('tel:+49123456')).toBe('tel:+49123456');
    expect(safeHref('/projects/123')).toBe('/projects/123');
  });

  it('blockiert gefährliche Schemata und protocol-relative URLs', () => {
    expect(safeHref('javascript:alert(1)')).toBeNull();
    expect(safeHref('  JaVaScRiPt:alert(1)')).toBeNull();
    expect(safeHref('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(safeHref('vbscript:msgbox(1)')).toBeNull();
    expect(safeHref('//evil.example.com/phish')).toBeNull();
    expect(safeHref('')).toBeNull();
    expect(safeHref(null)).toBeNull();
  });
});

describe('PluginFrame Berechtigungsprüfung', () => {
  it('erlaubt /auth/me und eigene Plugin-Daten immer', () => {
    expect(isPluginApiAllowed('demo', [], 'GET', '/auth/me')).toBe(true);
    expect(isPluginApiAllowed('demo', [], 'GET', '/plugin-data/demo/settings')).toBe(true);
    expect(isPluginApiAllowed('demo', [], 'PUT', '/plugin-data/demo/settings')).toBe(true);
  });

  it('verweigert Schreibzugriffe und nicht freigegebene Pfade sowie Path-Traversal', () => {
    expect(isPluginApiAllowed('demo', [], 'GET', '/projects')).toBe(false);
    expect(isPluginApiAllowed('demo', ['projects:read'], 'GET', '/projects/123')).toBe(true);
    expect(isPluginApiAllowed('demo', ['projects:read'], 'POST', '/projects/123/tasks')).toBe(false);
    expect(isPluginApiAllowed('demo', ['tasks:write'], 'POST', '/projects/123/tasks')).toBe(true);
    expect(isPluginApiAllowed('demo', ['tasks:write'], 'PATCH', '/tasks/456')).toBe(true);
    expect(isPluginApiAllowed('demo', ['projects:read'], 'GET', '/projects/../settings')).toBe(false);
    expect(isPluginApiAllowed('demo', [], 'GET', '/plugin-data/other/x')).toBe(false);
    expect(isPluginApiAllowed('demo', ['admin'], 'DELETE', '/users/1')).toBe(false);
  });
});

describe('Gantt UTC-Kalenderarithmetik (Sommerzeit-Wechsel)', () => {
  it('erzeugt über die Zeitumstellung Ende Oktober 2026 lückenlose KWs ohne Duplikat', () => {
    // Montag 19.10.2026 bis Montag 09.11.2026 (Zeitumstellung EU am 25.10.2026)
    const start = parseUtcDate('2026-10-19');
    const weeks = buildGanttWeeks(start, 28, 24);
    expect(weeks.map((w) => w.week)).toEqual([43, 44, 45, 46]);
    expect(weeks.map((w) => w.label)).toEqual([
      'KW 43 · 19.10.',
      'KW 44 · 26.10.',
      'KW 45 · 02.11.',
      'KW 46 · 09.11.',
    ]);
  });

  it('rundet parseUtcDate und formatUtcDate exakt ohne Tagesversatz', () => {
    for (const d of ['2026-03-29', '2026-03-30', '2026-10-25', '2026-10-26', '2026-12-31', '2027-01-01']) {
      expect(formatUtcDate(parseUtcDate(d))).toBe(d);
    }
    expect(isoWeekUtc(parseUtcDate('2026-10-26'))).toBe(44);
  });
});
