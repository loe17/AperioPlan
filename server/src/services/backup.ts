/**
 * Verschlüsselte Sicherung (Export/Import – Nacht-Tresor).
 *
 * Dateiformat *.apb:  "APB2" | salt(16) | iv(12) | AES-256-GCM( gzip( tar ) ) | tag(16)
 * Inhalt des tar:     manifest.json, db/<tabelle>.json, files/<ablagepfad>
 *
 * Import in zwei Schritten: analyse() entpackt in einen Zwischenordner und vergleicht jede
 * Zeile mit dem Bestand (neu / identisch / abweichend inkl. Datumsvergleich). apply() spielt
 * danach nach Wahl des Administrators ein ("neuerer Stand gewinnt", "Bestand behalten",
 * "Sicherung übernehmen" oder pro Eintrag).
 */
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, open, readdir, readFile, rename, rm, stat, writeFile, appendFile, unlink, copyFile } from 'node:fs/promises';
import { join, dirname, relative, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createCipheriv, createDecipheriv, randomBytes, scrypt as _scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { createGzip, createGunzip } from 'node:zlib';

import tar from 'tar-stream';
import { APP_VERSION } from '@aperio/shared';
import type { AppContext } from '../context';
import { badRequest } from '../lib/errors';
import { randomToken } from '../lib/crypto';
import { pluginsDir } from '../routes/plugins';

const scrypt = promisify(_scrypt) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>;
const MAGIC = Buffer.from('APB2');
const KDF = { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const KDF_LEGACY = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const FILE_TABLES = new Set(['files', 'file_versions', 'cad_revisions', 'cad_exports', 'pcb_revisions', 'kvp_photos', 'hr_documents', 'sig_envelopes']);

/** Tabellen in Abhängigkeitsreihenfolge mit Primärschlüssel */
export const BACKUP_TABLES: { name: string; pk: string[] }[] = [
  { name: 'users', pk: ['id'] },
  { name: 'teams', pk: ['id'] },
  { name: 'team_members', pk: ['team_id', 'user_id'] },
  { name: 'settings', pk: ['key'] },
  { name: 'api_tokens', pk: ['id'] },
  { name: 'number_counters', pk: ['key'] },
  { name: 'crm_accounts', pk: ['id'] },
  { name: 'crm_contacts', pk: ['id'] },
  { name: 'projects', pk: ['id'] },
  { name: 'project_members', pk: ['project_id', 'user_id'] },
  { name: 'project_columns', pk: ['id'] },
  { name: 'tasks', pk: ['id'] },
  { name: 'task_dependencies', pk: ['task_id', 'depends_on_id'] },
  { name: 'task_watchers', pk: ['task_id', 'user_id'] },
  { name: 'task_checklists', pk: ['id'] },
  { name: 'document_templates', pk: ['id'] },
  { name: 'comments', pk: ['id'] },
  { name: 'whiteboards', pk: ['id'] },
  { name: 'files', pk: ['id'] },
  { name: 'file_versions', pk: ['id'] },
  { name: 'project_documents', pk: ['id'] },
  { name: 'cad_items', pk: ['id'] },
  { name: 'cad_revisions', pk: ['id'] },
  { name: 'cad_references', pk: ['parent_id', 'child_id'] },
  { name: 'cad_state_history', pk: ['id'] },
  { name: 'cad_exports', pk: ['id'] },
  { name: 'share_links', pk: ['id'] },
  { name: 'time_entries', pk: ['id'] },
  { name: 'time_corrections', pk: ['id'] },
  { name: 'time_breaks', pk: ['id'] },
  { name: 'absences', pk: ['id'] },
  { name: 'vacation_adjustments', pk: ['id'] },
  { name: 'holidays', pk: ['day'] },
  { name: 'chat_channels', pk: ['id'] },
  { name: 'chat_members', pk: ['channel_id', 'user_id'] },
  { name: 'chat_messages', pk: ['id'] },
  { name: 'calls', pk: ['id'] },
  { name: 'message_reactions', pk: ['message_id', 'user_id', 'emoji'] },
  { name: 'call_participants', pk: ['call_id', 'user_id', 'joined_at'] },
  { name: 'resource_types', pk: ['key'] },
  { name: 'resources', pk: ['id'] },
  { name: 'resource_bookings', pk: ['id'] },
  { name: 'calendar_accounts', pk: ['id'] },
  { name: 'calendar_events', pk: ['id'] },
  { name: 'calendar_attendees', pk: ['event_id', 'user_id'] },
  { name: 'crm_notes', pk: ['id'] },
  { name: 'crm_minutes', pk: ['id'] },
  { name: 'crm_opportunities', pk: ['id'] },
  { name: 'crm_quotes', pk: ['id'] },
  { name: 'crm_cases', pk: ['id'] },
  { name: 'calculations', pk: ['id'] },
  { name: 'purchase_orders', pk: ['id'] },
  { name: 'purchase_items', pk: ['id'] },
  { name: 'purchase_receipts', pk: ['id'] },
  { name: 'mail_messages', pk: ['id'] },
  { name: 'kvp_ideas', pk: ['id'] },
  { name: 'kvp_photos', pk: ['id'] },
  { name: 'notifications', pk: ['id'] },
  { name: 'favorites', pk: ['user_id', 'entity_type', 'entity_id'] },
  { name: 'private_notes', pk: ['id'] },
  { name: 'time_warnings', pk: ['user_id', 'day', 'kind'] },
  { name: 'mail_accounts', pk: ['id'] },
  { name: 'mail_folders', pk: ['id'] },
  { name: 'mail_drafts', pk: ['id'] },
  { name: 'pcb_boards', pk: ['id'] },
  { name: 'pcb_revisions', pk: ['board_id', 'revision'] },
  { name: 'pcb_state_history', pk: ['id'] },
  { name: 'pcb_bom', pk: ['id'] },
  { name: 'pcb_exports', pk: ['id'] },
  { name: 'pcb_detected', pk: ['id'] },
  { name: 'plugin_data', pk: ['id'] },
  { name: 'meetings', pk: ['id'] },
  { name: 'meeting_invitees', pk: ['meeting_id', 'email'] },
  { name: 'meeting_guests', pk: ['id'] },
  { name: 'phone_users', pk: ['user_id'] },
  { name: 'phone_calls', pk: ['id'] },
  { name: 'forms', pk: ['id'] },
  { name: 'form_questions', pk: ['id'] },
  { name: 'form_shares', pk: ['id'] },
  { name: 'form_responses', pk: ['id'] },
  { name: 'board_posts', pk: ['id'] },
  { name: 'board_reads', pk: ['post_id', 'user_id'] },
  { name: 'board_likes', pk: ['post_id', 'user_id'] },
  { name: 'market_items', pk: ['id'] },
  { name: 'market_watch', pk: ['item_id', 'user_id'] },
  { name: 'mindmaps', pk: ['id'] },
  { name: 'mindmap_shares', pk: ['mindmap_id', 'user_id'] },
  { name: 'kb_articles', pk: ['id'] },
  { name: 'kb_members', pk: ['article_id', 'user_id'] },
  { name: 'kb_versions', pk: ['id'] },
  { name: 'kb_favorites', pk: ['user_id', 'article_id'] },
  { name: 'wh_locations', pk: ['id'] },
  { name: 'wh_articles', pk: ['id'] },
  { name: 'wh_stock', pk: ['article_id', 'location_id', 'lot'] },
  { name: 'wh_moves', pk: ['id'] },
  { name: 'wh_counts', pk: ['id'] },
  { name: 'wh_count_lines', pk: ['id'] },
  { name: 'inv_assets', pk: ['id'] },
  { name: 'inv_inspections', pk: ['id'] },
  { name: 'inv_inspection_log', pk: ['id'] },
  { name: 'inv_handovers', pk: ['id'] },
  { name: 'crm_invoices', pk: ['id'] },
  { name: 'crm_invoice_partials', pk: ['final_id', 'partial_id'] },
  { name: 'crm_invoice_payments', pk: ['id'] },
  { name: 'fin_bills', pk: ['id'] },
  { name: 'fin_bill_payments', pk: ['id'] },
  { name: 'fin_bank_accounts', pk: ['id'] },
  { name: 'fin_bank_tx', pk: ['id'] },
  { name: 'fin_dunnings', pk: ['id'] },
  { name: 'pay_employees', pk: ['id'] },
  { name: 'pay_runs', pk: ['id'] },
  { name: 'pay_slips', pk: ['id'] },
  { name: 'mnt_plans', pk: ['id'] },
  { name: 'mnt_orders', pk: ['id'] },
  { name: 'qm_plans', pk: ['id'] },
  { name: 'qm_inspections', pk: ['id'] },
  { name: 'qm_gauges', pk: ['id'] },
  { name: 'qm_calibrations', pk: ['id'] },
  { name: 'qm_8d', pk: ['id'] },
  { name: 'mfg_workcenters', pk: ['id'] },
  { name: 'mfg_orders', pk: ['id'] },
  { name: 'mfg_feedback', pk: ['id'] },
  { name: 'plm_changes', pk: ['id'] },
  { name: 'plm_comments', pk: ['id'] },
  { name: 'svc_jobs', pk: ['id'] },
  { name: 'hd_tickets', pk: ['id'] },
  { name: 'hd_messages', pk: ['id'] },
  { name: 'hd_canned', pk: ['id'] },
  { name: 'ctr_contracts', pk: ['id'] },
  { name: 'ctr_invoices', pk: ['id'] },
  { name: 'bk_types', pk: ['id'] },
  { name: 'bk_bookings', pk: ['id'] },
  { name: 'ev_events', pk: ['id'] },
  { name: 'ev_costs', pk: ['id'] },
  { name: 'ev_leads', pk: ['id'] },
  { name: 'ev_registrations', pk: ['id'] },
  { name: 'exp_reports', pk: ['id'] },
  { name: 'exp_items', pk: ['id'] },
  { name: 'plan_shifts', pk: ['id'] },
  { name: 'plan_templates', pk: ['id'] },
  { name: 'hr_documents', pk: ['id'] },
  { name: 'hr_reviews', pk: ['id'] },
  { name: 'hr_skills', pk: ['id'] },
  { name: 'hr_user_skills', pk: ['user_id', 'skill_id'] },
  { name: 'hr_jobs', pk: ['id'] },
  { name: 'hr_applicants', pk: ['id'] },
  { name: 'trn_courses', pk: ['id'] },
  { name: 'trn_records', pk: ['id'] },
  { name: 'trn_reminders', pk: ['course_id', 'user_id', 'due'] },
  { name: 'fl_vehicles', pk: ['id'] },
  { name: 'fl_entries', pk: ['id'] },
  { name: 'fl_trips', pk: ['id'] },
  { name: 'fl_damages', pk: ['id'] },
  { name: 'fl_license_checks', pk: ['id'] },
  { name: 'apr_types', pk: ['id'] },
  { name: 'apr_requests', pk: ['id'] },
  { name: 'apr_decisions', pk: ['id'] },
  { name: 'sig_envelopes', pk: ['id'] },
  { name: 'sig_signers', pk: ['id'] },
  { name: 'bi_reports', pk: ['id'] },
  { name: 'cf_fields', pk: ['id'] },
  { name: 'cf_values', pk: ['entity', 'entity_id'] },
  { name: 'sus_factors', pk: ['id'] },
  { name: 'sus_entries', pk: ['id'] },
  { name: 'view_conversions', pk: ['id'] },
  { name: 'mail_signatures', pk: ['id'] },
  { name: 'mail_outbox', pk: ['id'] },
  { name: 'mail_events', pk: ['id'] },
  { name: 'project_tab_hidden', pk: ['user_id', 'project_id'] },
  { name: 'tool_favorites', pk: ['user_id', 'tool'] },
  { name: 'audit_log', pk: ['id'] },
];

const DATE_COLS = ['updated_at', 'created_at', 'at', 'requested_at', 'started_at'];

async function passphraseFor(ctx: AppContext, override?: string): Promise<string> {
  if (override) return override;
  if (ctx.config.backupKey) return ctx.config.backupKey;
  const s = await ctx.settings.get('backup');
  if (s.passphrase) return s.passphrase;
  const generated = randomToken(18);
  await ctx.settings.set('backup', { ...s, passphrase: generated });
  return generated;
}

function backupDir(ctx: AppContext, target?: string) {
  return target && target.trim() ? target : ctx.config.backupDir;
}

export interface BackupResult { file: string; size: number; createdAt: string }

export async function runBackup(ctx: AppContext, opts: { reason?: string; passphrase?: string; includeFiles?: boolean } = {}): Promise<BackupResult> {
  const s = await ctx.settings.get('backup');
  const pass = await passphraseFor(ctx, opts.passphrase);
  const dir = backupDir(ctx, s.targetDir);
  await mkdir(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const unique = randomBytes(3).toString('hex');
  const file = join(dir, `aperioplan-${stamp}-${unique}.apb`);
  const tmpFile = `${file}.tmp`;
  const includeFiles = opts.includeFiles ?? s.includeFiles;

  const pack = tar.pack();
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await scrypt(pass, salt, 32, KDF);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  await writeFile(tmpFile, Buffer.concat([MAGIC, salt, iv]));
  const done = pipeline(pack, createGzip({ level: 6 }), cipher, createWriteStream(tmpFile, { flags: 'a' }));

  const addEntry = (name: string, data: Buffer) =>
    new Promise<void>((res, rej) => pack.entry({ name }, data, (e) => (e ? rej(e) : res())));

  const counts: Record<string, number> = {};
  try {
    // Einheitlicher, transaktionaler Punkt-in-Zeit-Snapshot in UTC (verhindert inkonsistente FK-Stände)
    await ctx.sql.begin('isolation level repeatable read read only', async (tx) => {
      await tx.unsafe(`set local time zone 'UTC'`);
      for (const t of BACKUP_TABLES) {
        const rows = await tx.unsafe(`select row_to_json(t) as r from ${t.name} t`);
        counts[t.name] = rows.length;
        await addEntry(`db/${t.name}.json`, Buffer.from(JSON.stringify(rows.map((x) => x.r))));
      }
    });

    let fileCount = 0;
    if (includeFiles) {
      const packDir = async (root: string, archivePrefix: string) => {
        if (!existsSync(root)) return;
        const walk = async (d: string): Promise<void> => {
          for (const name of await readdir(d).catch(() => [] as string[])) {
            const p = join(d, name);
            const st = await stat(p).catch(() => null);
            if (!st) continue;
            if (st.isDirectory()) await walk(p);
            else if (st.isFile()) {
              const rel = relative(root, p).split(sep).join('/');
              await new Promise<void>((res, rej) => {
                const entry = pack.entry({ name: `${archivePrefix}/${rel}`, size: st.size, mtime: st.mtime }, (e) => (e ? rej(e) : res()));
                createReadStream(p).on('error', rej).pipe(entry);
              });
              fileCount++;
            }
          }
        };
        await walk(root);
      };
      await packDir(ctx.storage.root, 'files');
      // Zusätzliche Speicherorte und installierte Plugins ebenfalls mitsichern
      const storageCfg = await ctx.settings.get('storage');
      for (const loc of storageCfg.locations ?? []) {
        if (loc.id && loc.path && existsSync(loc.path)) await packDir(loc.path, `locations/${loc.id}`);
      }
      const pDir = pluginsDir();
      if (existsSync(pDir)) await packDir(pDir, 'plugins');
    }

    const manifest = { app: 'AperioPlan', version: APP_VERSION, createdAt: new Date().toISOString(), reason: opts.reason ?? 'manuell', counts, fileCount, includeFiles, kdf: KDF.N };
    await addEntry('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2)));
    pack.finalize();
    await done;
    await appendFile(tmpFile, cipher.getAuthTag());
    await rename(tmpFile, file);

    await prune(dir, s.keep);
    const st = await stat(file);
    return { file, size: st.size, createdAt: manifest.createdAt };
  } catch (err) {
    await unlink(tmpFile).catch(() => {});
    throw err;
  }
}

async function prune(dir: string, keep: number) {
  if (!keep || keep < 1) return;
  const files = (await readdir(dir)).filter((f) => /^aperioplan-.*\.apb$/.test(f)).sort().reverse();
  for (const f of files.slice(keep)) await unlink(join(dir, f)).catch(() => {});
}

export async function listBackups(ctx: AppContext) {
  const s = await ctx.settings.get('backup');
  const dir = backupDir(ctx, s.targetDir);
  const names = (await readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith('.apb')).sort().reverse();
  const out = [];
  for (const name of names) {
    const st = await stat(join(dir, name));
    out.push({ name, size: st.size, createdAt: st.mtime.toISOString() });
  }
  return out;
}

export async function backupPath(ctx: AppContext, name: string) {
  if (!/^[\w.\-]+\.apb$/.test(name)) throw badRequest('Ungültiger Dateiname');
  const s = await ctx.settings.get('backup');
  return join(backupDir(ctx, s.targetDir), name);
}

// ------------------------------------------------------------------ Import

/** Entschlüsselt und authentifiziert zuerst den AES-GCM-Strom komplett, entpackt erst danach das verifizierte Archiv. */
async function extract(file: string, pass: string, target: string) {
  const fh = await open(file, 'r');
  const { size } = await fh.stat();
  if (size < 49) { await fh.close(); throw badRequest('Keine gültige AperioPlan-Sicherung'); }
  const header = Buffer.alloc(32);
  const tag = Buffer.alloc(16);
  await fh.read(header, 0, 32, 0);
  await fh.read(tag, 0, 16, size - 16);
  await fh.close();
  if (!header.subarray(0, 4).equals(MAGIC)) throw badRequest('Keine gültige AperioPlan-Sicherung');

  const verifiedGz = join(target, '.verified.tar.gz');
  // KDF 32768 (aktuell) und Fallback auf 16384 (Sicherungen vor dieser Härtung)
  let decrypted = false;
  for (const params of [KDF, KDF_LEGACY]) {
    const key = await scrypt(pass, header.subarray(4, 20), 32, params);
    const decipher = createDecipheriv('aes-256-gcm', key, header.subarray(20, 32));
    decipher.setAuthTag(tag);
    try {
      await pipeline(createReadStream(file, { start: 32, end: size - 17 }), decipher, createWriteStream(verifiedGz));
      decrypted = true;
      break;
    } catch (e) {
      await unlink(verifiedGz).catch(() => {});
      const msg = (e as Error).message;
      if (!(/auth|unable to authenticate|bad decrypt/i.test(msg) || (e as { code?: string }).code === 'ERR_CRYPTO_INVALID_AUTH_TAG')) throw e;
    }
  }
  if (!decrypted) throw badRequest('Falsches Passwort oder beschädigte Sicherung');

  const extractor = tar.extract();
  extractor.on('entry', (h, stream, next) => {
    const name = h.name.replace(/\\/g, '/');
    if (h.type !== 'file' || name.includes('..') || name.startsWith('/') || name.includes('\0')) { stream.resume(); return next(); }
    const dest = join(target, name);
    mkdir(dirname(dest), { recursive: true })
      .then(() => pipeline(stream, createWriteStream(dest)))
      .then(() => next(), next);
  });
  try {
    await pipeline(createReadStream(verifiedGz), createGunzip(), extractor);
  } catch (e) {
    if ((e as { code?: string }).code === 'Z_DATA_ERROR') throw badRequest('Falsches Passwort oder beschädigte Sicherung');
    throw e;
  } finally {
    await unlink(verifiedGz).catch(() => {});
  }
}

export interface ImportConflict {
  table: string;
  key: string;
  label: string;
  localDate: string | null;
  backupDate: string | null;
  newer: 'local' | 'backup' | 'equal';
}

export interface ImportAnalysis {
  id: string;
  manifest: Record<string, unknown>;
  tables: { name: string; total: number; new: number; same: number; conflicts: number }[];
  conflicts: ImportConflict[];
  files: { total: number; new: number; existing: number };
}

const keyOf = (row: Record<string, unknown>, pk: string[]) => (pk.length === 1 ? String(row[pk[0]!]) : JSON.stringify(pk.map((k) => String(row[k]))));
const dateOf = (row: Record<string, unknown>) => {
  for (const c of DATE_COLS) if (row[c]) return String(row[c]);
  return null;
};
const labelOf = (row: Record<string, unknown>) =>
  String(row.number ?? row.title ?? row.name ?? row.display_name ?? row.username ?? row.key ?? row.subject ?? row.designation ?? row.summary ?? row.id ?? '');

const stable = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));

function stagingDir(ctx: AppContext, id: string) {
  if (!/^[\w-]+$/.test(id)) throw badRequest('Ungültige Import-Kennung');
  return join(ctx.config.backupDir, '.import', id);
}

export async function analyzeImport(ctx: AppContext, file: string, passphrase?: string): Promise<ImportAnalysis> {
  // Verwaiste Staging-Ordner älter als 24 Stunden aufräumen
  const importRoot = join(ctx.config.backupDir, '.import');
  for (const old of await readdir(importRoot).catch(() => [] as string[])) {
    const p = join(importRoot, old);
    const st = await stat(p).catch(() => null);
    if (st && Date.now() - st.mtimeMs > 24 * 3600_000) await rm(p, { recursive: true, force: true }).catch(() => {});
  }
  const pass = await passphraseFor(ctx, passphrase);
  const id = randomToken(9).replace(/[^\w]/g, 'x');
  const dir = stagingDir(ctx, id);
  await mkdir(dir, { recursive: true });
  try {
    await extract(file, pass, dir);
  } catch (e) {
    await rm(dir, { recursive: true, force: true });
    throw e;
  }
  const manifestPath = join(dir, 'manifest.json');
  if (!existsSync(manifestPath)) throw badRequest('Sicherung unvollständig (manifest.json fehlt)');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const result: ImportAnalysis = { id, manifest, tables: [], conflicts: [], files: { total: 0, new: 0, existing: 0 } };

  await ctx.sql.begin('isolation level repeatable read read only', async (tx) => {
    await tx.unsafe(`set local time zone 'UTC'`);
    for (const t of BACKUP_TABLES) {
      const p = join(dir, 'db', `${t.name}.json`);
      if (!existsSync(p)) continue;
      const rows: Record<string, unknown>[] = JSON.parse(await readFile(p, 'utf8'));
      const local = await tx.unsafe(`select row_to_json(t) as r from ${t.name} t`);
      const map = new Map(local.map((x) => [keyOf(x.r, t.pk), x.r as Record<string, unknown>]));
      const statRow = { name: t.name, total: rows.length, new: 0, same: 0, conflicts: 0 };
      for (const row of rows) {
        const cur = map.get(keyOf(row, t.pk));
        if (!cur) { statRow.new++; continue; }
        if (stable(cur) === stable(row)) { statRow.same++; continue; }
        statRow.conflicts++;
        const ld = dateOf(cur), bd = dateOf(row);
        const newer = ld && bd ? (new Date(bd) > new Date(ld) ? 'backup' : new Date(bd) < new Date(ld) ? 'local' : 'equal') : 'equal';
        result.conflicts.push({ table: t.name, key: keyOf(row, t.pk), label: labelOf(row), localDate: ld, backupDate: bd, newer });
      }
      result.tables.push(statRow);
    }
  });

  const filesDir = join(dir, 'files');
  const walk = async (d: string): Promise<void> => {
    for (const name of await readdir(d).catch(() => [] as string[])) {
      const p = join(d, name);
      const st = await stat(p);
      if (st.isDirectory()) await walk(p);
      else {
        result.files.total++;
        const rel = relative(filesDir, p).split(sep).join('/');
        if (existsSync(ctx.storage.abs(rel))) result.files.existing++; else result.files.new++;
      }
    }
  };
  await walk(filesDir);
  await writeFile(join(dir, 'analysis.json'), JSON.stringify(result));
  return result;
}

export type ImportStrategy = 'newer' | 'local' | 'backup';

export async function applyImport(ctx: AppContext, id: string, strategy: ImportStrategy, overrides: Record<string, 'local' | 'backup'> = {}) {
  const dir = stagingDir(ctx, id);
  if (!existsSync(join(dir, 'analysis.json'))) throw badRequest('Import nicht gefunden oder abgelaufen');
  const analysis: ImportAnalysis = JSON.parse(await readFile(join(dir, 'analysis.json'), 'utf8'));
  const decide = (c: ImportConflict): 'local' | 'backup' => {
    const o = overrides[`${c.table}:${c.key}`];
    if (o) return o;
    if (strategy === 'local') return 'local';
    if (strategy === 'backup') return 'backup';
    return c.newer === 'backup' ? 'backup' : 'local';
  };
  const takeBackup = new Set(analysis.conflicts.filter((c) => decide(c) === 'backup').map((c) => `${c.table}:${c.key}`));
  const summary = { inserted: 0, updated: 0, skipped: 0, files: 0 };
  const overwritePaths = new Set<string>();

  await ctx.sql.begin(async (tx) => {
    let replica = false;
    try { await tx.unsafe(`set local session_replication_role = replica`); replica = true; } catch { /* kein Superuser */ }
    for (const t of BACKUP_TABLES) {
      const p = join(dir, 'db', `${t.name}.json`);
      if (!existsSync(p)) continue;
      const rows: Record<string, unknown>[] = JSON.parse(await readFile(p, 'utf8'));
      if (!rows.length) continue;
      const tableCols = (await tx<{ column_name: string }[]>`select column_name from information_schema.columns
        where table_schema = 'public' and table_name = ${t.name}`).map((c) => c.column_name);
      const colSet = new Set(tableCols);
      const q = (c: string) => `"${c}"`;

      // Fresh-Server-Restore: neu gebootstrappte Platzhalter (z. B. admin oder Standard-Vorlagen mit anderer UUID)
      // vor dem Einspielen der Sicherung auflösen, damit keine sekundären UNIQUE-Konflikte (23505) abbrechen.
      if (t.name === 'users') {
        for (const row of rows) {
          if (typeof row.username !== 'string' || typeof row.id !== 'string') continue;
          const [clash] = await tx<{ id: string; must_change_password: boolean; last_login_at: Date | null }[]>`
            select id, must_change_password, last_login_at from users where lower(username) = lower(${row.username}) and id <> ${row.id}`;
          if (clash && (strategy === 'backup' || (clash.must_change_password && !clash.last_login_at))) {
            await tx`delete from users where id = ${clash.id}`;
          }
        }
      } else if (t.name === 'document_templates') {
        for (const row of rows) {
          if (typeof row.builtin_key !== 'string' || !row.builtin_key || typeof row.id !== 'string') continue;
          if (strategy !== 'local') {
            await tx`delete from document_templates where builtin_key = ${row.builtin_key} and id <> ${row.id}`;
          }
        }
      }

      for (const row of rows) {
        // Nur Spalten übergeben, die in der Sicherungszeile vorhanden sind – neue NOT-NULL-DEFAULT-Spalten behalten ihren Vorgabewert!
        const presentCols = Object.keys(row).filter((c) => colSet.has(c));
        if (!presentCols.length) continue;
        const nonPk = presentCols.filter((c) => !t.pk.includes(c));
        const colList = presentCols.map(q).join(',');
        const selList = presentCols.map((c) => `r.${q(c)}`).join(',');
        const pkList = t.pk.map(q).join(',');
        const insert = `insert into ${t.name} (${colList}) select ${selList} from json_populate_record(null::${t.name}, $1::json) r on conflict (${pkList}) do nothing`;
        const upsert = nonPk.length
          ? `insert into ${t.name} (${colList}) select ${selList} from json_populate_record(null::${t.name}, $1::json) r on conflict (${pkList})
             do update set (${nonPk.map(q).join(',')}) = row(${nonPk.map((c) => `excluded.${q(c)}`).join(',')})`
          : insert;
        const k = `${t.name}:${keyOf(row, t.pk)}`;
        if (takeBackup.has(k)) {
          if (t.name === 'audit_log' && !replica) { summary.skipped++; continue; }
          await tx.unsafe(upsert, [row as never]);
          summary.updated++;
          if (FILE_TABLES.has(t.name)) {
            for (const fcol of ['path', 'file_path', 'protocol_path']) if (row[fcol]) overwritePaths.add(String(row[fcol]));
          }
        } else {
          const r = await tx.unsafe(insert, [row as never]);
          if (r.count) summary.inserted++; else summary.skipped++;
        }
      }
    }
    // Alle Serial-/Bigserial-Sequenzen im public-Schema dynamisch auf MAX+1 synchronisieren
    await tx.unsafe(`
      do $$ declare r record; begin
        for r in
          select pg_get_serial_sequence(quote_ident(n.nspname)||'.'||quote_ident(c.relname), a.attname) as seq,
                 quote_ident(n.nspname)||'.'||quote_ident(c.relname) as tbl,
                 quote_ident(a.attname) as col
          from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
          join pg_attribute a on a.attrelid = c.oid
          where n.nspname = 'public' and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
            and pg_get_serial_sequence(quote_ident(n.nspname)||'.'||quote_ident(c.relname), a.attname) is not null
        loop
          execute format('select setval(%L, coalesce((select max(%s) from %s), 1), (select max(%s) is not null from %s))', r.seq, r.col, r.tbl, r.col, r.tbl);
        end loop;
      end $$;
    `);
  });

  const copyTree = async (srcRoot: string, destFor: (rel: string) => string) => {
    if (!existsSync(srcRoot)) return;
    const walk = async (d: string): Promise<void> => {
      for (const name of await readdir(d).catch(() => [] as string[])) {
        const p = join(d, name);
        const st = await stat(p);
        if (st.isDirectory()) await walk(p);
        else {
          const rel = relative(srcRoot, p).split(sep).join('/');
          const dest = destFor(rel);
          const overwrite = strategy === 'backup' || overwritePaths.has(rel);
          if (!existsSync(dest) || overwrite) {
            await mkdir(dirname(dest), { recursive: true });
            await copyFile(p, dest);
            summary.files++;
          }
        }
      }
    };
    await walk(srcRoot);
  };
  await copyTree(join(dir, 'files'), (rel) => ctx.storage.abs(rel));
  const locDir = join(dir, 'locations');
  if (existsSync(locDir)) {
    for (const locId of await readdir(locDir).catch(() => [] as string[])) {
      await copyTree(join(locDir, locId), (rel) => ctx.storage.abs(`@${locId}/${rel}`));
    }
  }
  const plugSrc = join(dir, 'plugins');
  if (existsSync(plugSrc)) {
    const pDir = pluginsDir();
    await copyTree(plugSrc, (rel) => join(pDir, rel));
  }
  await rm(dir, { recursive: true, force: true });
  ctx.settings.clearCache();
  return summary;
}

export async function discardImport(ctx: AppContext, id: string) {
  await rm(stagingDir(ctx, id), { recursive: true, force: true });
}

