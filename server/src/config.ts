import { resolve } from 'node:path';

const env = process.env;

const bool = (v: string | undefined, def = false) => (v === undefined ? def : ['1', 'true', 'yes', 'ja'].includes(v.toLowerCase()));

export const config = {
  port: Number(env.PORT ?? 3000),
  host: env.HOST ?? '0.0.0.0',
  databaseUrl: env.DATABASE_URL ?? 'postgres://aperio:aperio@localhost:5432/aperio',
  /** Ablage für Projektdateien (lokal oder eingebundenes NAS/SMB-Laufwerk) */
  storageRoot: resolve(env.STORAGE_ROOT ?? './data/files'),
  /** Hier eingebundene Netzlaufwerke stehen als weitere Speicherorte zur Wahl (install.sh speicherort) */
  locationsDir: resolve(env.LOCATIONS_DIR ?? './data/locations'),
  /** Installationsdateien der Wächter (CAD-/PCB-Bridge), z. B. aus dem GitHub-Release hierher kopiert */
  downloadsDir: resolve(env.DOWNLOADS_DIR ?? './data/downloads'),
  /** Ziel der Nacht-Sicherungen */
  backupDir: resolve(env.BACKUP_DIR ?? './data/backups'),
  /** Öffentliche Adresse, z. B. https://plan.firma.de – für Gast- und Teilen-Links */
  publicUrl: (env.PUBLIC_URL ?? 'http://localhost:3000').replace(/\/$/, ''),
  /** Ordner mit der gebauten Web-Oberfläche */
  webDist: env.WEB_DIST ? resolve(env.WEB_DIST) : resolve('../web/dist'),
  secureCookies: bool(env.SECURE_COOKIES, false),
  sessionDays: Number(env.SESSION_DAYS ?? 14),
  /** Schlüssel für verschlüsselte Sicherungen (falls leer: aus Einstellungen) */
  backupKey: env.BACKUP_KEY ?? '',
  /** Externer Master-Key für DB-Geheimnisse (TOTP, E-Mail-Passwörter, KI-Schlüssel) */
  appMasterKey: env.APP_MASTER_KEY ?? '',
  /** Gemeinsames Geheimnis für zeitlich begrenzte Coturn-TURN-Zugangsdaten (--use-auth-secret) */
  turnSecret: env.TURN_SECRET ?? env.TURN_PASSWORD ?? '',
  /** Erlaubt ausgehende Verbindungen (Webhooks/CalDAV/Mail) zu internen/privaten Netzadressen */
  allowPrivateOutbound: bool(env.ALLOW_PRIVATE_OUTBOUND, false),
  /** Strikter Offline-Modus (keine externen STUN-/Wetter-/GitHub-Abfragen) */
  offlineMode: bool(env.OFFLINE_MODE, false),
  logLevel: env.LOG_LEVEL ?? 'info',
  /** GitHub-Repository für die Update-Prüfung */
  updateRepo: env.UPDATE_REPO ?? 'loe17/AperioPlan',
  /** Datei, über die der Updater-Dienst auf dem Host angestoßen wird */
  updateTriggerFile: env.UPDATE_TRIGGER_FILE ?? '',
  /** Externe Dienste */
  officeUrl: env.OFFICE_URL ?? '',
  /** Office-Server aus Sicht von AperioPlan (im Docker-Netz) bzw. AperioPlan aus Sicht des Office-Servers */
  officeInternalUrl: env.OFFICE_INTERNAL_URL ?? env.OFFICE_URL ?? '',
  officeWopiUrl: env.OFFICE_WOPI_URL ?? '',
  turnUrls: (env.TURN_URLS ?? '').split(',').filter(Boolean),
  isTest: env.NODE_ENV === 'test',
};

export type Config = typeof config;
