import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import type { AppContext } from '../context';

/**
 * Verschlüsselt kleine Geheimnisse in der Datenbank (Zwei-Faktor-Schlüssel, Postfach-Passwörter, KI-Schlüssel).
 * Bevorzugt einen externen Master-Key (APP_MASTER_KEY oder abgeleitet aus BACKUP_KEY), sodass ein reiner
 * Datenbank-Dump keine entschlüsselbaren Geheimnisse enthält (Format v2:...).
 * Ältere v1:-Einträge (mit DB-appKey) bleiben abwärtskompatibel lesbar.
 */
const legacyCache = new WeakMap<object, Buffer>();

function externalMasterKey(ctx: AppContext): Buffer | null {
  const source = ctx.config.appMasterKey || ctx.config.backupKey;
  if (!source) return null;
  return Buffer.from(hkdfSync('sha256', Buffer.from(source, 'utf8'), Buffer.from('aperioplan-secrets-v2'), Buffer.from('app-master-key'), 32));
}

async function legacyDbKey(ctx: AppContext): Promise<Buffer> {
  const hit = legacyCache.get(ctx.sql);
  if (hit) return hit;
  const [row] = await ctx.sql<{ value: { key: string } }[]>`select value from settings where key = 'appKey'`;
  if (row?.value?.key) {
    const k = Buffer.from(row.value.key, 'base64');
    legacyCache.set(ctx.sql, k);
    return k;
  }
  const key = randomBytes(32);
  await ctx.sql`insert into settings (key, value) values ('appKey', ${ctx.sql.json({ key: key.toString('base64') })}) on conflict (key) do nothing`;
  const [again] = await ctx.sql<{ value: { key: string } }[]>`select value from settings where key = 'appKey'`;
  const k = Buffer.from(again!.value.key, 'base64');
  legacyCache.set(ctx.sql, k);
  return k;
}

export async function sealSecret(ctx: AppContext, plain: string): Promise<string> {
  const ext = externalMasterKey(ctx);
  const key = ext ?? await legacyDbKey(ctx);
  const prefix = ext ? 'v2:' : 'v1:';
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return `${prefix}${Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64')}`;
}

export async function openSecret(ctx: AppContext, sealed: string | null | undefined): Promise<string | null> {
  if (!sealed) return null;
  if (!sealed.startsWith('v1:') && !sealed.startsWith('v2:')) return sealed;
  const isV2 = sealed.startsWith('v2:');
  const key = isV2 ? externalMasterKey(ctx) : await legacyDbKey(ctx);
  if (!key) throw new Error('APP_MASTER_KEY bzw. BACKUP_KEY fehlt zum Entschlüsseln gespeicherter Geheimnisse');
  const raw = Buffer.from(sealed.slice(3), 'base64');
  const d = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
}
