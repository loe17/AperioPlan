import type { FastifyBaseLogger } from 'fastify';
import { mkdir } from 'node:fs/promises';
import type { AppContext } from '../context';
import { hashPassword } from '../lib/crypto';
import { germanHolidays } from '@aperio/shared';
import { BUILTIN_TEMPLATES } from './officeTemplates';

/** Erststart: Administrator-Konto anlegen (Passwortwechsel wird erzwungen). */
export async function bootstrap(ctx: AppContext, log: FastifyBaseLogger) {
  await mkdir(ctx.config.storageRoot, { recursive: true });
  await mkdir(ctx.config.backupDir, { recursive: true });
  const [row] = await ctx.sql<{ count: number }[]>`select count(*)::int as count from users`;
  const count = row?.count ?? 0;
  if (count === 0) {
    const configured = process.env.INIT_ADMIN_PASSWORD?.trim();
    const initialPass = configured && configured.length >= 8 ? configured : 'admin';
    await ctx.sql`insert into users (username, display_name, password_hash, role, must_change_password)
      values ('admin', 'Administrator', ${await hashPassword(initialPass)}, 'admin', true)`;
    if (configured && configured.length >= 8) {
      log.warn('Erstzugang angelegt: Benutzer "admin" mit konfiguriertem Erstpasswort (INIT_ADMIN_PASSWORD) – muss bei der ersten Anmeldung geändert werden');
    } else {
      log.warn('Erstzugang angelegt: Benutzer "admin", Passwort "admin" – muss bei der ersten Anmeldung geändert werden');
    }
  }

  // Mitgelieferte Dokumentvorlagen eintragen
  for (const t of BUILTIN_TEMPLATES) {
    await ctx.sql`insert into document_templates (builtin_key, name, kind, ext) values (${t.key}, ${t.name}, ${t.kind}, ${t.ext}) on conflict (builtin_key) do nothing`;
  }

  // Feiertage für das laufende und nächste Jahr vorbelegen
  const { holidayState } = await ctx.settings.get('time');
  for (const year of [new Date().getFullYear(), new Date().getFullYear() + 1]) {
    const [h] = await ctx.sql`select 1 from holidays where extract(year from day) = ${year} limit 1`;
    if (!h) for (const d of germanHolidays(year, holidayState || 'BW')) await ctx.sql`insert into holidays (day, name) values (${d.day}, ${d.name}) on conflict do nothing`;
  }
}
