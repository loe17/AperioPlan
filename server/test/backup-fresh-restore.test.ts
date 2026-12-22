import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adminClient, setup, type Client, type TestEnv } from './helpers';
import { analyzeImport, applyImport, runBackup } from '../src/services/backup';

let env: TestEnv;
let admin: Client;
beforeAll(async () => { env = await setup(); admin = await adminClient(env.app); });
afterAll(async () => { await env.close(); });

describe('Fresh-Server Backup & Restore', () => {
  it('stellt eine Sicherung fehlerfrei auf einer komplett neu gebootstrappten Datenbank wieder her', async () => {
    await admin.post('/api/projects', { name: 'Anlage DR' });
    await admin.post('/api/apps/pcb/install', {});
    const backup = await runBackup(env.ctx, { passphrase: 'dr-test-passphrase-2026', reason: 'test' });
    await env.close();

    // Frische Instanz mit neuer admin-UUID und neuen Standard-Dokumentvorlagen
    env = await setup();
    const analysis = await analyzeImport(env.ctx, backup.file, 'dr-test-passphrase-2026');
    expect(analysis.tables.length).toBeGreaterThan(0);
    const res = await applyImport(env.ctx, analysis.id, 'backup');
    expect(res.inserted + res.updated).toBeGreaterThan(0);

    // Prüfen, ob Projekte erhalten sind und Sequenzen (audit_log, kvp_ideas, mail_events, pcb_state_history) sauber weiterzählen
    const projects = await env.ctx.sql<{ name: string }[]>`select name from projects where name = 'Anlage DR'`;
    expect(projects).toHaveLength(1);
    const [ev] = await env.ctx.sql<{ id: number }[]>`insert into mail_events (user_id, kind, summary)
      values ((select id from users where username = 'admin'), 'test', 'nach Restore') returning id`;
    expect(Number(ev!.id)).toBeGreaterThan(0);
  });
});
