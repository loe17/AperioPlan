import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adminClient, setup, userClient, type Client, type TestEnv } from './helpers';

let env: TestEnv;
let admin: Client;
beforeAll(async () => { env = await setup(); admin = await adminClient(env.app); });
afterAll(async () => { await env.close(); });

describe('Zentraler Werkzeug- & App-Store-Schutz (alle 43 Apps)', () => {
  const PROBES: [string, string][] = [
    ['quality', '/api/quality/overview'],
    ['manufacturing', '/api/manufacturing/orders'],
    ['plm', '/api/plm/changes'],
    ['service', '/api/service/jobs'],
    ['helpdesk', '/api/helpdesk/tickets'],
    ['contracts', '/api/contracts'],
    ['booking', '/api/booking/types'],
    ['events', '/api/events'],
    ['expenses', '/api/expenses/reports'],
    ['planning', '/api/planning/shifts?from=2026-01-01&to=2026-01-07'],
    ['hr', '/api/hr/access'],
    ['training', '/api/training/courses'],
    ['fleet', '/api/fleet/vehicles'],
    ['approvals', '/api/approvals/types'],
    ['esign', '/api/esign/envelopes'],
    ['bi', '/api/bi/reports'],
    ['studio', '/api/custom-fields?entity=project'],
    ['sustainability', '/api/sustainability/factors'],
  ];

  it('sperrt alle nicht installierten Apps auch über die REST-API (403)', async () => {
    for (const [, url] of PROBES) {
      const r = await admin.req('GET', url);
      expect(r.status, url).toBe(403);
      expect(r.body.error).toMatch(/App-Store/);
    }
  });

  it('sperrt installierte Apps für Benutzer ohne Werkzeugfreigabe (403)', async () => {
    await admin.post('/api/apps/quality/install', { grantAll: false });
    await admin.post('/api/apps/manufacturing/install', { grantAll: false });
    const { client: lisa, id: lisaId } = await userClient(env.app, admin, 'lisa.guard');
    await admin.patch(`/api/users/${lisaId}`, { tools: ['chat'] });
    await lisa.req('GET', '/api/quality/overview', undefined, 403);
    await lisa.req('GET', '/api/manufacturing/orders', undefined, 403);
  });
});
